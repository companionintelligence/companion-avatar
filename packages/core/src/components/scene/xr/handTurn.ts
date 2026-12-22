import type { Director } from '@ci-avatar/engine/walk'

/** Radians a second. */
const speed = 2.4

/**
 * Turns the avatar on its spot by hand, from a panel's button, and leaves it facing that way until it is
 * asked for something else.
 */
export class HandTurn {
  private left = 0
  private readonly director: Director

  constructor(director: Director) {
    this.director = director
  }

  /** So many radians more, a growing angle to the avatar's own left. */
  by(angle: number) {
    if (this.director.posture === 'stand') this.left += angle
  }

  /** After the director has moved the body, every frame. */
  tick(dt: number) {
    const { director } = this
    if (!this.left) return
    if (director.busy || director.steering || director.posture !== 'stand') {
      this.left = 0
      return
    }
    const step = Math.sign(this.left) * Math.min(Math.abs(this.left), speed * dt)
    this.left -= step
    director.walker.yaw += step
    director.turned += step
    director.turning = step / dt
    // An idle avatar turns to face the visitor once they are this far to its side.
    director.walker.ease = Math.PI
  }
}
