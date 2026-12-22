import { findAStarWalkPath, type WalkPoint } from './grid'

export type Point = WalkPoint
export type Area = {
  bounds: Point[][]
  objects: Point[][]
  circles: (Point & { radius: number })[]
}
export type Motion = 'Stay' | 'Walk' | 'Follow' | 'Explore'
/** Clearance from the avatar's centre to anything solid, metres. */
export const radius = 0.29
/** Closer to a person than this and the avatar stands still, or steps back when it yields. */
export const personalSpace = 0.87
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export const delta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const heading = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z)
export const step = (a: Point, angle: number, length: number) => ({
  x: a.x + Math.sin(angle) * length,
  z: a.z + Math.cos(angle) * length
})

export function inside(p: Point, poly: Point[]) {
  let odd = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j]
    if (a.z > p.z !== b.z > p.z && p.x < a.x + ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z)) odd = !odd
  }
  return odd
}
function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}
function nearEdge(p: Point, poly: Point[]) {
  return poly.some((a, i) => segmentDistance(p, a, poly[(i + 1) % poly.length]) < radius + 0.01)
}
export function free(p: Point, area: Area) {
  return (
    Number.isFinite(p.x) &&
    Number.isFinite(p.z) &&
    area.bounds.length > 0 &&
    area.bounds.every((poly) => inside(p, poly) && !nearEdge(p, poly)) &&
    !area.circles.some((c) => distance(p, c) < radius + c.radius + 0.01) &&
    !area.objects.some((poly) => inside(p, poly) || nearEdge(p, poly))
  )
}
export function clear(a: Point, b: Point, area: Area) {
  const len = distance(a, b)
  if (!Number.isFinite(len) || len > 20) return false
  const n = Math.max(1, Math.ceil(len / 0.07))
  for (let i = 0; i <= n; i++)
    if (!free({ x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }, area)) return false
  return true
}
// The planner sees only a local patch. Off-grid endpoints are checked again after smoothing.
export function route(a: Point, b: Point, area: Area): Point[] {
  if (distance(a, b) > 9 || !free(a, area) || !free(b, area)) return []
  if (clear(a, b, area)) return [a, b]
  try {
    const result = findAStarWalkPath(a, b, {
      minX: a.x - 9.6,
      minZ: a.z - 9.6,
      maxX: a.x + 9.6,
      maxZ: a.z + 9.6,
      cellSize: 0.16,
      obstacles: [],
      blocked: (p) => !free(p, area),
      reach: (point, cell) => clear(point, cell, area)
    })
    const path = [a]
    for (let i = 0; i < result.length - 1; ) {
      let j = result.length - 1
      while (j > i && !clear(result[i], result[j], area)) j--
      if (j === i) return []
      path.push(result[j])
      i = j
    }
    return path.length > 1 ? path : []
  } catch {
    return []
  }
}

/** The length of a route, metres. */
export const lengthOf = (path: readonly Point[]) =>
  path.slice(1).reduce((sum, p, i) => sum + distance(p, path[i]), 0)

/**
 * The floor with a person standing on it. Routes go round them with a hand's width to spare: one that brushes
 * past ends in "Giving you space". An avatar nearer than that already still has to be able to leave.
 */
export const around = (area: Area, person: Point, from: Point): Area => ({
  ...area,
  circles: [
    ...area.circles,
    {
      ...person,
      radius: Math.max(0.55, Math.min(personalSpace - radius + 0.05, distance(from, person) - radius - 0.02))
    }
  ]
})

/** The nearest free floor within `reach` metres, or the point itself when it is free. */
export function nearestFree(
  p: Point,
  area: Area,
  reach = 0.8,
  accept?: (q: Point) => boolean
): Point | undefined {
  if (free(p, area) && (!accept || accept(p))) return { ...p }
  for (let r = 0.08; r <= reach + 1e-6; r += 0.08) {
    const n = Math.max(8, Math.ceil((2 * Math.PI * r) / 0.12))
    for (let i = 0; i < n; i++) {
      const q = step(p, (i / n) * Math.PI * 2, r)
      if (free(q, area) && (!accept || accept(q))) return q
    }
  }
  return undefined
}

