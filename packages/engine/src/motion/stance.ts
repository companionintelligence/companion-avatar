import { Vector3 } from 'three'
import { clamp, sides, smooth, type Side } from './figure'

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
  /** Whether it is still there. Otherwise it is on its way to where the pose has it. */
  placed: boolean
  /** How much of its step is left, from 1 as it lifts off to 0 as it stands. */
  step: number
  /** How far off the floor the pose had it when it was set down, soon gone. */
  gap: number
}

/** A foot this far from where the pose wants it, metres and radians, takes a step to get there. */
const stretch = 0.08
const swivel = 0.45
/** Seconds a step takes, and how high it goes, metres. */
const seconds = 0.32
const high = 0.045
/** The share of a step at either end in which the foot goes only up or down. Else it would skate as it touches. */
const upright = 0.15
/** How far a leg turns out and in, radians. When the body turns further than that, the foot turns on its ball. */
const outward = 1.05
const inward = 0.7

const UP = new Vector3(0, 1, 0)
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const loose = (): Foot => ({ at: new Vector3(), heading: 0, placed: false, step: 0, gap: 0 })
const stands = ({ placed, step }: Foot) => placed && step === 0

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
        foot.placed = false
        foot.step = 0
        continue
      }
      if (stands(foot)) {
        const out = side === 'left' ? 1 : -1
        foot.heading = out * clamp(out * foot.heading, -inward, outward)
        const off = Math.hypot(foot.at.x - goal.at.x, foot.at.z - goal.at.z)
        const turn = Math.abs(wrap(foot.heading - goal.heading))
        // The clip picks it up, or it is too far from its place, and the other one can hold the body meanwhile.
        if (stands(other) && (goal.low > 0.02 || off > stretch || turn > swivel)) {
          foot.placed = false
          foot.step = 1
        }
      } else foot.step = Math.max(0, foot.step - dt / seconds)
      if (!foot.placed && foot.step <= upright && goal.low < 0.012) {
        foot.at.copy(goal.at)
        foot.heading = goal.heading
        foot.placed = true
        foot.gap = goal.low
      }

      const hold = (foot.placed ? 1 : smooth(foot.step, upright, 1 - upright)) * grip
      foot.gap *= Math.exp(-dt * 12)
      const low = goal.low + (foot.gap - goal.low) * hold
      goal.at.x += (foot.at.x - goal.at.x) * hold
      goal.at.z += (foot.at.z - goal.at.z) * hold
      goal.at.y += low - goal.low + Math.max(0, high * Math.sin(Math.PI * foot.step) ** 2 - low) * grip
      goal.heading += wrap(foot.heading - goal.heading) * hold
    }
  }
}
