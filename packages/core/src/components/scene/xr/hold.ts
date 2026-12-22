import type { Action, Director, StageEvent } from '@ci-avatar/engine/walk'

/**
 * Stops the avatar while the device does not know where it is. The order is kept the way any stop keeps
 * one, so a button or "keep going" takes it up again, and nothing else does: a walk that started again by
 * itself could begin while the visitor is looking away.
 */
export class Hold {
  private lost = false
  /** The order that the loss cut short. */
  private cut?: Action
  private readonly director: Director

  constructor(director: Director) {
    this.director = director
  }

  /** The device has lost its place. */
  pause() {
    this.lost = true
    // Nothing moves the legs on until it is found, so they must not be left in the middle of a step.
    this.director.steer(0, 0, 0)
    this.director.turning = 0
    this.stop()
  }

  /** The device has found its place again. What was asked for in the meantime waits for a word as well. */
  ready() {
    if (this.lost) this.stop()
    this.lost = false
  }

  private stop() {
    const { director } = this
    if (!director.busy) return
    const landing = director.posture === 'sitting'
    director.order({ do: 'stay' })
    // On its way into a chair it still gets there, and then there is nothing left to go on with.
    if (landing) director.paused = undefined
    this.cut = director.paused
  }

  /** Whether an order was cut short, and waits for the visitor's word to go on. */
  get waiting(): boolean {
    // Any other order is an answer, and so is one given long after.
    if (this.director.paused !== this.cut) this.cut = undefined
    return !this.lost && !!this.cut
  }

  /** A stop means no to that question. The order can still be taken up by asking for it. */
  heard(event: StageEvent) {
    if (event.type === 'done' && event.action.do === 'stop') this.cut = undefined
  }

  /** The visitor has said to carry on. */
  go() {
    if (this.waiting) this.director.order({ do: 'resume' })
  }

  /** Whether the avatar may move on this frame. A body half way into a chair or out of it always finishes. */
  moves(): boolean {
    const { posture } = this.director
    return !this.lost || posture === 'sitting' || posture === 'rising'
  }
}
