import type { Point } from './navigation'

/**
 * How far before the middle of somebody their eyes are, or the phone they see by, metres. As they turn on the spot it
 * swings by so much, and they have gone nowhere.
 */
const before = { eyes: 0.1, phone: 0.4 }
/** Somebody walks from the one speed on, and has stopped again below the other, metres a second. */
const walks = { from: 0.2, to: 0.1 }
/** Who only leans over, or shifts from one foot to the other, has not set off yet, metres. */
export const sway = 0.4
/** No step is as long as this: the view was set anew, or the headset had lost its place, metres. */
const jump = 0.7
/** How quickly the measure follows, a second. Any quicker, and the swing of the steps shows in it. */
const quick = 3
/** Over how much of the way its direction is taken, metres. Each step swings to a side, the more so in a slow walk. */
const bend = 0.3

const far = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z)

/** Which way somebody walks and how fast, from where they are one moment after the other. */
export class VisitorWalk {
  /** Metres a second. */
  velocity: Point = { x: 0, z: 0 }
  /** The last of the way they went. */
  private course: Point = { x: 0, z: 0 }
  walking = false
  /** For how long they have not been walking, seconds. */
  still = 0
  /** The middle of them. */
  middle: Point = { x: 0, z: 0 }
  private last?: { at: Point; middle: Point }
  /** Where they last stood. */
  private stood?: Point

  get speed() {
    return Math.hypot(this.velocity.x, this.velocity.z)
  }

  /** The way they go, as a heading. */
  get way() {
    return Math.atan2(this.course.x, this.course.z)
  }

  /** `at` is where their eyes are, or their `phone`, and `look` the way they look. */
  watch(dt: number, at: Point, look = 0, phone = false) {
    const back = phone ? before.phone : before.eyes
    const middle = { x: at.x - back * Math.sin(look), z: at.z - back * Math.cos(look) }
    this.middle = middle
    if (!(dt > 0)) return
    const { last = { at, middle }, velocity, course } = this
    this.last = { at: { ...at }, middle }
    const long = far(last.at, at)
    if (long < jump) {
      const share = 1 - Math.exp(-quick * dt)
      velocity.x += ((middle.x - last.middle.x) / dt - velocity.x) * share
      velocity.z += ((middle.z - last.middle.z) / dt - velocity.z) * share
      const kept = Math.exp(-long / bend)
      course.x = course.x * kept + at.x - last.at.x
      course.z = course.z * kept + at.z - last.at.z
    } else for (const measured of [velocity, course]) Object.assign(measured, { x: 0, z: 0 })
    const { speed } = this
    if (!this.stood || speed < walks.to) this.stood = middle
    const off = far(this.stood, middle) > sway
    this.walking = speed > walks.to && (this.walking || (speed > walks.from && off))
    this.still = this.walking ? 0 : this.still + dt
  }
}
