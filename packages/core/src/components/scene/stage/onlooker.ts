import type { Point, Pose } from '@ci-avatar/engine/walk'

export type Triple = [number, number, number]

/** The parts of three's Vector3 the camera and its target are moved through. */
interface Place {
  x: number
  y: number
  z: number
}

const flat = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

/** How far a seat brings the head down, and behind the feet, for a body of life size, metres. */
export const seatDrop = 0.42

/** What the flat-screen camera needs to know about the avatar. */
export interface Subject extends Point {
  /** Height of its head above the floor. */
  head: number
  /** Whether it is moving about or changing size, so the picture may have to change with it. */
  active: boolean
}

export interface Lens {
  /** Tangent of half the vertical field of view. */
  half: number
  /** How much floor the avatar may put between them before the camera comes along, metres. */
  far: number
  /** Cut instead of easing, for someone who has asked for less motion. */
  jump?: boolean
}

/**
 * The flat-screen camera while the avatar moves about.
 *
 * It is a person standing in the room, not a camera on a string: it turns to keep the avatar in the picture,
 * takes one step back when a walk would leave a close-up, and walks along only when it is left behind. The
 * visitor's own drags and pinches are kept, because everything here moves the view from where it is.
 */
export class Onlooker {
  private last?: Point
  private back?: number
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
  }

  get stepping() {
    return this.back !== undefined
  }
  /** Whether it has stepped back to watch, and nobody has touched the view since. */
  get managing() {
    return this.framing
  }

  /** Move the camera and what it looks at by one frame. */
  update(dt: number, avatar: Subject, camera: Place, target: Place, { half, far, jump = false }: Lens) {
    const from = this.last ?? avatar
    this.last = { x: avatar.x, z: avatar.z }
    target.x += avatar.x - from.x
    target.z += avatar.z - from.z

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
    const lowest = camera.y + away * Math.tan(crown - Math.atan(half) * 0.88)
    if (target.y < lowest && (this.framing || avatar.active))
      target.y += (lowest - target.y) * (jump ? 1 : 1 - Math.exp(-dt * 8))
    else if (this.framing) target.y += (Math.max(avatar.head * 0.6, lowest) - target.y) * share
  }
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
