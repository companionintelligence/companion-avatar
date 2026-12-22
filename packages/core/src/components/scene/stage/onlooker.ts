import type { Point, Pose } from '@ci-avatar/engine/walk'

export type Triple = [number, number, number]

/** The parts of three's Vector3 the camera and its target are moved through. */
interface Place {
  x: number
  y: number
  z: number
}

const flat = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
/** The turn from one heading to another, the short way round. */
const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** How far a seat brings the head down, and behind the feet, for a body of life size, metres. */
export const seatDrop = 0.42

/** What the flat-screen camera needs to know about the avatar. */
export interface Subject extends Point {
  /** Height of its head above the floor. */
  head: number
  /** Whether it is moving about or changing size, so the picture may have to change with it. */
  active: boolean
  /** What it is showing the visitor, which belongs in the picture with it. */
  shows?: Place
  /** Whether it has no body below its head. */
  floats?: boolean
}

export interface Lens {
  /** Tangent of half the vertical field of view. */
  half: number
  /** Tangent of half the horizontal one. */
  wide: number
  /** How much of the picture above its middle is free, 0 to 1. On a phone a bar lies over the rest. */
  top?: number
  /** How much floor the avatar may put between them before the camera comes along, metres. */
  far: number
  /** Cut instead of easing, for someone who has asked for less motion. */
  jump?: boolean
}

/**
 * The flat-screen camera while the avatar moves about.
 *
 * It is a person standing in the room, not a camera on a string: it turns to keep the avatar in the picture,
 * takes one step back when a walk would leave a close-up, and walks along only when it is left behind. It
 * turns to what it is being shown as well, as far as the avatar stays in the picture. The visitor's own drags
 * and pinches are kept, because everything here moves the view from where it is.
 */
export class Onlooker {
  private last?: Point
  private back?: number
  /** How far the view is turned from the avatar to what it shows, and raised to it, radians. */
  private aside = { turn: 0, rise: 0 }
  /** What that has added to the point looked at. */
  private added = { x: 0, y: 0, z: 0 }
  /** Whether the height of the picture is still this camera's to choose. A drag takes that away. */
  private framing = false

  /** A new scene, a new character or a new view: nothing to carry over. */
  reset() {
    this.last = undefined
    this.letGo()
  }

  /** Step back until this much floor lies between the camera and the avatar, to see the whole body. */
  stepBack(distance: number) {
    this.back = distance
    this.framing = true
  }

  /** The visitor has taken hold of the view. */
  letGo() {
    this.back = undefined
    this.framing = false
    this.aside = { turn: 0, rise: 0 }
    this.added = { x: 0, y: 0, z: 0 }
  }

  get stepping() {
    return this.back !== undefined
  }
  /** Whether it has stepped back to watch, and nobody has touched the view since. */
  get managing() {
    return this.framing
  }

  /** Move the camera and what it looks at by one frame. */
  update(dt: number, avatar: Subject, camera: Place, target: Place, lens: Lens) {
    const { half, top = 0.88, far, jump = false } = lens
    const from = this.last ?? avatar
    this.last = { x: avatar.x, z: avatar.z }
    target.x += avatar.x - from.x - this.added.x
    target.y -= this.added.y
    target.z += avatar.z - from.z - this.added.z

    const share = jump ? 1 : 1 - Math.exp(-dt * 3.4)
    let away = flat(camera, target)
    if (this.back !== undefined) {
      const short = this.back - away
      if (short > 0.02) {
        const [dx, dz] = away > 1e-3 ? [(camera.x - target.x) / away, (camera.z - target.z) / away] : [0, 1]
        const step = short * share
        camera.x += dx * step
        camera.z += dz * step
        away += step
      } else this.back = undefined
    }
    if (away > far) {
      // Coming along closes the gap at a walking pace rather than being towed.
      const step = jump ? away - far : Math.min(away - far, dt * (0.6 + (away - far) * 2.5))
      camera.x += ((target.x - camera.x) / away) * step
      camera.z += ((target.z - camera.z) / away) * step
      away -= step
    }

    // From afar the whole body is the picture. Up close it is the face, which must never leave the frame:
    // look no lower than leaves the crown just inside the top edge.
    const crown = Math.atan2(avatar.head * 1.12 - camera.y, away)
    const lowest = camera.y + away * Math.tan(crown - Math.atan(half) * top)
    // Where there is a bar over the top of the picture there are buttons over the foot of it, too.
    const middle = avatar.head * (avatar.floats ? 1 : top < 0.8 ? 0.5 : 0.6)
    if (target.y < lowest && (this.framing || avatar.active))
      target.y += (lowest - target.y) * (jump ? 1 : 1 - Math.exp(-dt * 8))
    else if (this.framing) target.y += (Math.max(middle, lowest) - target.y) * share

    const wanted = this.framing && avatar.shows ? turned(avatar, avatar.shows, camera, target, lens) : ahead
    // Slower than the step back, so that the eye can follow.
    const eased = jump ? 1 : 1 - Math.exp(-dt * 2.2)
    this.aside.turn += (wanted.turn - this.aside.turn) * eased
    this.aside.rise += (wanted.rise - this.aside.rise) * eased
    const { turn, rise } = this.aside
    if (Math.abs(turn) + Math.abs(rise) < 1e-4) {
      this.added = { x: 0, y: 0, z: 0 }
      return
    }
    const [dx, dz] = [target.x - camera.x, target.z - camera.z]
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)]
    const pitch = Math.atan2(target.y - camera.y, away)
    this.added = {
      x: dx * cos + dz * sin - dx,
      y: away * (Math.tan(pitch + rise) - Math.tan(pitch)),
      z: dz * cos - dx * sin - dz
    }
    target.x += this.added.x
    target.y += this.added.y
    target.z += this.added.z
  }
}

