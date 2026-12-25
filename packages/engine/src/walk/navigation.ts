import { findAStarWalkPaths, type WalkPoint } from './grid'
import { sway, VisitorWalk } from './visitorWalk'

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
/** The most that somebody hurries who follows and has fallen behind, metres a second. Legs still do that at a walk. */
const brisk = 1.6
/** How far to a side a headset shows things, radians. Some glasses, and the screen of a phone, show less. */
const wide = 0.95
/** How far to a side of somebody it goes past them, metres. */
const pass = 1.05
/** One that is so near to a visitor who stands has no need to come nearer, metres. */
const within = 1.86
/** One that walks along makes for a point so much ahead of its place, which keeps its way straight, metres. */
const lead = 0.8

/** A place to keep beside somebody who walks: metres ahead of them, and to the left (above 0) or the right. */
interface Place {
  ahead: number
  aside: number
  /** How far to a side it goes until it has passed them. */
  lane: number
}
/**
 * Where somebody who walks sees the avatar and does not run into it: a little ahead, and as far to a side as their
 * view goes. How far off that is in radians and in metres, and how far ahead and to a side.
 */
function inSight(view: number) {
  // The narrower the picture, the more of somebody at its edge is out of it.
  const off = Math.min(0.84, Math.max(view * 0.6, view - 0.12))
  const far = 1.42 + (0.84 - off) * 0.5
  return { view, off, far, ahead: far * Math.cos(off), aside: far * Math.sin(off) }
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export const delta = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
export const heading = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z)
export const step = (a: Point, angle: number, length: number) => ({
  x: a.x + Math.sin(angle) * length,
  z: a.z + Math.cos(angle) * length
})

export function inside(p: Point, poly: readonly Point[]) {
  let odd = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j]
    if (a.z > p.z !== b.z > p.z && p.x < a.x + ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z)) odd = !odd
  }
  return odd
}
/** How near a line from a to b comes to a point. */
export function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t)
}
/** Above 0 on one side of the line from a to b, and below it on the other. */
const side = (a: Point, b: Point, p: Point) => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x)
const cross = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) > 0 !== side(a, b, d) > 0 && side(c, d, a) > 0 !== side(c, d, b) > 0
/** Whether the line from a to b goes over an edge of this outline. */
export const crosses = (a: Point, b: Point, poly: readonly Point[]) =>
  poly.some((p, i) => cross(a, b, p, poly[(i + 1) % poly.length]))

/** What has to be free round the centre. A hair under a round number, which plans are drawn in. */
const need = radius + 0.01 - 1e-9

/** Whether the avatar can stand here, with so much to spare all round. */
export function free(p: Point, area: Area, spare = 0) {
  const reach = need + spare
  const nearEdge = (poly: Point[]) =>
    poly.some((a, i) => segmentDistance(p, a, poly[(i + 1) % poly.length]) < reach)
  return (
    Number.isFinite(p.x) &&
    Number.isFinite(p.z) &&
    area.bounds.length > 0 &&
    area.bounds.every((poly) => inside(p, poly) && !nearEdge(poly)) &&
    !area.circles.some((c) => distance(p, c) < reach + c.radius) &&
    !area.objects.some((poly) => inside(p, poly) || nearEdge(poly))
  )
}
/**
 * Whether the avatar can walk straight from a to b. It looks at the whole line. Looks taken here and there along
 * it would miss a corner that it brushes, where the walk itself then stops for good.
 */
export function clear(a: Point, b: Point, area: Area) {
  const blocks = (poly: Point[]) =>
    poly.some((p, i) => segmentDistance(p, a, b) < need || cross(a, b, p, poly[(i + 1) % poly.length]))
  return (
    free(a, area) &&
    free(b, area) &&
    !area.bounds.some(blocks) &&
    !area.objects.some(blocks) &&
    !area.circles.some((c) => segmentDistance(c, a, b) < need + c.radius)
  )
}
/** Whether a wall is between two people: an edge of the floor that both of them stand on. */
export const apart = (a: Point, b: Point, area: Area) =>
  area.bounds.some((poly) => inside(a, poly) && inside(b, poly) && crosses(a, b, poly))
/** How far one can go on free floor in that direction, up to 4 m, or undefined when there is none. */
const reach = (from: Point, way: number, area: Area) =>
  [4, 3, 2.2, 1.6, 1.2, 0.9, 0.7, 0.5, 0.35, 0.2, 0.1].find((far) => clear(from, step(from, way, far), area))
