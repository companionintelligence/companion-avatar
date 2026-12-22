import { clamp, smooth } from './figure'

/** What somebody is standing there for. */
export type Occasion = 'idle' | 'listening' | 'thinking' | 'speaking'

export interface Poised {
  /** Which foot has the weight, from -1 the right to 1 the left. */
  weight: number
  /** How far the body leans in, radians. */
  lean: number
  /** Where the eyes wander from what they are on: to the avatar's left, and up, radians. */
  yaw: number
  pitch: number
  /** How far a small nod has the head down, radians. */
  nod: number
  /** How a speaker holds the head from one moment to the next: turned to the left, and tipped to the right, radians. */
  turn: number
  tilt: number
  /** True on the one frame a small move of the hands or shoulders is due. */
  fidget: boolean
}

type Range = readonly [least: number, most: number]

/** Seconds between two of the same kind, for somebody of middling restlessness. */
const every: Record<'shift' | 'glance' | 'fidget' | 'nod' | 'hold', Partial<Record<Occasion, Range>>> = {
  shift: { idle: [5, 17], listening: [14, 30], thinking: [12, 24], speaking: [9, 20] },
  glance: { idle: [6, 20] },
  fidget: { idle: [22, 60] },
  nod: { listening: [3.5, 9], speaking: [1.2, 4] },
  hold: { speaking: [0.8, 2.6] }
}
const nodding = 0.62
/** How long the eyes stay on the visitor after the last word before they start to wander, seconds. */
const settled = 4

/**
 * Standing about, as people do it: the weight goes from one foot to the other, the eyes wander off and come
 * back, and now and then a hand has something to do. No two waits are alike, so nothing is seen to repeat.
 * With company all of that dies down. A listener leans in and nods, and a speaker's head goes with the words.
 */
export class Poise {
  private readonly random: () => number
  private readonly due: Partial<Record<keyof typeof every, number>> = {}
  private occasion: Occasion = 'idle'
  private quiet = 0
  private side = 1
  private readonly weight = { now: 0, speed: 0, goal: 0 }
  private readonly lean = { now: 0, speed: 0, goal: 0 }
  private readonly yaw = { now: 0, speed: 0, goal: 0 }
  private readonly pitch = { now: 0, speed: 0, goal: 0 }
  private readonly turn = { now: 0, speed: 0, goal: 0 }
  private readonly tilt = { now: 0, speed: 0, goal: 0 }
  private back = 0
  private dip = 1
  private depth = 0

  constructor(random: () => number = Math.random) {
    this.random = random
  }

  /** `restless` is how much the standing changes, 0 to 1. While `busy` with something else, nothing new begins. */
  update(dt: number, occasion: Occasion, restless: number, busy: boolean): Poised {
    if (occasion !== this.occasion) {
      this.occasion = occasion
      this.due.nod = this.due.fidget = undefined
      this.look(0, 0)
      this.turn.goal = this.tilt.goal = 0
    }
    this.quiet = occasion === 'idle' && !busy ? this.quiet + dt : 0

    // Over to the other foot, seldom as far as last time.
    if (this.time('shift', dt, restless, !busy)) {
      this.side = -this.side
      this.weight.goal = this.side * this.within([0.35, 1]) * (0.45 + 0.55 * restless)
    }
    if (busy) this.weight.goal *= Math.exp(-dt * 2)

    if (this.time('glance', dt, restless, this.quiet > settled)) {
      const far = this.within([0.3, 0.75])
      this.look(this.random() < 0.5 ? -far : far, this.within([-0.16, 0.12]))
      this.back = this.within([1.1, 3.2])
    }
    this.back -= dt
    if (this.back <= 0 || this.quiet === 0) this.look(0, 0)

    if (this.time('nod', dt, 0.5, !busy)) {
      this.dip = 0
      this.depth = occasion === 'speaking' ? this.within([0.03, 0.08]) : 0.09
    }
    this.dip = Math.min(1, this.dip + dt / nodding)
    if (this.time('hold', dt, 0.5, !busy)) {
      this.turn.goal = this.within([-0.09, 0.09])
      this.tilt.goal = this.within([-0.06, 0.06])
    }
    if (busy) this.turn.goal = this.tilt.goal = 0

    this.lean.goal = occasion === 'listening' ? 0.05 : occasion === 'speaking' ? 0.015 : 0
    return {
      weight: ease(this.weight, dt, 1.5),
      lean: ease(this.lean, dt, 1.2),
      yaw: ease(this.yaw, dt, 0.8),
      pitch: ease(this.pitch, dt, 0.8),
      nod: this.depth * Math.sin(Math.PI * smooth(this.dip)),
      turn: ease(this.turn, dt, 0.7),
      tilt: ease(this.tilt, dt, 0.7),
      fidget: this.time('fidget', dt, restless, this.quiet > settled)
    }
  }

  private look(yaw: number, pitch: number) {
    this.yaw.goal = yaw
    this.pitch.goal = pitch
  }

  private within([least, most]: Range) {
    return least + (most - least) * this.random()
  }

  /**
   * Whether one of a kind is due now. The wait for the next one begins with it. What falls due while the body is not
   * free comes a moment after.
   */
  private time(kind: keyof typeof every, dt: number, restless: number, free: boolean): boolean {
    const range = every[kind][this.occasion]
    if (!range) return false
    const wait = () => this.within(range) * (1.6 - 1.2 * clamp(restless, 0, 1))
    const left = (this.due[kind] ??= wait()) - dt
    const now = free && left <= 0
    this.due[kind] = now ? wait() : free ? left : Math.max(0.3, left)
    return now
  }
}

interface Spring {
  now: number
  speed: number
  goal: number
}

/** Move toward a goal and settle there in about so many seconds, starting and stopping gently. */
function ease(spring: Spring, dt: number, seconds: number): number {
  const rate = 5 / seconds
  const off = spring.now - spring.goal
  const pull = (spring.speed + rate * off) * dt
  const fade = Math.exp(-rate * dt)
  spring.speed = (spring.speed - rate * pull) * fade
  spring.now = spring.goal + (off + pull) * fade
  return spring.now
}
