import type { AnimationClip } from 'three'
import type { Feeling, Move } from '../walk/commands'
import type { Act } from './body'
import { clamp, smooth } from './figure'
import type { MotionRig } from './joints'
import { Retarget, takeOf, type Take } from './retarget'

type Pair = readonly [number, number]

/** A stretch of a recorded clip that makes a gesture, cut where the hands come up and where they are down again. */
export interface Cut {
  /** A motion file, or the name of a clip in the avatar's own Rocketbox set. */
  file?: string
  own?: string
  /** From and to, seconds. The two sets were recorded apart, so a clip of theirs can need a second pair. */
  span: Pair
  masculine?: Pair
  speed?: number
  /** How many times over. The span is then one whole round, up to where the next begins. */
  loops?: number
  /** Seconds to ease into it and out of it again. */
  ease?: Pair
  /**
   * Whether the clip moves the legs and the head. The body goes on standing or sitting otherwise, and the gaze
   * keeps the head.
   */
  legs?: true
  head?: true
  /** Have the left arm do what the right one does. */
  both?: true
}

const ease: Pair = [0.4, 0.6]
/** Something in the hand goes back to where it came from, in its own time. */
const slowly: Pair = [0.5, 0.9]
const whole = { legs: true, head: true, ease: [0.6, 0.7] } as const

/**
 * Where each gesture comes from. More than one cut is more than one way to do it. Nodding and shaking the head
 * are left out because the clips leave the head to the gaze, and a spin because the director turns the avatar.
 */
export const GESTURES: Readonly<Record<Exclude<Move, 'nod' | 'shake' | 'spin'>, readonly Cut[]>> = {
  wave: [{ own: 'wave', span: [0.6, 3.1], masculine: [0.1, 2.6] }],
  bow: [{ file: 'bow.glb', span: [0.2, 1.8], speed: 0.75, legs: true, head: true }],
  dance: [
    { file: 'dance.glb', span: [0, 11], ...whole },
    { file: 'dance.glb', span: [11, 21.9], ...whole },
    { file: 'dance-action.glb', span: [0.034, 3.867], loops: 3, ...whole },
    { file: 'vrm/dance_move.vrma', span: [0.6, 7.6], ...whole },
    { file: 'vrm/spin_dance.vrma', span: [0.3, 11.4], ...whole }
  ],
  clap: [{ file: 'Clapping.glb', span: [0, 1.208], loops: 4 }],
  cheer: [{ file: 'Waving.glb', span: [0.1, 3.1] }],
  shrug: [{ file: 'Whatever-Gesture.glb', span: [0, 1.4], speed: 0.8, head: true }],
  think: [{ file: 'Thinking.glb', span: [0, 4.2], speed: 0.9, head: true }],
  salute: [{ file: 'Salute.glb', span: [0, 2.8] }],
  stretch: [{ file: 'Shoulder-Rubbing.glb', span: [0.3, 5.3], head: true }],
  pose: [{ file: 'vrm/pose.vrma', span: [0, 5.6], ...whole }],
  drink: [{ own: 'drink', span: [1.5, 8.9], masculine: [4.2, 10.3], head: true, ease: slowly }],
  phone: [{ own: 'phone_talk', span: [0.4, 9], masculine: [0.2, 9], head: true, ease: slowly }],
  text: [{ own: 'phone_text', span: [0.2, 9], masculine: [0.6, 9], head: true, ease: slowly }],
  read: [{ own: 'phone_text', span: [0.2, 9], masculine: [0.6, 9], head: true, both: true, ease: slowly }],
  knock: [{ own: 'knock_door', span: [0, 3], masculine: [2, 6] }],
  squat: [{ file: 'vrm/squat.vrma', span: [2.15, 9.1], ...whole }],
  jump: [{ file: 'vrm/surprise_greet.vrma', span: [0.9, 3.2], ...whole }],
  gasp: [{ file: 'Surprised.glb', span: [0.3, 3.8], ease: [0.25, 0.6] }],
  whisper: [{ file: 'Telling-A-Secret.glb', span: [1.3, 9.2] }],
  wish: [{ file: 'Praying.glb', span: [0.3, 3.2], speed: 0.75, head: true }],
  yawn: [{ own: 'yawn', span: [0.6, 5.9], masculine: [1.7, 6.8], head: true }],
  guns: [{ file: 'vrm/finger_gun.vrma', span: [0.2, 3] }],
  peace: [{ file: 'vrm/victory_sign.vrma', span: [0, 5] }],
  loosen: [{ file: 'Shaking-It-Off.glb', span: [0, 5.5], ...whole }],
  scan: [{ file: 'Looking.glb', span: [0.2, 4.7], head: true }],
  amaze: [{ file: 'Spin-In-Place.glb', span: [1.4, 3.9] }]
}
export type Gesture = keyof typeof GESTURES

