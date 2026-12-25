import {
  clear,
  delta,
  distance,
  free,
  heading,
  nearestFree,
  personalSpace,
  segmentDistance,
  step,
  type Area,
  type Point,
  type Pose
} from '@ci-avatar/engine/walk'
import type { Ray } from './placing'

/**
 * Where a visitor in a headset stands in the scene. The headset owns its own camera, so nothing here moves
 * that: only the origin that the tracked space hangs from is moved, given as a pose on the scene's floor.
 */

/** A pose with a height: of eyes, of something held on to, of an origin. */
export interface Stand extends Pose {
  y: number
}

/** What holds a visitor up, for the parts of a session to read each frame. */
export interface Ground {
  /** Where the tracked space hangs in the scene. */
  origin: Stand
  /** The visitor's eyes as they are tracked. Undefined until the device knows where it is. */
  tracked?: Stand
  /** Floor and furniture, in the scene. */
  area: Area
}

/** How far off people stand to talk, metres. */
const talking = 1.8

/** A tracked point, in the scene. */
export function fromOrigin(origin: Pose, { x, z }: Point): Point {
  const [sin, cos] = [Math.sin(origin.yaw), Math.cos(origin.yaw)]
  return { x: origin.x + x * cos + z * sin, z: origin.z - x * sin + z * cos }
}

/** A point of the scene, in the tracked space. */
export function toOrigin(origin: Pose, { x, z }: Point): Point {
  const [dx, dz] = [x - origin.x, z - origin.z]
  const [sin, cos] = [Math.sin(origin.yaw), Math.cos(origin.yaw)]
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos }
}

/** A tracked pose, in the scene. */
export const inScene = (origin: Stand, tracked: Stand): Stand => ({
  ...fromOrigin(origin, tracked),
  y: origin.y + tracked.y,
  yaw: origin.yaw + tracked.yaw
})

/**
 * A tracked pose without its tilt. Its yaw is the way it looks along the floor, which is along its own -Z
 * for eyes and for anchors alike, or `last` when it looks straight up or down.
 */
export function standing({ position: { x, y, z }, orientation: q }: XRRigidTransform, last = 0): Stand {
  const [right, back] = [2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)]
  return { x, y, z, yaw: Math.hypot(right, back) > 0.1 ? Math.atan2(-right, -back) : last }
}

/** The line along which something tracked points, in the scene. */
export function sightline(origin: Stand, { position: p, orientation: q }: XRRigidTransform): Ray {
  const [x, y, z] = [
    -2 * (q.x * q.z + q.w * q.y),
    2 * (q.w * q.x - q.y * q.z),
    2 * (q.x * q.x + q.y * q.y) - 1
  ]
  const toward = fromOrigin({ x: 0, z: 0, yaw: origin.yaw }, { x, z })
  return { from: { ...fromOrigin(origin, p), y: origin.y + p.y }, toward: { ...toward, y } }
}

/** The origin that brings something tracked at `from` to `to`, wherever in their play area the visitor is. */
export function originFor(from: Pose, to: Pose): Pose {
  const yaw = to.yaw - from.yaw
  const swung = fromOrigin({ x: 0, z: 0, yaw }, from)
  return { x: to.x - swung.x, z: to.z - swung.z, yaw }
}

/** Turn the visitor about their own head. Turning the origin itself would swing them across the room. */
export const turnAbout = (origin: Pose, head: Pose, by: number): Pose =>
  originFor(head, { ...fromOrigin(origin, head), yaw: origin.yaw + head.yaw + by })

/**
 * Where to stand to talk to the avatar: in front of it, on clear floor, looking at it, and out of the `way` it
 * still has to go. A walk to a seat or up to a thing needs more room where it ends.
 */
export function facingAvatar(avatar: Pose, area: Area, way: readonly Point[] = []): Pose {
  const ideal = step(avatar, avatar.yaw, talking)
  const near = personalSpace + 0.1
  const room = (p: Point) => distance(p, avatar) > near
  const end = way.at(-1)
  const aside = (p: Point) =>
    room(p) &&
    (!end || distance(p, end) > near + 0.5) &&
    way.every((to, i) => segmentDistance(p, way[i - 1] ?? avatar, to) > near)
  const spot = nearestFree(ideal, area, 1.6, aside) ?? nearestFree(ideal, area, 1.6, room) ?? ideal
  return { ...spot, yaw: heading(spot, avatar) }
}

/** The ways to go when the straight one is closed, radians to either side. */
const slides = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]

/**
 * One step across the floor, or as much of it as furniture, walls and the avatar leave. Undefined when
 * there is none. Somebody who has really walked to where there is no floor may take any step that leads
 * back to it. The avatar has `space` metres around it to itself.
 */
