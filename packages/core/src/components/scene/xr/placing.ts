import {
  distance,
  heading,
  inside,
  nearestFree,
  step,
  underfoot,
  type Area,
  type Point,
  type Surface
} from '@ci-avatar/engine/walk'

/** Choosing a spot in a real room, and pointing at one. Spots are on the floor, heights above it, metres. */

interface Vec extends Point {
  y: number
}

/** Where a hand, a gaze or the middle of a screen points. */
export interface Ray {
  from: Vec
  toward: Vec
}

/** Nearer than this the avatar would be in the visitor's space, and further off a spot is hard to choose. */
const reach = { least: 1.1, most: 5 }

/** Where a ray comes down on the floor. Undefined for one that is level, or goes up. */
export function onFloor({ from, toward }: Ray): Point | undefined {
  if (toward.y > -0.04) return undefined
  const far = -from.y / toward.y
  return { x: from.x + toward.x * far, z: from.z + toward.z * far }
}

/** How far along a ray it meets an upright surface, seen from above as a line. */
function meetsWall({ from, toward }: Ray, points: Surface['points']): number {
  const [a, b] = points.reduce<[Vec, Vec]>(
    (widest, p) => {
      for (const q of points) if (distance(p, q) > distance(...widest)) widest = [p, q]
      return widest
    },
    [points[0], points[0]]
  )
  const [dx, dz] = [b.x - a.x, b.z - a.z]
  const across = toward.x * dz - toward.z * dx
  if (Math.abs(across) < 1e-6) return Infinity
  const far = ((a.x - from.x) * dz - (a.z - from.z) * dx) / across
  const along = ((a.x - from.x) * toward.z - (a.z - from.z) * toward.x) / across
  const y = from.y + toward.y * far
  const heights = points.map((p) => p.y)
  const hit = along >= 0 && along <= 1 && y >= Math.min(...heights) && y <= Math.max(...heights)
  return hit && far > 0 ? far : Infinity
}

/** A door and the wall that it is in are this near each other along a ray, metres. */
const wallToDoor = 0.4

/**
 * The part of the floor that a pointing hand means: where its ray comes down, or the foot of whatever
 * stands in the way. A hand held out at a table does not mean the floor behind it. One held out at a door means the
 * next room, though a headset reports the wall right across it.
 */
export function pointedAt(ray: Ray, surfaces: readonly Surface[]): Point | undefined {
  const { from, toward } = ray
  const floor = onFloor(ray)
  let nearest = floor ? -from.y / toward.y : Infinity
  let spot = floor
  const doors = surfaces.filter(({ label }) => label === 'door').map(({ points }) => meetsWall(ray, points))
  for (const { upright, points } of surfaces) {
    let far = Infinity
    if (upright) {
      far = meetsWall(ray, points)
      if (doors.some((door) => Math.abs(door - far) < wallToDoor)) continue
    } else {
      far = (points[0].y - from.y) / toward.y
      const at = { x: from.x + toward.x * far, z: from.z + toward.z * far }
      if (!(far > 0) || !inside(at, points)) far = Infinity
    }
    if (far >= nearest) continue
    nearest = far
    spot = { x: from.x + toward.x * far, z: from.z + toward.z * far }
  }
  return spot
}

/** The same spot, brought within reach of the visitor and out of their way. */
export function withinReach(spot: Point, visitor: Point, most = reach.most): Point {
  const away = distance(visitor, spot)
  const kept = Math.min(most, Math.max(reach.least, away))
  return kept === away ? spot : step(visitor, heading(visitor, spot), kept)
}

/** How far a floor of no known shape is taken to go on past the people on it. */
const beyond = 3

/** The floor, or a patch around everybody on it when its edges are not known, as on most phones. */
export function openFloor(area: Area, people: readonly Point[]): Area {
  if (area.bounds.length) return area
  const [xs, zs] = [people.map((p) => p.x), people.map((p) => p.z)]
  const [left, right] = [Math.min(...xs) - beyond, Math.max(...xs) + beyond]
  const [back, front] = [Math.min(...zs) - beyond, Math.max(...zs) + beyond]
  const bounds = [
    [
      { x: left, z: back },
      { x: right, z: back },
      { x: right, z: front },
      { x: left, z: front }
    ]
  ]
  return { ...area, bounds }
}

