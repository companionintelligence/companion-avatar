import { findAStarWalkPath, type WalkPoint } from './grid'

export type Point = WalkPoint
export type Area = {
  bounds: Point[][]
  objects: Point[][]
  circles: (Point & { radius: number })[]
}
export type Motion = 'Stay' | 'Walk' | 'Follow' | 'Explore'
export const radius = 0.29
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
  const minX = a.x - 9.6,
    minZ = a.z - 9.6
  const cached = new Map<string, boolean>()
  try {
    const result = findAStarWalkPath(a, b, {
      minX,
      minZ,
      maxX: a.x + 9.6,
      maxZ: a.z + 9.6,
      cellSize: 0.16,
      obstacles: [],
      blocked: (p) => {
        const k = p.x + ',' + p.z
        if (!cached.has(k)) cached.set(k, !free(p, area))
        return cached.get(k)!
      }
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

export class Walker {
  position: Point
  yaw = 0
  speed = 0
  travelled = 0
  mode: Motion = 'Stay'
  path: Point[] = []
  status = 'Ready'
  private goal?: Point
  private cooldown = 0
  private pause = 0
  private anchor?: Point
  private side = 1
  constructor(position: Point) {
    this.position = { ...position }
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
  }
  command(mode: Motion, target?: Point) {
    this.stop()
    this.mode = mode
    this.goal = target
    if (mode !== 'Stay') this.status = 'Finding a route'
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
        look + this.side * 1.25,
        toward,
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
        const length = trial.slice(1).reduce((sum, p, i) => sum + distance(p, trial[i]), 0)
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
        if (distance(candidate, viewer) > 3.8) continue
        const run = route(this.position, candidate, area)
        if (run.length) {
          this.path = run.slice(1)
          break
        }
      }
      this.status = this.path.length ? 'Exploring' : 'Looking for space'
    } else if (this.mode === 'Walk' && this.goal) {
      this.path = route(this.position, this.goal, area).slice(1)
      if (!this.path.length) this.stop('No clear route')
      else this.status = 'Walking'
    }
  }
  tick(dt: number, area: Area, viewer: Point, look: number) {
    dt = Math.min(0.05, Math.max(0, dt))
    this.cooldown -= dt
    this.pause -= dt
    const d = distance(this.position, viewer)
    const map = { ...area, circles: [...area.circles, { ...viewer, radius: 0.55 }] }
    if (!free(this.position, area)) {
      this.stop('Check floor and place again')
      return
    }
    if (d < 0.87) {
      this.path = []
      this.speed = 0
      this.status = 'Giving you space'
      this.cooldown = 0
      return
    }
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
    const turn = delta(this.yaw, heading(this.position, target || viewer))
    this.yaw += Math.sign(turn) * Math.min(Math.abs(turn), dt * (target ? 3.7 : 2.15))
    if (!target) {
      this.speed = 0
      return
    }
    const remaining = distance(this.position, target)
    const desired =
      Math.min(1.15, Math.sqrt(3 * (this.path.length > 1 ? remaining + 0.14 : remaining))) *
      Math.max(0, Math.cos(turn))
    this.speed += Math.max(-dt * 4, Math.min(dt * 2.6, desired - this.speed))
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
    this.travelled += stride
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
