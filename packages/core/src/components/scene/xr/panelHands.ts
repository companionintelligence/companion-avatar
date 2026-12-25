/** A fingertip this near is on the panel, metres. */
const contact = 0.03
/** It trembles as it leaves, so it cannot press again for this long, milliseconds. */
const settle = 350

/**
 * What the visitor's hands do on the panel. A ray presses a button by going down and up on it, so a slip
 * can be taken back by sliding off. A fingertip presses as it lands.
 */
export class PanelHands {
  /** The button each pointer is on. The one that moved last is the one lit up. */
  private over = new Map<number, string>()
  private held = new Map<number, string>()
  /** The fingertips on the panel, and when each of them pressed last. */
  private landed = new Set<number>()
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

  /** A ray goes down. */
  press(pointer: number, button: string | undefined) {
    if (!button) return
    this.move(pointer, button)
    this.held.set(pointer, button)
  }

  /** A ray comes up. Returns the button that it has pressed. */
  release(pointer: number, button: string | undefined): string | undefined {
    const held = this.held.get(pointer)
    this.held.delete(pointer)
    return held === button ? held : undefined
  }

  /** A fingertip is this far from the panel, metres. Says whether it has just landed on it. */
  lands(pointer: number, far: number): boolean {
    if (far > contact) {
      this.landed.delete(pointer)
      this.held.delete(pointer)
      return false
    }
    if (this.landed.has(pointer)) return false
    this.landed.add(pointer)
    return true
  }

  /** A fingertip has landed on this button. Returns it if that is a press. */
  tap(pointer: number, button: string | undefined, now: number): string | undefined {
    if (!button) return undefined
    this.press(pointer, button)
    const again = now - (this.touched.get(pointer) ?? -Infinity) < settle
    this.touched.set(pointer, now)
    return again ? undefined : button
  }

  leave(pointer: number) {
    this.over.delete(pointer)
    this.held.delete(pointer)
    this.landed.delete(pointer)
    this.busy = this.over.size > 0
  }
}
