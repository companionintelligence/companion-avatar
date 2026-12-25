import type { Point } from './navigation'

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

/** Which way somebody walks and how fast, from where they are one moment after the other. */
export class VisitorWalk {
  /** Metres a second. */
  velocity: Point = { x: 0, z: 0 }
  /** The last of the way they went. */
  private course: Point = { x: 0, z: 0 }
  walking = false
  /** For how long they have not been walking, seconds. */
  still = 0
  private seen?: Point
  /** Where they last stood. */
  private stood?: Point

  get speed() {
    return Math.hypot(this.velocity.x, this.velocity.z)
  }

  /** The way they go, as a heading. */
  get way() {
    return Math.atan2(this.course.x, this.course.z)
  }

  watch(dt: number, at: Point) {
    if (!(dt > 0)) return
    const { seen = at, velocity, course } = this
    const [x, z] = [at.x - seen.x, at.z - seen.z]
    this.seen = { ...at }
    const long = Math.hypot(x, z)
    if (long < jump) {
      const share = 1 - Math.exp(-quick * dt)
      velocity.x += (x / dt - velocity.x) * share
      velocity.z += (z / dt - velocity.z) * share
      const kept = Math.exp(-long / bend)
      course.x = course.x * kept + x
      course.z = course.z * kept + z
    } else for (const measured of [velocity, course]) Object.assign(measured, { x: 0, z: 0 })
    const { speed } = this
    if (!this.stood || speed < walks.to) this.stood = { ...at }
    const gone = Math.hypot(at.x - this.stood.x, at.z - this.stood.z)
    this.walking = speed > walks.to && (this.walking || (speed > walks.from && gone > sway))
    this.still = this.walking ? 0 : this.still + dt
  }
}
