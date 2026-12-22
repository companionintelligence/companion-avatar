import { Vector3 } from 'three'
import { sides, smooth, type Side } from './figure'

/** One foot as a pose has it: the ball of the foot, the way it points, and how far its sole is off the floor. */
export interface Footing {
  at: Vector3
  /** Radians from the avatar's front toward its left. */
  heading: number
  low: number
}

interface Foot {
  /** Where it was last set down, carried along as the body moves over it. */
  at: Vector3
  heading: number
  down: boolean
  /** 1 while it stands there, falling to 0 as it is carried to where the pose has it. */
  hold: number
  /** How far off the floor the pose had it when it was set down, soon gone. */
  gap: number
}

/** A foot this far from where the pose wants it, metres and radians, takes a step to get there. */
const stretch = 0.08
const swivel = 0.45
/** Seconds a step takes, and how high it goes, metres. */
const seconds = 0.32
const high = 0.045

const UP = new Vector3(0, 1, 0)
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const loose = (): Foot => ({ at: new Vector3(), heading: 0, down: false, hold: 0, gap: 0 })

/**
 * Feet that stay where they are put. A pose only says where the feet are against the body, so when the body
 * turns, or one pose blends into another, they would skate. Here a foot on the floor holds still until the clip
 * lifts it, or until it is so far from its place that a person would take a step. One goes at a time.
 */
export class Stance {
  private readonly feet: Record<Side, Foot> = { left: loose(), right: loose() }

  /**
   * Move each footing from where the pose has it to where the foot really is. `ahead` and `spun` say how far the
   * body went since the last frame. `grip` is how much the feet hold: 0 leaves them to the clip.
   */
  settle(dt: number, wanted: Record<Side, Footing>, ahead: number, spun: number, grip: number) {
    for (const side of sides) {
      const foot = this.feet[side]
      const other = this.feet[side === 'left' ? 'right' : 'left']
      const goal = wanted[side]
      foot.at.z -= ahead
      foot.at.applyAxisAngle(UP, -spun)
      foot.heading -= spun
      if (grip < 0.001) {
        foot.down = false
        foot.hold = 0
        continue
      }
      const turn = wrap(foot.heading - goal.heading)
      if (foot.down) {
        const off = Math.hypot(foot.at.x - goal.at.x, foot.at.z - goal.at.z)
        // The clip picks it up, or it is too far from its place, and the other one can hold the body meanwhile.
        const going = goal.low > 0.02 || off > stretch || Math.abs(turn) > swivel
        if ((going && other.down) || off > 3 * stretch || Math.abs(turn) > 3 * swivel) foot.down = false
      } else foot.hold = Math.max(0, foot.hold - dt / seconds)

      const hold = smooth(foot.hold) * grip
      foot.gap *= Math.exp(-dt * 12)
      const low = goal.low + (foot.gap - goal.low) * hold
      goal.at.x += (foot.at.x - goal.at.x) * hold
      goal.at.z += (foot.at.z - goal.at.z) * hold
      goal.at.y += low - goal.low + Math.max(0, high * Math.sin(Math.PI * foot.hold) - low) * grip
      goal.heading += turn * hold
      if (foot.down || foot.hold > 0 || goal.low > 0.012) continue
      foot.at.copy(goal.at)
      foot.heading = goal.heading
      foot.down = true
      foot.hold = 1
      foot.gap = goal.low
    }
  }
}
