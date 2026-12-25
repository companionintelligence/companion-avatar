import { Vector3 } from 'three'
import { clamp, sides, smooth, type Side } from './figure'

/** A place on the floor and the way one faces there, metres and radians, or how far it is from one to the next. */
export interface Place {
  x: number
  z: number
  yaw: number
}

/** One foot as a pose has it. */
export interface Footing {
  /** The spot of its sole that is on the floor, or nearest to it. */
  at: Vector3
  /** From the spot of a frame ago to this one: a foot rolls from its heel to its toes. */
  rolled: Vector3
  ankle: Vector3
  /** Radians from the avatar's front toward its left. */
  heading: number
  /** How far its sole is off the floor. */
  low: number
  /** On a walk, how much of its step the foot has left to do, from 1 to 0. It has none left while it stands. */
  swing?: number
}

interface Foot {
  /** Where it was last set down, carried along as the body moves over it. */
  at: Vector3
  heading: number
  /** Whether it is still there. Otherwise it is on its way to where the pose has it. */
  placed: boolean
  /** How much of its way there is left, from 1 to 0. */
  way: number
  /** How much of its time in the air is left, from 1 as it lifts off to 0 as it stands. A walk can make it longer. */
  step: number
  /** How far off the floor the pose had it when it was set down, soon gone. */
  gap: number
  /** Where the pose had it a frame ago, carried along too, and how it was turned there. */
  from: Vector3
  turned: number
}

/** A foot this far from where the pose wants it, metres and radians, takes a step to get there. */
const stretch = 0.08
const swivel = 0.45
/** Seconds a step takes at least, and how high it goes, metres. */
const seconds = 0.32
const high = 0.045
/** The share of a step at either end in which the foot goes only up or down. Else it would skate as it touches. */
const upright = 0.15
/** How far a leg turns out and in, radians. When the body turns further than that, the foot turns on its ball. */
const outward = 1.05
const inward = 0.7

const UP = new Vector3(0, 1, 0)
const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
const loose = (): Foot => ({
  at: new Vector3(),
  heading: 0,
  placed: false,
  way: 0,
  step: 0,
  gap: 0,
  from: new Vector3(),
  turned: 0
})

/**
 * How much a foot needs a step. It takes one at 1: when the clip picks it up, or when it is too far from its place.
 * On a walk it may be twice as far, because the clip's own next step will soon bring it along.
 */
const urge = (foot: Foot, { at, heading, low, swing }: Footing) => {
  const off = Math.hypot(foot.at.x - at.x, foot.at.z - at.z) / stretch
  const far = Math.max(off, Math.abs(wrap(foot.heading - heading)) / swivel)
  return swing === undefined ? Math.max(far, low / 0.02) : far / 2 + (swing > upright ? 1 : 0)
}

/**
 * Feet that stay where they are put. A pose only says where the feet are against the body, so when the body
 * moves, or one pose blends into another, they would skate. Here a foot on the floor holds still until the clip
 * lifts it, or until it is so far from its place that a person would take a step. One goes at a time.
 */
export class Stance {
  private readonly feet: Record<Side, Foot> = { left: loose(), right: loose() }
  /** How far the feet on the floor are ahead of where the pose has them, metres. */
  ahead = 0

  /** The foot to set off with, forward or back: the one in the air, or else the one that has farther to go. */
  first(going: number): Side {
    const { left, right } = this.feet
    if (left.placed !== right.placed) return left.placed ? 'right' : 'left'
    return (left.at.z - right.at.z) * going > 0 ? 'right' : 'left'
  }

  /**
   * Move each ankle, and turn each foot, from where the pose has it to where the foot really is. `went` is how far the
   * body has gone since the last frame, as it sees it. `grip` is how much the feet hold: 0 leaves them to the clip.
   */
  settle(dt: number, wanted: Record<Side, Footing>, went: Place, grip: number) {
    const { feet } = this
    for (const side of sides) this.carry(side, wanted[side], went)
    const urges = { left: urge(feet.left, wanted.left), right: urge(feet.right, wanted.right) }
    const both = feet.left.placed && feet.right.placed
    const [next] = sides
      .filter((side) => both && feet[side].step === 0 && urges[side] >= 1)
      .sort((a, b) => urges[b] - urges[a])
    if (next) Object.assign(feet[next], { placed: false, way: 1, step: 1 })
    // A foot on its way hurries if the other one cannot wait.
    const hurry = { left: Math.max(1, urges.right / 2), right: Math.max(1, urges.left / 2) }
    for (const side of sides) this.place(dt * hurry[side], feet[side], wanted[side], grip)
    const down = sides.filter((side) => feet[side].placed)
    this.ahead = down.reduce((sum, side) => sum + feet[side].at.z - wanted[side].at.z, 0) / 2
  }

  /** The body has gone on over a foot, and the pose may have rolled it. */
  private carry(side: Side, { at, rolled, heading, swing }: Footing, went: Place) {
    const foot = this.feet[side]
    for (const spot of [foot.at, foot.from]) {
      spot.applyAxisAngle(UP, -went.yaw)
      spot.x -= went.x
      spot.z -= went.z
    }
    const out = side === 'left' ? 1 : -1
    foot.heading = out * clamp(out * (foot.heading - went.yaw), -inward, outward)
    // On a walk a foot in the air goes with the clip as soon as it has gathered speed.
    if (!foot.placed && swing !== undefined) {
      const along = smooth(foot.way, 1, 0.75)
      foot.at.addScaledVector(at.clone().sub(rolled).sub(foot.from), along)
      foot.heading += wrap(heading - foot.turned) * along
    }
    foot.at.add(rolled.clone().applyAxisAngle(UP, foot.heading - heading))
    foot.from.copy(at)
    foot.turned = heading
  }

  private place(dt: number, foot: Foot, goal: Footing, grip: number) {
    if (grip < 0.001) {
      Object.assign(foot, { placed: false, way: 0, step: 0 })
      return
    }
    const { at, ankle, swing = 0 } = goal
    const share = dt / seconds
    foot.way = Math.max(0, foot.way - share)
    foot.step = clamp(foot.placed ? 0 : swing, foot.step - share, foot.step + share)
    if (!foot.placed && foot.step <= upright && goal.low < 0.012) {
      foot.at.copy(at)
      foot.heading = goal.heading
      foot.placed = true
      foot.gap = goal.low
    }
    foot.gap *= Math.exp(-dt * 12)

    const hold = (foot.placed ? 1 : smooth(foot.way, upright, 1 - upright)) * grip
    const turn = wrap(foot.heading - goal.heading)
    const real = ankle.clone().sub(at).applyAxisAngle(UP, turn).add(foot.at)
    ankle.x += (real.x - ankle.x) * hold
    ankle.z += (real.z - ankle.z) * hold
    const low = goal.low + (foot.gap - goal.low) * hold
    const lifted = high * smooth(foot.way, 1, 0.5) * smooth(foot.step, 0, 0.5)
    ankle.y += low - goal.low + Math.max(0, lifted - low) * grip
    goal.heading += turn * hold
  }
}