export function stride(
  from: Point,
  way: number,
  length: number,
  area: Area,
  avatar: Point,
  space = personalSpace
): Point | undefined {
  if (!area.bounds.length) return undefined
  const back = free(from, area) ? undefined : nearestFree(from, area, 3)
  for (const slide of slides) {
    const to = step(from, way + slide, length * Math.cos(slide))
    const apart = distance(to, avatar)
    if (apart < space && apart < distance(from, avatar)) continue
    if (back ? distance(to, back) < distance(from, back) : clear(from, to, area)) return to
  }
  return undefined
}

/** One turn of the right stick, and one step of the left when the view must not glide. */
const snap = Math.PI / 6
const hop = 0.5
/** Metres a second at full stick: an easy walk. */
const pace = 1.3
/** A stick at rest is never quite at its middle. */
const rest = 0.2
/** A turn or a hop needs the stick well over, and then back again. */
const over = { on: 0.7, off: 0.35 }

export interface Sticks {
  /** Steps, in the visitor's own view, from -1 to 1. */
  right: number
  forward: number
  /** The other stick, sideways. */
  turn: number
}

/** What a frame of the sticks asks for: a turn, and a way to go. */
export interface Move {
  /** Radians to the left. */
  turn: number
  /** Metres, and the direction against straight ahead. */
  length: number
  way: number
  /** Whether the view glides, so the edge of it should darken. */
  gliding: boolean
}

/** Reads the two sticks: a snap or a hop each time one is pushed over, and a glide while it is held. */
export class Stepper {
  private turned = false
  private hopped = false

  read({ right, forward, turn }: Sticks, dt: number, calm: boolean): Move {
    const push = Math.min(1, Math.hypot(right, forward))
    const way = -Math.atan2(right, forward)
    const move: Move = { turn: 0, length: 0, way, gliding: false }
    if (Math.abs(turn) < over.off) this.turned = false
    else if (Math.abs(turn) > over.on && !this.turned) {
      this.turned = true
      move.turn = -Math.sign(turn) * snap
    }
    if (!calm) {
      move.gliding = push > rest
      move.length = move.gliding ? pace * ((push - rest) / (1 - rest)) * Math.min(dt, 0.05) : 0
    } else if (push < over.off) this.hopped = false
    else if (push > over.on && !this.hopped) {
      this.hopped = true
      move.length = hop
    }
    return move
  }
}

/** How far a stick is pushed at an avatar in vain before it brings the visitor any nearer, metres. */
const insist = 0.7

/** The avatar's place, and while it is busy with something the way it still has to go for that. */
export interface Going extends Pose {
  way?: readonly Point[]
}

/** The visitor's place in a scene of ours: in front of the avatar, and from there moved by two sticks. */
export class Visit implements Ground {
  origin: Stand = { x: 0, y: 0, z: 0, yaw: 0 }
  tracked?: Stand
  area: Area = { bounds: [], objects: [], circles: [] }
  /** The visitor's eyes, in the scene. */
  eyes?: Stand
  /** Whether the view is moving without the visitor, so that the edge of it should darken. */
  gliding = false
  private stepper = new Stepper()
  private there = false
  /** How far a stick has been pushed at the avatar without getting the visitor on, metres. */
  private pushed = 0

  /** Stand in front of the avatar again, from the next frame. */
  recenter() {
    this.there = false
  }

  /** `tracked` is where the headset is, and `calm` asks for steps in place of gliding. */
  update(tracked: Stand, sticks: Sticks, dt: number, calm: boolean, avatar: Going, area: Area) {
    this.tracked = tracked
    this.area = area
    if (!this.there) {
      const { eyes } = this
      // In front of a busy avatar there is a stove, or its way. The visitor keeps their own side then.
      const yaw = avatar.way && eyes ? heading(avatar, eyes) : avatar.yaw
      this.origin = { ...originFor(tracked, facingAvatar({ ...avatar, yaw }, area, avatar.way)), y: 0 }
    }
    this.there = true
    const { turn, length, way, gliding } = this.stepper.read(sticks, dt, calm)
    if (turn) this.origin = { ...turnAbout(this.origin, tracked, turn), y: 0 }
    const here = inScene(this.origin, tracked)
    // One that follows into a corner stands in the way out of it. It steps back from somebody who goes on
    // pushing, and where it cannot, they get past it all the same.
    const go = (space: number) =>
      length ? stride(here, here.yaw + way, length, area, avatar, space) : undefined
    const got = (to?: Point) =>
      to ? distance(here, to) * Math.cos(delta(here.yaw + way, heading(here, to))) : 0
    const to = go(personalSpace - Math.max(0, this.pushed - insist))
    if (distance(here, avatar) > personalSpace + 0.1) this.pushed = 0
    else if (got(go(0)) > got(to) + length * 0.3) this.pushed += length
    if (to)
      this.origin = { ...this.origin, x: this.origin.x + to.x - here.x, z: this.origin.z + to.z - here.z }
    this.gliding = gliding && !!to
    this.eyes = inScene(this.origin, tracked)
  }
}
