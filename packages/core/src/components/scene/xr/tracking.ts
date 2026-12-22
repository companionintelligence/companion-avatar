/** A gap in tracking shorter than this goes unnoticed, milliseconds. */
export const blink = 750
/** With no frame at all for this long the device has been asleep, whatever it says about it, milliseconds. */
const nap = 3000

/** Whether the device knows where it is, with the blinks left out. */
export class Tracking {
  lost = false
  /** When the present gap began. */
  private since?: number
  private last?: number
  private readonly tell: { lost: () => void; found: () => void }

  constructor(tell: { lost: () => void; found: () => void }) {
    this.tell = tell
  }

  /**
   * Called every frame, and whenever the session says that it is hidden. `good` is whether the device knew
   * its place. A page that only stalls for a moment has not lost it.
   */
  update(now: number, good: boolean) {
    if (this.last !== undefined && now - this.last > nap) this.since ??= this.last
    if (!good) this.since ??= now
    this.last = now
    if (this.since !== undefined && !this.lost && now - this.since >= blink) {
      this.lost = true
      this.tell.lost()
    }
    if (!good) return
    this.since = undefined
    if (!this.lost) return
    this.lost = false
    this.tell.found()
  }
}
