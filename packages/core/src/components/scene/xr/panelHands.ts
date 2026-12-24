/** A fingertip trembles as it leaves, so it cannot press again for this long, milliseconds. */
const settle = 350

/**
 * What the visitor's hands do on the panel. A ray presses a button by going down and up on it, so a slip
 * can be taken back by sliding off. A fingertip presses as it lands.
 */
export class PanelHands {
  /** The button each pointer is on. The one that moved last is the one lit up. */
  private over = new Map<number, string>()
  private held = new Map<number, string>()
  private touched = new Map<number, number>()

  /** The button to light up. */
  get lit(): string | undefined {
    return [...this.over.values()].at(-1)
  }
  /** Whether that button is held down. */
  get down(): boolean {
    return !!this.lit && [...this.held.values()].includes(this.lit)
  }
  /** Whether there is a hand on the panel at all. */
  busy = false
  /** Whether any button is held down. */
  get holding(): boolean {
    return this.held.size > 0
  }

  /** A pointer is on this button, or between two. Says whether it has just come to it. */
  move(pointer: number, button: string | undefined): boolean {
    this.busy = true
    if (this.over.get(pointer) === button) return false
    this.over.delete(pointer)
    if (button) this.over.set(pointer, button)
    return !!button
  }

  /** Returns the button that a fingertip has pressed. */
  press(pointer: number, button: string | undefined, finger: boolean, now: number): string | undefined {
    if (!button) return undefined
    this.move(pointer, button)
    this.held.set(pointer, button)
    if (!finger) return undefined
    const again = now - (this.touched.get(pointer) ?? -Infinity) < settle
    this.touched.set(pointer, now)
    return again ? undefined : button
  }

  /** Returns the button that a ray has pressed. */
  release(pointer: number, button: string | undefined, finger: boolean): string | undefined {
    const held = this.held.get(pointer)
    this.held.delete(pointer)
    return !finger && held === button ? held : undefined
  }

  leave(pointer: number) {
    this.over.delete(pointer)
    this.held.delete(pointer)
    this.busy = this.over.size > 0
  }
}
