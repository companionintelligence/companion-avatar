import type { Walker } from './navigation'

/** A gap in tracking shorter than this goes unnoticed, milliseconds. */
export const blink = 750

/**
 * Carries a walk over gaps in tracking. The companion stands still while the headset does not know where it is. After
 * a blink it walks on by itself. After anything longer the wearer has looked away, so it waits to be told.
 */
export class Tracking {
  on = false
  private lostAt?: number
  private long = false

  /** No position this frame. True once, when the gap stops being a blink. */
  lost(now: number, walker: Walker): boolean {
    this.on = false
    this.lostAt ??= now
    walker.hold('Paused')
    if (this.long || now - this.lostAt < blink) return false
    return (this.long = true)
  }

  found(now: number, walker: Walker) {
    if (this.on) return
    this.on = true
    if (this.lostAt !== undefined && now - this.lostAt < blink) walker.resume()
    this.lostAt = undefined
    this.long = false
  }
}