export class Walker {
  position: Point
  yaw = 0
  speed = 0
  /** Metres walked, which a walk clip's phase follows. It falls while stepping backwards. */
  travelled = 0
  mode: Motion = 'Stay'
  path: Point[] = []
  status = 'Ready'
  /** Top speed, metres a second. */
  pace = 1.15
  /** What to face while standing: a point or a heading. The viewer when left out. */
  facing?: Point | number
  /** Standing turns smaller than this are left to the head, radians. */
  ease = 0
  /** Whether the viewer is a person who needs space, or only a camera that can be walked through. */
  solid = true
  /** Step back when a person comes close, rather than only stand still. */
  yields = false
  /** Waiting for tracking or for the wearer to come back. The order stays, and resume() continues it. */
  held = false
  private goal?: Point
  private cooldown = 0
  private pause = 0
  private anchor?: Point
  private side = 1
  private reverse = false
  private crowded = 0
  private turning = false
  constructor(position: Point, yaw = 0) {
    this.position = { ...position }
    this.yaw = yaw
  }
  stop(status = 'Staying here') {
    this.mode = 'Stay'
    this.status = status
    this.path = []
    this.goal = undefined
    this.anchor = undefined
    this.speed = 0
    this.cooldown = 0
    this.pause = 0
    this.reverse = false
    this.held = false
    this.crowded = 0
  }
  command(mode: Motion, target?: Point, backward = false) {
    this.stop()
    this.mode = mode
    this.goal = target
    this.reverse = backward
    if (mode !== 'Stay') this.status = 'Finding a route'
  }
  /** Freeze without forgetting the order: a dropped tracking frame should not end a walk together. */
  hold(status = 'Paused') {
    this.speed = 0
    this.status = status
    if (this.mode !== 'Stay') this.held = true
  }
  resume() {
    if (!this.held) return
    this.held = false
    this.path = []
    this.cooldown = 0
    this.status = 'Finding a route'
  }
  private plan(area: Area, viewer: Point, look: number) {
    if (this.mode === 'Follow') {
      const d = distance(viewer, this.position)
      if (d <= 1.26 || (d < 1.86 && !this.path.length)) {
        this.path = []
        this.status = 'Beside you'
        this.anchor = { ...viewer }
        return
      }
      if (this.path.length && this.anchor && distance(this.anchor, viewer) < 0.32) return
      this.anchor = { ...viewer }
      // Aim alongside the wearer. If one shoulder is blocked, try the other or trail behind.
      const toward = heading(viewer, this.position)
      this.side = Math.sin(toward - look) > 0 ? 1 : -1
      const choices = [
        // Beside a camera is out of the picture, so on a flat screen the avatar comes to stand in front.
        ...(this.solid ? [look + this.side * 1.25] : []),
        toward,
        look + this.side * 1.25,
        look - this.side * 1.25,
        look + Math.PI,
        ...[0.36, -0.36, 0.72, -0.72, 1.08, -1.08].map((angle) => toward + angle)
      ]
      this.path = []
      // Prefer a reachable point on the same side of a table over circling it.
      let best = Infinity
      for (const angle of choices) {
        const dest = step(viewer, angle, 1.42)
        const trial = route(this.position, dest, area)
        if (!trial.length) continue
        const length = lengthOf(trial)
        if (length < best) {
          this.path = trial.slice(1)
          best = length
        }
        if (length <= d - 0.82) break
      }
      this.status = this.path.length ? 'Following' : 'No clear route'
    } else if (this.mode === 'Explore') {
      if (this.path.length || this.pause > 0) return
      for (let i = 0; i < 8; i++) {
        const candidate = step(this.position, Math.random() * Math.PI * 2, 1.2 + Math.random() * 2.7)
        if (this.solid && distance(candidate, viewer) > 3.8) continue
        const run = route(this.position, candidate, area)
        if (run.length) {
          this.path = run.slice(1)
          break
        }
      }
      this.status = this.path.length ? 'Exploring' : 'Looking for space'
    } else if (this.mode === 'Walk' && this.goal) {
      // Stepping back is one short straight line. Never walk backwards around furniture.
      this.path = this.reverse
        ? clear(this.position, this.goal, area)
          ? [this.goal]
          : []
        : route(this.position, this.goal, area).slice(1)
      if (!this.path.length) this.stop(this.reverse ? 'No room to step back' : 'No clear route')
      else this.status = this.reverse ? 'Stepping back' : 'Walking'
    }
  }
  /** Something stands where the avatar does: a marked obstacle, a passer-by, a stray depth reading. */
  private sidestep(dt: number, area: Area, viewer: Point) {
    this.crowded += dt
    this.speed = 0
    this.path = []
    if (this.crowded < 0.5) return
    // Out of the way of a person, never toward one.
    const near = this.solid ? Math.min(distance(this.position, viewer), personalSpace) : 0
    const out = nearestFree(this.position, area, 0.8, (q) => !this.solid || distance(q, viewer) >= near)
    if (out && this.crowded < 6) {
      this.status = 'Moving out of the way'
      const stride = Math.min(distance(this.position, out), dt * 0.5)
      this.position = step(this.position, heading(this.position, out), stride)
      return
    }
    if (this.mode === 'Stay' || this.crowded > 6) this.stop('Check floor and place again')
    else this.status = 'Waiting for space'
  }
  tick(dt: number, area: Area, viewer: Point, look: number) {
    dt = Math.min(0.05, Math.max(0, dt))
    this.cooldown -= dt
    this.pause -= dt
    if (!area.bounds.length) {
      this.stop('Check floor and place again')
      return
    }
    if (this.held) {
      this.speed = 0
      return
    }
    const d = distance(this.position, viewer)
    const map = this.solid ? around(area, viewer, this.position) : area
    if (!free(this.position, area)) {
      this.sidestep(dt, area, viewer)
      return
    }
    this.crowded = 0
    if (this.solid && d < personalSpace) {
      const back = step(viewer, heading(viewer, this.position), personalSpace + 0.2)
      this.path = []
      this.speed = 0
      this.status = 'Giving you space'
      this.cooldown = 0
      if (this.yields && d > 0.02 && clear(this.position, back, area)) {
        const stride = Math.min(distance(this.position, back), dt * 0.55)
        this.position = step(this.position, heading(this.position, back), stride)
        this.travelled -= stride
        this.speed = -stride / dt || 0
      }
      return
    }
    if (this.mode === 'Stay' && this.status === 'Giving you space') this.status = 'Staying here'
    if (this.mode === 'Follow' && d <= 1.26) {
      this.path = []
      this.speed = 0
      this.status = 'Beside you'
      this.cooldown = 0
    }
    if (this.mode !== 'Stay' && this.cooldown <= 0) {
      if (this.path.length && !clear(this.position, this.path[0], map)) {
        this.path = []
        this.speed = 0
      }
      if (!this.path.length || this.mode === 'Follow') this.plan(map, viewer, look)
      this.cooldown = this.path.length ? 0.34 : 0.85
    }
    const target = this.path[0]
    const face = this.facing ?? viewer
    const wanted = target
      ? heading(this.position, target) + (this.reverse ? Math.PI : 0)
      : typeof face === 'number'
        ? face
        : distance(this.position, face) > 0.05
          ? heading(this.position, face)
          : this.yaw
    const turn = delta(this.yaw, wanted)
    // Standing, let the head make small turns, then bring the feet all the way round.
    this.turning = !!target || Math.abs(turn) > (this.turning ? 0.04 : this.ease)
    if (this.turning) this.yaw += Math.sign(turn) * Math.min(Math.abs(turn), dt * (target ? 3.7 : 2.15))
    if (!target) {
      this.speed = 0
      return
    }
    const remaining = distance(this.position, target)
    const desired =
      Math.min(
        this.reverse ? Math.min(this.pace, 0.55) : this.pace,
        Math.sqrt(3 * (this.path.length > 1 ? remaining + 0.14 : remaining))
      ) * Math.max(0, Math.cos(turn))
    this.speed += Math.max(-dt * 4, Math.min(dt * 2.6, desired - Math.abs(this.speed)))
    if (Math.abs(turn) > 1.0) this.speed = 0
    const stride = Math.min(remaining, this.speed * dt)
    const next = step(this.position, heading(this.position, target), stride)
    if (!clear(this.position, next, map)) {
      this.speed = 0
      this.path = []
      this.cooldown = 0
      return
    }
    this.position = next
    this.travelled += this.reverse ? -stride : stride
    if (remaining - stride < 0.008) {
      this.path.shift()
      if (!this.path.length) {
        this.speed = 0
        if (this.mode === 'Walk') this.stop('Arrived')
        else {
          this.pause = 2.5
          this.status = this.mode === 'Follow' ? 'Beside you' : 'Taking a look'
        }
      }
    }
  }
}