/** Cells that are quick to search, and finer ones for a narrow way that falls between those, metres. */
const cells = [0.16, 0.08]
/** No floor is searched any further off than this, metres. */
const farthest = 20
/** The ways out of a among cells of one size. */
function search(a: Point, area: Area, cellSize: number) {
  // With this to spare round every cell, a step from one to the next cannot brush anything either.
  const spare = Math.hypot(need, cellSize / Math.SQRT2) - need
  const uncircled = { ...area, circles: [] }
  /** Where the floor ends to one side of a, in whole cells from it. */
  const edge = (axis: 'x' | 'z', way: 1 | -1) => {
    const ends = area.bounds.map((poly) => Math.max(...poly.map((p) => way * (p[axis] - a[axis]))))
    return a[axis] + way * cellSize * Math.ceil(Math.min(farthest, ...ends) / cellSize)
  }
  const find = findAStarWalkPaths(a, {
    minX: edge('x', -1),
    minZ: edge('z', -1),
    maxX: edge('x', 1),
    maxZ: edge('z', 1),
    cellSize,
    obstacles: area.circles.map((c) => ({ ...c, radius: c.radius + need + spare })),
    blocked: (p) => !free(p, uncircled, spare),
    reach: (point, cell) => clear(point, cell, area)
  })
  return (b: Point): Point[] => {
    try {
      const result = find(b)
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
}
/**
 * The way from a to each place asked for, in straight legs, or nothing when there is none. To ask for many places at
 * once costs little more than to ask for one.
 */
export function waysFrom(a: Point, area: Area): (b: Point) => Point[] {
  const searches: ReturnType<typeof search>[] = []
  return (b) => {
    if (!free(a, area) || !free(b, area)) return []
    if (clear(a, b, area)) return [a, b]
    for (const [i, cellSize] of cells.entries()) {
      const path = (searches[i] ??= search(a, area, cellSize))(b)
      if (path.length) return path
    }
    return []
  }
}
export const route = (a: Point, b: Point, area: Area): Point[] => waysFrom(a, area)(b)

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
  /** How fast it goes, whichever way: never below 0. */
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
  /** Whether it walks backwards. */
  reverse = false
  /** Which way it goes from the way it faces, radians: 0 straight on, half a turn when it steps back. */
  private drift = 0
  private crowded = 0
  private turning = false
  /** How often it has looked for a way to the visitor since it last found one. */
  private looks = 0
  /** How the visitor walks, for one who walks along. */
  private visitor = new VisitorWalk()
  /** The place that it keeps as the visitor walks, and how far ahead of them its way there ends. */
  private keeps?: Place & { end: number }
  /** Whether it goes to the end of its way, however near it comes to the visitor before that. */
  private sure = false
  /** Whether the visitor has walked, or has only just asked it along, so that it may stand in the wrong place. */
  private unplaced = false
  /** Where the visitor was when it last stood in the right one. */
  private placed?: Point
  /** So near to a visitor who stands it is beside them. Further off where they see it only from there, metres. */
  private near = within
  /** Whether it is getting out of the way of a visitor who walks at it. */
  private yielding = false
  /** Where this visitor sees it as they walk. */
  private seen = inSight(wide)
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
    this.looks = 0
    this.sure = this.unplaced = this.yielding = false
    this.keeps = this.placed = undefined
    this.near = within
  }
  command(mode: Motion, target?: Point, backward = false) {
    this.stop()
    this.mode = mode
    this.goal = target
    this.reverse = backward
    this.unplaced = mode === 'Follow'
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
  /** Where it is as the visitor walks: how far ahead of them, and how far to a side. */
  private from(viewer: Point) {
    const d = distance(viewer, this.position)
    const off = delta(this.visitor.way, heading(viewer, this.position))
    return { along: d * Math.cos(off), across: d * Math.sin(off) }
  }
  /** The places to walk along at, best first. Behind them nobody would know whether it still comes along. */
  private places(along: number, across: number): Place[] {
    const { ahead, aside } = this.seen
    const near = across < 0 ? -1 : 1
    const beside = [near, -near].map((side) => ({ ahead, aside: side * aside, lane: side * pass }))
    // In a passage it goes on ahead, or comes after them.
    const last =
      along > 0.5 ? { ahead: 1.6, aside: across, lane: across } : { ahead: -1.42, aside: 0, lane: 0 }
    return [...beside, last]
  }
  /** How far to a side it goes there, so far ahead of the visitor. It passes them before it turns in. */
  private static aside = ({ aside, lane }: Place, along: number) => (along < 0.9 ? lane : aside)
  /** Where it goes to have that place, so far ahead of the visitor. */
  private spot(viewer: Point, place: Place, along: number) {
    const { way } = this.visitor
    return step(step(viewer, way, along), way + Math.PI / 2, Walker.aside(place, along))
  }
  /** On toward its place beside a visitor who walks. */
  private alongside(area: Area, viewer: Point, look: number): Point | undefined {
    const { way } = this.visitor
    const { along, across } = this.from(viewer)
    // Somebody who walks backwards has it before their eyes as it is.
    if (Math.abs(delta(look, way)) > 1.9) return undefined
    const before = this.keeps
    for (const place of this.places(along, across)) {
      const at = (far: number) => this.spot(viewer, place, far)
      // Another place has to have room to spare. Whoever changes over all the time is always in the way.
      const other = before && (before.ahead !== place.ahead || before.aside * place.aside < 0)
      if (!free(at(place.ahead), area, other ? 0.25 : 0) || apart(at(place.ahead), viewer, area)) continue
      const most = Math.max(place.ahead + (place.ahead < 0 ? lead / 2 : lead), along + 0.3)
      // From behind it goes out to the side before it comes up.
      const end = [most, along + 1, along + 0.5, along + 0.2].find(
        (far) => far <= most && clear(this.position, at(far), area)
      )
      if (end === undefined) continue
      this.keeps = { ...place, end }
      return at(end)
    }
    return undefined
  }
  /** To where a visitor who stands sees it, and does not have it in their way. */
  private intoView(area: Area, viewer: Point, look: number): Point[] {
    const { off, far } = this.seen
    const to = waysFrom(this.position, area)
    // Best to a side of what they look at, then nearer to it, then further off, and last where they turn their head.
    // It does not go all round the house for it.
    const places = [
      [off, far],
      [off * 0.6, far],
      [off, far + 0.5],
      [off * 0.6, far + 0.5],
      [off * 0.2, far + 0.5],
      [off + 0.35, far]
    ]
    for (const [side, away] of places) {
      const ways = [side, -side]
        .map((turned) => step(viewer, look + turned, away))
        .map((spot) => (apart(spot, viewer, area) ? [] : to(spot)))
        .filter((way) => way.length && lengthOf(way) < 4.5)
      if (ways.length) return ways.reduce((a, b) => (lengthOf(b) < lengthOf(a) ? b : a))
    }
    return []
  }
  private plan(area: Area, viewer: Point, look: number) {
    if (this.mode === 'Follow') {
      const d = distance(viewer, this.position)
      const walled = (spot: Point) => this.solid && apart(spot, viewer, area)
      const { walking } = this.visitor
      const asked = this.unplaced && !this.anchor
      const along = this.solid && walking ? this.alongside(area, viewer, look) : undefined
      if (!along) this.keeps = undefined
      else {
        this.path = [along]
        this.status = 'Following'
        this.anchor = { ...viewer }
        this.looks = 0
        return
      }
      // Once, when they have asked it along or have stopped. Who only looks round has not lost it.
      if (this.solid && this.unplaced && !walking && this.visitor.still > 0.6) {
        const off = Math.abs(delta(look, heading(viewer, this.position)))
        // Asked along by somebody who has it close beside them it stays there.
        const edge = this.seen.view * (asked ? 1.2 : 1)
        const seen = d < Math.max(2.2, this.near) && off < edge && !(asked && off < this.seen.off * 0.6)
        const way = seen && !walled(this.position) ? [] : this.intoView(area, viewer, look)
        // From far off it comes to them first.
        this.unplaced = !way.length && d > within
        if (way.length) {
          this.path = way.slice(1)
          this.near = Math.max(within, distance(viewer, way[way.length - 1]) + 0.1)
          this.sure = true
          this.status = 'Following'
          this.anchor = { ...viewer }
          this.looks = 0
          return
        }
      }
      // On a flat page it is the view that moves, and nobody walks.
      const beside = this.solid && walking ? 1.5 : this.near
      if ((d <= 1.26 || (d < beside && !this.path.length)) && !walled(this.position)) {
        this.path = []
        this.status = 'Beside you'
        this.anchor = { ...viewer }
        return
      }
      // Nothing takes as long as to look for a way where there is none, so while the visitor stays where they are two
      // looks in three are left out.
      const still = this.anchor && distance(this.anchor, viewer) < 0.32
      if (still && (this.path.length || this.looks++ % 3)) return
      this.anchor = { ...viewer }
      this.near = within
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
      const to = waysFrom(this.position, area)
      // Prefer a reachable point on the same side of a table over circling it. With no way to any, go on to the last
      // place there was a way to, and wait there for the next.
      let best = Infinity
      for (const angle of choices) {
        const spot = step(viewer, angle, 1.42)
        const trial = walled(spot) ? [] : to(spot)
        if (!trial.length) continue
        const length = lengthOf(trial)
        if (length < best) {
          this.path = trial.slice(1)
          best = length
        }
        if (length <= d - 0.82) break
      }
      this.looks = best < Infinity ? 0 : 1
      this.status = this.path.length ? 'Following' : 'Waiting for space'
    } else if (this.mode === 'Explore') {
      if (this.path.length || this.pause > 0) return
      const to = waysFrom(this.position, area)
      for (let i = 0; i < 8; i++) {
        const candidate = step(this.position, Math.random() * Math.PI * 2, 1.2 + Math.random() * 2.7)
        if (this.solid && distance(candidate, viewer) > 3.8) continue
        const run = to(candidate)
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
  /** The pace that keeps it at its place as the visitor walks: theirs, and faster or slower until it is there. */
  private keepUp(viewer: Point, place: Place) {
    const { along, across } = this.from(viewer)
    const aside = Math.abs(Walker.aside(place, along) - across)
    const wanted = Math.max(this.visitor.speed + (place.ahead - along), aside * 1.5)
    return Math.max(0, Math.min(brisk, this.pace * 1.5, wanted))
  }
  /** Toward a point without turning, as somebody does to make room, on legs that step. */
  shuffle(goal: Point, pace: number, dt: number) {
    const way = heading(this.position, goal)
    const stride = Math.min(distance(this.position, goal), pace * dt)
    this.position = step(this.position, way, stride)
    this.drift = delta(this.yaw, way)
    this.travelled += Math.cos(this.drift) < 0 ? -stride : stride
    this.speed = stride / dt || 0
  }
  /** Nobody stops dead, or turns on their heel. What is left of the speed takes it on the way it went. */
  private rollOut(dt: number, map: Area) {
    this.speed = Math.max(0, this.speed - dt * 4)
    const next = step(this.position, this.yaw + this.drift, this.speed * dt)
    if (!clear(this.position, next, map)) this.speed = 0
    if (!this.speed) return
    this.position = next
    this.travelled += this.speed * dt * (Math.cos(this.drift) < 0 ? -1 : 1)
  }
  /** The same to make room for the visitor, who sees it set off and not leap away. */
  private leave(goal: Point, pace: number, dt: number) {
    // Where it was going until now was most likely toward them.
    const speed = this.status === 'Giving you space' ? this.speed : 0
    this.status = 'Giving you space'
    this.shuffle(goal, speed + Math.max(-dt * 4, Math.min(dt * 8, pace - speed)), dt)
  }
  /** Before somebody who walks at it: back as fast as they come and off to a side, or out of their way. */
  private makeWay(dt: number, area: Area, viewer: Point) {
    const { walking, way, speed } = this.visitor
    const { along, across } = this.from(viewer)
    const d = distance(viewer, this.position)
    // Once it makes way, it does so until they can pass.
    const near = d < personalSpace + (this.yielding ? 0.25 : 0)
    this.yielding = this.yields && walking && near && along > 0
    if (!this.yielding) return false
    const pace = Math.min(1.5, Math.hypot(speed + 0.25, 0.75))
    const theirs = reach(viewer, way, area) ?? 1.5
    // How near they come to it as they walk on, if it goes there and then stands.
    const space = (to: Point) => {
      const gone = (speed * distance(this.position, to)) / pace
      // As they see it, who walk on, it comes toward them.
      const met = step(to, way, -gone)
      const last = step(to, way, -Math.max(gone, theirs))
      return Math.min(segmentDistance(viewer, this.position, met), segmentDistance(viewer, met, last))
    }
    const side = Math.abs(across) > 0.05 ? Math.sign(across) : this.side
    const slant = Math.atan2(0.3, (speed + 0.25) * 0.4)
    const off = heading(viewer, this.position)
    let out = this.position
    let most = 0
    // Best is what keeps them as far apart as they are, and next to stand where they pass it by. Only to run on ahead
    // of them ends in a corner, with no way out.
    for (const turn of [slant, undefined, -slant, 0, 0.2, -0.2, 0.7, -0.7, 1.2, -1.2, 1.57, -1.57]) {
      // Never nearer to them than it is: at most round them.
      const on = off + Math.max(-1.57, Math.min(1.57, delta(off, way + (turn ?? 0) * side)))
      const far = turn === undefined ? 0 : reach(this.position, on, area)
      if (far === undefined) continue
      const to = far ? step(this.position, on, far) : this.position
      const left = space(to)
      if (left > most + 0.02) {
        most = left
        out = to
      }
      if (left > 0.78) break
    }
    this.path = []
    this.cooldown = 0
    this.crowded = 0
    if (out === this.position) {
      this.status = 'Giving you space'
      this.rollOut(dt, around(area, viewer, this.position))
    } else this.leave(out, pace, dt)
    // One that walks along turns the same way meanwhile.
    const turn = this.mode === 'Follow' ? delta(this.yaw, way) : 0
    this.yaw += Math.sign(turn) * Math.min(Math.abs(turn), dt * 3)
    return true
  }
  /** A person has come close: straight back from them, or off to a side when a wall is there, but never nearer. */
  private giveWay(dt: number, area: Area, viewer: Point) {
    const d = distance(this.position, viewer)
    // It goes on to a clear metre. One that stops as soon as it may would start again at their next centimetre.
    if (d >= personalSpace + (this.status === 'Giving you space' ? 0.1 : 0)) return false
    // Somebody who has passed it and walks on needs no more.
    if (this.yields && this.visitor.walking && this.from(viewer).along < 0) return false
    // The first way that leads to a clear metre: straight back, else off to a side. Any further round would lead past
    // them. In a corner as far as there is floor.
    const off = heading(viewer, this.position)
    let out: Point | undefined
    let most = d + 0.01
    for (const turn of this.yields && d > 0.02 ? [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.57, -1.57] : []) {
      const to = step(this.position, off + turn, reach(this.position, off + turn, area) ?? 0)
      const left = Math.min(distance(viewer, to), personalSpace + 0.13)
      if (left <= most) continue
      most = left
      out = to
    }
    if (!out && d >= personalSpace) return false
    this.path = []
    this.cooldown = 0
    if (out) {
      this.crowded = 0
      this.leave(out, 0.55, dt)
    } else {
      this.status = 'Giving you space'
      this.speed = 0
      // It may have come here backwards, or along with them. Where it cannot get away it at least faces them.
      this.turnTo(this.outlook(viewer), dt)
      if ((this.crowded += dt) > 3 && this.mode === 'Walk') this.stop('No clear route')
    }
    return true
  }
  /** Which way it looks as it stands: where it was told to, or at the visitor. */
  private outlook(viewer: Point) {
    const face = this.facing ?? viewer
    if (typeof face === 'number') return face
    return distance(this.position, face) > 0.05 ? heading(this.position, face) : this.yaw
  }
  /** Standing, let the head make small turns, then bring the feet all the way round. Says how far it still had to turn. */
  private turnTo(wanted: number, dt: number, going = false) {
    const turn = delta(this.yaw, wanted)
    this.turning = going || Math.abs(turn) > (this.turning ? 0.04 : this.ease)
    if (this.turning) this.yaw += Math.sign(turn) * Math.min(Math.abs(turn), dt * (going ? 3.7 : 2.15))
    return turn
  }
  /** Something stands where the avatar does: a marked obstacle, a passer-by, a stray depth reading. */
  private sidestep(dt: number, area: Area, viewer: Point) {
    this.crowded += dt
    this.speed = 0
    this.path = []
    if (this.crowded < 0.5) return
    // Out of the way of a person, never toward one.
    const near = this.solid ? Math.min(distance(this.position, viewer), personalSpace) - 1e-6 : 0
    // From the floor on one side of a wall to that on the other it is further than twice its own reach.
    const reach = area.bounds.every((poly) => inside(this.position, poly)) ? 0.8 : 2 * radius
    const out = nearestFree(
      this.position,
      area,
      reach,
      (q) => segmentDistance(viewer, this.position, q) >= near
    )
    // A walk to one place gives up in the end. Walking together lasts until somebody ends it.
    const lasting = this.mode === 'Follow' || this.mode === 'Explore'
    if (out && (lasting || this.crowded < 6)) {
      this.status = 'Moving out of the way'
      this.shuffle(out, 0.5, dt)
    } else if (this.mode === 'Stay' || (!lasting && this.crowded > 6))
      this.stop('Check floor and place again')
    else {
      this.status = 'Waiting for space'
      // Look again in half a second.
      if (lasting) this.crowded = 0
    }
  }
  /** `view` is how far to a side the visitor sees, radians, and `phone` whether it is on a phone in their hand. */
  tick(dt: number, area: Area, viewer: Point, look: number, view = wide, phone = false) {
    dt = Math.min(0.05, Math.max(0, dt))
    this.cooldown -= dt
    this.pause -= dt
    this.visitor.watch(dt, viewer, look, phone)
    this.seen = inSight(view)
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
    if (this.solid && this.makeWay(dt, area, viewer)) return
    if (this.solid && this.giveWay(dt, area, viewer)) return
    this.crowded = 0
    if (this.mode === 'Stay' && this.status === 'Giving you space') this.status = 'Staying here'
    const { walking, middle } = this.visitor
    const { keeps } = this
    // The end of its way goes on with them, and round a bend as well.
    if (keeps && walking) this.path = this.path.map(() => this.spot(viewer, keeps, keeps.end))
    else if (keeps) {
      // They have stopped, and so does it where they see it. Its way leads on past there.
      if (d < this.seen.far + 0.5 && Math.abs(delta(look, heading(viewer, this.position))) < view) {
        this.path = []
        this.near = Math.max(within, d + 0.2)
      }
      this.keeps = undefined
    }
    // The visitor sets off: where it was about to stand is of no use any more.
    if (walking) this.sure = false
    this.unplaced ||= walking
    // Who goes a step at a time does not count as walking, and has gone on all the same.
    if (this.unplaced || !this.placed) this.placed = middle
    else if (distance(this.placed, middle) > sway) this.unplaced = true
    if (!this.path.length) this.sure = false
    if (
      this.mode === 'Follow' &&
      d <= 1.26 &&
      !this.keeps &&
      !this.sure &&
      !(this.solid && apart(this.position, viewer, area))
    ) {
      this.path = []
      this.status = 'Beside you'
      this.cooldown = 0
    }
    if (this.mode !== 'Stay' && this.cooldown <= 0 && !this.sure) {
      if (this.path.length && !this.keeps && !clear(this.position, this.path[0], map)) this.path = []
      if (!this.path.length || this.mode === 'Follow') this.plan(map, viewer, look)
      this.cooldown = this.path.length && !this.looks ? 0.34 : 0.85
    }
    const target = this.path[0]
    const along = target && heading(this.position, target) + (this.reverse ? Math.PI : 0)
    const turn = this.turnTo(along ?? this.outlook(viewer), dt, !!target)
    if (!target || (this.mode === 'Follow' && Math.abs(turn) > 1)) {
      this.rollOut(dt, map)
      return
    }
    const remaining = distance(this.position, target)
    // Somebody who follows and has fallen behind goes faster, the more so the further they still have to go. One who
    // was asked to walk slowly does not make up for it with a run.
    const late = this.mode === 'Follow' ? lengthOf([this.position, ...this.path]) - 0.6 : 0
    const hurry = Math.min(brisk, this.pace * 1.5, this.pace + late * 0.4)
    const most = this.keeps ? this.keepUp(viewer, this.keeps) : Math.max(this.pace, hurry)
    const desired =
      Math.min(
        this.reverse ? Math.min(this.pace, 0.55) : most,
        Math.sqrt(3 * (this.path.length > 1 ? remaining + 0.14 : remaining))
      ) * Math.max(0, Math.cos(turn))
    // It slows down before what has come into its way, and soon looks for another.
    const brake = step(
      this.position,
      heading(this.position, target),
      Math.min(remaining, this.speed ** 2 / 3)
    )
    const blocked = !clear(this.position, brake, map)
    if (blocked) {
      this.cooldown = Math.min(this.cooldown, 0.1)
      // A way to where they see it is not looked at again, until it ends or something stands in it.
      this.unplaced ||= this.sure
      this.sure = false
    }
    this.speed += Math.max(-dt * 4, Math.min(dt * 2.6, (blocked ? 0 : desired) - this.speed))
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
    this.drift = this.reverse ? Math.PI : 0
    this.travelled += this.reverse ? -stride : stride
    if (remaining - stride < 0.008) {
      this.path.shift()
      if (!this.path.length) {
        if (this.mode === 'Walk') this.stop('Arrived')
        else if (this.mode === 'Explore') {
          this.pause = 2.5
          this.status = 'Taking a look'
        } else if (d < this.near) this.status = 'Beside you'
      }
    }
  }
}
