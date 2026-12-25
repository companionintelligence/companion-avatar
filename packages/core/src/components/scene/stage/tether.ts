/** How fast a camera comes in where the floor behind it ends, and goes out again, metres a second. */
const [inward, outward] = [12, 4]
/** From here on a camera that is brought in is close to the avatar, and from here on right beside it, metres. */
const [close, beside] = [1.7, 1]

/**
 * How far off a camera is that has to stay over a floor. It comes in where the floor ends, and when the visitor turns on
 * to where there is more of it, goes back to as far off as they had it.
 */
export class Tether {
  /** How far off the visitor had it. */
  private wish = 0
  /** Where it was put last, until something else moves the camera. */
  private held?: number

  /** Somebody else has the camera. */
  drop() {
    this.held = undefined
  }

  /** The next distance, from the one it has now and as far as there is floor. */
  step(off: number, floor: number, dt: number): number {
    // The visitor has come closer by themselves, or gone back.
    const moved = this.held === undefined ? -1 : off - this.held
    if (moved < -1e-3) this.wish = off
    else if (moved > 1e-3) this.wish = Math.max(this.wish, off)
    const goal = Math.min(this.wish, floor)
    this.held = goal < off ? Math.max(goal, off - inward * dt) : Math.min(goal, off + outward * dt)
    return this.held
  }

  /** How much closer it is than the visitor had it, from 0 for not close at all to 1 for right beside the avatar. */
  get pull(): number {
    const { wish, held = wish } = this
    return Math.min(1, Math.max(0, (Math.min(close, wish) - held) / (close - beside)))
  }
}