const ahead = { turn: 0, rise: 0 }

/** How far to turn and raise a view for something beside the avatar or above it, and still see the avatar. */
function turned(avatar: Subject, thing: Place, camera: Place, target: Place, { half, wide, top = 0.88 }: Lens) {
  const bearing = (to: Point) => Math.atan2(to.x - camera.x, to.z - camera.z)
  const height = (y: number, away: number) => Math.atan2(y - camera.y, Math.max(away, 0.3))
  const middle = bearing(target)
  const [side, body] = [turnTo(middle, bearing(thing)), turnTo(middle, bearing(avatar))]
  const edge = Math.atan(wide)
  // It may stand near the edge of the picture. The avatar is half a metre across, and all of that stays in.
  const reach = edge * 0.78
  const room = Math.max(0, edge - Math.atan2(0.32, flat(camera, avatar)))
  const turn = clamp(side - clamp(side, -reach, reach), Math.min(0, body - room), Math.max(0, body + room))
  const level = height(target.y, flat(camera, target))
  const over = height(thing.y, flat(camera, thing)) - level - Math.atan(half * top * 0.85)
  // The face goes no lower than a little under the middle.
  const spare = height(avatar.head, flat(camera, avatar)) - level + Math.atan(half * 0.25)
  return { turn, rise: clamp(over, 0, Math.max(0, spare)) }
}

/** Where a view belongs: the spot the avatar is on, the way it faces, its size, and how far a seat lowers it. */
export interface Anchor extends Pose {
  y: number
  size: number
}

/** Where a point fixed to the avatar goes when the avatar moves, turns or grows from one state to another. */
export function carry([x, y, z]: Triple, from: Anchor, to: Anchor): Triple {
  const turn = to.yaw - from.yaw
  const grown = to.size / from.size
  const [sin, cos] = [Math.sin(turn) * grown, Math.cos(turn) * grown]
  const [dx, dz] = [x - from.x, z - from.z]
  return [to.x + dx * cos + dz * sin, to.y + (y - from.y) * grown, to.z - dx * sin + dz * cos]
}

/**
 * Whether the pointer moved so far between down and up that it was dragging the view. A headset's ray and a
 * fingertip have no pixels to count, and the pointer events library throws when it is asked for them.
 */
export function wasDrag(event: { readonly delta?: number }): boolean {
  try {
    return (event.delta ?? 0) > 6
  } catch {
    return false
  }
}

/** Which way to look from one point to see another, for a body facing `yaw`: left and up are positive. */
export function lookAngles(
  eye: Place,
  yaw: number,
  target: Place
): { yaw: number; pitch: number; distance: number } {
  const [dx, dy, dz] = [target.x - eye.x, target.y - eye.y, target.z - eye.z]
  const level = Math.hypot(dx, dz)
  const turn = Math.atan2(dx, dz) - yaw
  return {
    yaw: level < 1e-3 ? 0 : Math.atan2(Math.sin(turn), Math.cos(turn)),
    pitch: Math.atan2(dy, Math.max(level, 1e-3)),
    distance: level
  }
}
