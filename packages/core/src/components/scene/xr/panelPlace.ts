import { delta, distance, heading, step, type Point } from '@ci-avatar/engine/walk'
import { panel } from './panelLayout'
import type { Stand } from './visitor'

/** Where the panel hangs in the tracked space: `yaw` is the way it faces, and `tilt` how far that is up. */
export interface Hung extends Stand {
  tilt: number
}

// At 45° to the side, the panel clears the right hand’s ray to the near-left
// displays. A 36 cm drop over 60 cm of horizontal reach keeps it 70 cm away.
const low = 0.36
const aside = Math.PI / 4
const reaches = [0.6, 0.48, 0.4, 0.33]
/** How far the visitor may turn, walk or crouch before the panel comes along. A look must not move it. */
const slack = { yaw: 0.9, metres: 0.35, height: 0.25 }
/** Seconds they have to have settled into it. */
const settled = 0.3
/** Further than this from the eyes and it is out of reach, so it comes even while it is pointed at. */
const lost = 1.3

const at = (eyes: Stand, side: number, out: number): Hung => {
  const spot = step(eyes, eyes.yaw + side * aside, out)
  return { ...spot, y: eyes.y - low, yaw: heading(spot, eyes), tilt: Math.atan2(low, out) }
}

/**
 * Where to hang the panel for somebody looking this way: low, an arm's length off, and to the side that is
 * further from the avatar, so that it never hangs over the avatar's face. `open` says whether a spot is
 * clear of the walls.
 */
export function hangPanel(eyes: Stand, avatar?: Point, open: (spot: Point) => boolean = () => true): Hung {
  // Yaw grows to the left. With the avatar dead ahead the panel goes there, out of the way of a right hand
  // that points at things in the scene.
  const side = avatar && delta(eyes.yaw, heading(eyes, avatar)) > 0.05 ? -1 : 1
  const places = reaches.map((out) => at(eyes, side, out))
  return places.find(open) ?? places[places.length - 1]
}

/** Half the width of a face, and a little air, metres. */
const cheek = 0.13

/** Whether the panel, hanging there, is between these eyes and a face. */
export function covers({ x, y, z, yaw, tilt }: Hung, eyes: Stand, face: Point & { y: number }): boolean {
  const [dx, dy, dz] = [face.x - eyes.x, face.y - eyes.y, face.z - eyes.z]
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
  // How far along the line to the face it meets the panel, and where on the panel that is.
  const off = (px: number, py: number, pz: number) =>
    (px * sin + pz * cos) * Math.cos(tilt) + py * Math.sin(tilt)
  const along = off(x - eyes.x, y - eyes.y, z - eyes.z) / off(dx, dy, dz)
  if (!(along > 0 && along < 1)) return false
  const [mx, my, mz] = [eyes.x + dx * along - x, eyes.y + dy * along - y, eyes.z + dz * along - z]
  const right = mx * cos - mz * sin
  const up = my * Math.cos(tilt) - (mx * sin + mz * cos) * Math.sin(tilt)
  const spare = cheek * along
  return Math.abs(right) < panel.width / 2000 + spare && Math.abs(up) < panel.height / 2000 + spare
}

/** How the panel is to move on a frame. */
export interface Hanging {
  /** A ray or a finger is on it, so it must not slip away. */
  used: boolean
  /** A hand is holding one of its buttons down. */
  held?: boolean
  /** Jump where it would glide. */
  calm: boolean
  /** The avatar's face, when it is in view. The panel gets out of its way. */
  face?: Point & { y: number }
  /** Whether a spot is clear of the walls. */
  open?: (spot: Point) => boolean
}

/** Keeps the panel at hand. It stays where it hangs until the visitor has turned or walked away from it. */
export class PanelPlace {
  private now?: Hung
  /** The eyes as they were when it was last hung. */
  private from?: Stand
  private away = 0
  /** Whether it is on its way to somewhere else. */
  gliding = false

  /** Hang it afresh at once, in front of wherever the visitor is by then. */
  reset() {
    this.now = undefined
  }

  update(dt: number, eyes: Stand, wanted: Hung, { used, held, calm, face, open }: Hanging): Hung {
    if (!this.now || !this.from) {
      this.from = eyes
      this.gliding = false
      return (this.now = wanted)
    }
    // It holds still under a hand. Once it is on its way only a button held down stops it, because that way
    // leads across the visitor's own hands.
    if ((this.gliding ? held : used) && distance(this.now, eyes) < lost) {
      this.away = 0
      return this.now
    }
    const { from } = this
    const left =
      (face && covers(this.now, eyes, face)) ||
      // A stick moves the visitor without a step of theirs, and can bring it into a wall.
      (open && !open(this.now) && open(wanted)) ||
      Math.abs(delta(from.yaw, eyes.yaw)) > slack.yaw ||
      distance(from, eyes) > slack.metres ||
      Math.abs(from.y - eyes.y) > slack.height
    this.away = left ? this.away + dt : 0
    if (this.away > settled) {
      this.away = 0
      this.from = eyes
      this.gliding = true
    }
    if (!this.gliding) return this.now
    const share = calm ? 1 : 1 - Math.exp(-dt * 7)
    const { now } = this
    const mix = (a: number, b: number) => a + (b - a) * share
    this.now = {
      x: mix(now.x, wanted.x),
      y: mix(now.y, wanted.y),
      z: mix(now.z, wanted.z),
      yaw: now.yaw + delta(now.yaw, wanted.yaw) * share,
      tilt: mix(now.tilt, wanted.tilt)
    }
    // Follows the visitor until it is there, and then hangs still again.
    if (Math.hypot(distance(this.now, wanted), this.now.y - wanted.y) < 0.01) {
      this.gliding = false
      this.from = eyes
    }
    return this.now
  }
}