/** A place for the avatar to stand, and whether there is room for it there. */
export interface Spot extends Point {
  free: boolean
}

/** The spot that this ray chooses: what it points at, or the clear floor beside that. */
export function chooseSpot(
  ray: Ray,
  visitor: Point,
  area: Area,
  surfaces: readonly Surface[],
  most?: number
): Spot {
  const { toward } = ray
  const ahead = step(visitor, Math.atan2(toward.x, toward.z), most ?? reach.most)
  const wanted = withinReach(pointedAt(ray, surfaces) ?? ahead, visitor, most)
  const apart = (p: Point) => distance(p, visitor) > reach.least - 0.05
  const spot = nearestFree(wanted, openFloor(area, [visitor, wanted]), 0.6, apart)
  return { ...(spot ?? wanted), free: !!spot }
}

/** How long a hand that no longer points at the room keeps the ring, milliseconds. */
const linger = 250

/**
 * Whose ray the ring follows. It stays with one hand while two are held out: the right one, until the other
 * presses.
 */
export class RingHolder {
  private by?: number
  private rank = 0
  private pressed?: number
  private seen = -Infinity
  private ray?: Ray

  /** A pointer is on the room. */
  follow(id: number, ray: Ray, now: number, { press = false, right = false } = {}) {
    if (press) this.pressed = id
    const rank = id === this.pressed ? 2 : right ? 1 : 0
    if (id !== this.by && now - this.seen < linger && rank <= this.rank) return
    this.by = id
    this.rank = rank
    this.seen = now
    this.ray = ray
  }

  /** The ray to go by. Undefined when no hand points at the room, so the middle of the view has to do. */
  at(now: number): Ray | undefined {
    return now - this.seen < linger ? this.ray : undefined
  }
}

/** Knows a tap on the room: a press that begins on it, ends on it, and has not been on the panel in between. */
export class Taps {
  private pressed?: number

  press(pointer: number) {
    this.pressed = pointer
  }

  /** The pointer is on something else now. */
  leave(pointer: number) {
    if (this.pressed === pointer) this.pressed = undefined
  }

  /** Whether letting go here makes it a tap. */
  release(pointer: number): boolean {
    const tapped = this.pressed === pointer
    this.leave(pointer)
    return tapped
  }
}

/** How still a pointing hand has to be, and for how long, to mean the spot, metres and milliseconds. */
const steady = { within: 0.25, long: 350 }

/**
 * What a hand points at while somebody says "over there". It has to be held there, so the way up to a spot
 * and down from it again are not taken for one.
 */
export class Pointing {
  private at?: Point
  private since = 0

  /** A pointer is on this part of the floor. Returns the spot once that is where it is meant to be. */
  hold(spot: Point, now: number): Point | undefined {
    if (!this.at || distance(this.at, spot) > steady.within) {
      this.at = spot
      this.since = now
    }
    return now - this.since >= steady.long ? spot : undefined
  }
}

/** How many hits in a row have to agree, and how closely, before they are taken for the floor. */
const agreeing = { hits: 12, within: 0.04 }

/** Finds the floor's height from hit tests, for a device that reports no surfaces. */
export class FloorHits {
  private heights: number[] = []

  /** Another hit at this height, for eyes at that one. The floor's height once enough of them agree. */
  add(y: number, eye: number): number | undefined {
    if (!underfoot(y, eye)) return undefined
    this.heights = [...this.heights.slice(1 - agreeing.hits), y]
    const { heights } = this
    if (heights.length < agreeing.hits || Math.max(...heights) - Math.min(...heights) > agreeing.within)
      return undefined
    return heights.reduce((sum, height) => sum + height, 0) / heights.length
  }
}