/** What somebody does with themselves now and then while they wait. */
export const WAITING: readonly Cut[] = [
  { own: 'idle_look_around', span: [0, 4.5], head: true, ease: [0.7, 0.9] },
  { file: 'Looking-Behind.glb', span: [0.1, 3.6], head: true, ease: [0.6, 0.8] },
  { file: 'Shoulder-Rubbing.glb', span: [0.3, 5.3], head: true, ease: [0.6, 0.8] }
]

/** The body's part in a look that was asked for. The rest of them are in the face and the way the head is held. */
export const BEARING: Partial<Record<Feeling, readonly Cut[]>> = {
  surprised: GESTURES.gasp,
  sleepy: GESTURES.yawn
}

/** One of several, and not the last one again. */
export function another<T>(ways: readonly T[], last: T | undefined, random = Math.random): T {
  const others = ways.length > 1 ? ways.filter((way) => way !== last) : ways
  return others[Math.min(others.length - 1, Math.floor(random() * others.length))]
}

export const spanOf = ({ span, masculine }: Cut, feminine: boolean): Pair => (!feminine && masculine) || span

/** Make one cut over for a skeleton, from the clips of its file and the skeleton they were recorded on. */
export function takeCut(
  cut: Cut,
  animations: readonly AnimationClip[],
  source: MotionRig,
  target: MotionRig,
  feminine: boolean,
  fps?: number
): Take | undefined {
  const { file, own, loops, legs, head, both } = cut
  const clip = own ? animations.find(({ name }) => name === own) : animations[0]
  if (!clip) return undefined
  const [from, end] = spanOf(cut, feminine)
  const to = loops ? end : Math.min(end, clip.duration)
  const options = { from, to, fps, upper: !legs, head, both, round: !!loops }
  return takeOf(new Retarget(source, target).clip(takeOf(clip, source), own ?? file!, options), target)
}

interface Doing extends Act {
  cut: Cut
  /** Seconds since it began, and seconds it takes to go once it is on its way out. */
  age: number
  leaving?: number
  /** How far it is eased in, without the curve. */
  level: number
}

/**
 * The gestures a body is making: the last one asked for, and those it has not quite let go of. They lie over
 * whatever the avatar's own clip is doing, so a gesture starts from and ends in the pose the body is in then.
 */
export class Gestures {
  private doing: Doing[] = []

  /** Whether one is under way, and not already on its way out. */
  get busy() {
    return this.doing.some(({ leaving }) => leaving === undefined)
  }

  begin(take: Take, cut: Cut) {
    this.end((cut.ease ?? ease)[0])
    this.doing.push({ take, cut, time: 0, age: 0, level: 0, share: 0 })
  }

  /** Let go of whatever it is doing. */
  end(seconds = 0.35) {
    for (const one of this.doing) one.leaving = Math.min(one.leaving ?? seconds, seconds)
  }

  update(dt: number): readonly Act[] {
    for (const one of this.doing) {
      const { speed = 1, loops = 1, ease: [rise, fall] = ease } = one.cut
      const { duration } = one.take
      one.age += dt
      const at = one.age * speed
      one.time = at < duration * loops ? at % duration : duration
      if (at >= duration * loops - fall * speed) one.leaving ??= fall
      one.level = clamp(one.level + (one.leaving === undefined ? dt / rise : -dt / one.leaving), 0, 1)
      one.share = smooth(one.level)
    }
    this.doing = this.doing.filter(({ leaving, level }) => leaving === undefined || level > 0)
    return this.doing
  }
}
