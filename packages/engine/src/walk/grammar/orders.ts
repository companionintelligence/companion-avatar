/** What a visitor can ask the avatar's body to do, and what a scene tells the grammar about itself. */

/** Gestures that can be asked for by name. Every one works on every human avatar. */
export const MOVES = [
  'wave',
  'bow',
  'nod',
  'shake',
  'dance',
  'clap',
  'cheer',
  'shrug',
  'think',
  'salute',
  'stretch',
  'spin',
  'pose',
  'drink',
  'phone',
  'text',
  'read',
  'knock',
  'squat',
  'jump',
  'gasp',
  'whisper',
  'wish',
  'yawn',
  'guns',
  'peace',
  'loosen',
  'scan',
  'amaze'
] as const
export type Move = (typeof MOVES)[number]

/** Looks for the face that can be asked for by name. */
export const FEELINGS = [
  'happy',
  'sad',
  'angry',
  'surprised',
  'scared',
  'disgusted',
  'loving',
  'sleepy',
  'calm'
] as const
export type Feeling = (typeof FEELINGS)[number]

type Order =
  /** Stop walking, talking and gesturing at once. */
  | { do: 'stop' }
  /** Stop walking and stay on this spot. */
  | { do: 'stay' }
  /** Stop talking, and carry on with the rest. */
  | { do: 'quiet' }
  | { do: 'follow' }
  | { do: 'come' }
  /** `metres` when the visitor said how far, here and below. */
  | { do: 'closer'; metres?: number }
  | { do: 'back'; metres?: number }
  /** The way the avatar is facing. */
  | { do: 'ahead'; metres?: number }
  /** A side of the visitor, as the visitor sees it. With a distance, that far across from here. */
  | { do: 'side'; side: 'left' | 'right'; metres?: number }
  /** The avatar's own left or right, or all the way round. By `degrees` when the visitor said how far. */
  | { do: 'turn'; side: 'left' | 'right' | 'around'; degrees?: number }
  | { do: 'face' }
  /** In front of the visitor, face to face. */
  | { do: 'front' }
  /** Behind the visitor, for a picture of the two of them. */
  | { do: 'behind' }
  /** Out of the visitor's way. */
  | { do: 'aside' }
  /** Once round a thing, or in a small circle when none is named. */
  | { do: 'round'; what?: string }
  /** Once round the visitor. */
  | { do: 'orbit' }
  /** To and fro across the visitor's view. */
  | { do: 'stroll' }
  /** To a thing, or only so far toward it. `behind` it as the visitor sees it, or halfway between it and `and`. */
  | { do: 'go'; to: string; metres?: number; behind?: true; and?: string }
  | { do: 'look'; at: string }
  /**
   * Look some way for a moment: the avatar's own left and right, the spot the visitor points at, or the
   * visitor. With `arm`, point there too.
   */
  | { do: 'glance'; way: 'up' | 'down' | 'left' | 'right' | 'there' | 'me'; arm?: true }
  /** `ask` when the visitor wants to know where it is, which the reply engine answers too. */
  | { do: 'point'; at: string; ask?: true }
  /** Walk to a thing, point it out and say what it is. `ask` when the visitor also put a question. */
  | { do: 'show'; what: string; ask?: true }
  /** Walk to a thing and start it or stop it. Without `on`, whichever it is not doing now. */
  | { do: 'use'; what: string; on?: boolean }
  /** Walk to a thing and put a hand on it. */
  | { do: 'touch'; what: string }
  /** Pick up a portable prop, optionally placing it at a fixture. Point out fixed equipment. */
  | { do: 'fetch'; what: string; to?: string }
  /** Show everything here, one thing after another. With `stops`, so many that have not been shown yet. */
  | { do: 'tour'; stops?: number }
  /** Carry on with the walk that a stop or a question cut short. */
  | { do: 'resume' }
  /** The spot the visitor is pointing at. */
  | { do: 'there' }
  | { do: 'explore' }
  /** On a seat, or by a thing. `across`: on the one of that kind that is most nearly across from the visitor. */
  | { do: 'sit'; on?: string; by?: string; across?: true }
  | { do: 'stand' }
  | { do: 'perform'; move: Move }
  /** A gesture of the avatar's own choosing. */
  | { do: 'surprise' }
  /** Hold a hand out to be met by the visitor's, or put one up. */
  | { do: 'hand'; way: 'five' | 'shake' }
  | { do: 'raise'; hand: 'left' | 'right' | 'both' }
  | { do: 'feel'; feeling: Feeling }
  | { do: 'pace'; pace: 'slower' | 'faster' | 'normal' }
  | { do: 'size'; size: 'bigger' | 'smaller' | 'life' }
  /** Back to where the scene began. */
  | { do: 'home' }
  | { do: 'again' }
  /** Let so many seconds go by before the next order. */
  | { do: 'wait'; seconds: number }
  | { do: 'help' }

/** `how` when this walk, and no later one, is to be quick or slow. */
export type Action = Order & { how?: 'quickly' | 'slowly' }

/** Something in the scene that can be named. */
export interface Named {
  id: string
  /** Every way to say it, without "the". */
  words: readonly string[]
  seat?: boolean
  /** For something that can be started and stopped: the ways to ask for each. */
  use?: { on: readonly string[]; off: readonly string[] }
  /** Whether it is on now, for "turn everything off". */
  on?: boolean
}

export interface Vocabulary {
  /** The avatar's name, which may open or close any order. */
  name?: string
  things?: readonly Named[]
  /** Clear, named landing spots for small props. */
  slots?: readonly Named[]
  carrying?: string
  /** What "it" means in "turn it on" and "sit on it": the last thing that was spoken of. */
  it?: string
  /** What "it" means in "turn it off": the last thing spoken of that can be, whatever it has sat down on since. */
  switched?: string
  /** What "that" means: the thing the visitor is pointing at. */
  that?: string
  /** The last order that named a thing or a side, a moment ago: "no, the lamp", "the other way". */
  recent?: Action
  /** The last one about a thing, when it has sat down or turned since: "and the lamp?" */
  recentThing?: Action
  /** Whether the visitor has asked about something else since "it" was named. */
  moved?: boolean
  /** Whether there is a walk to carry on with. */
  paused?: boolean
  /** Whether a tour is under way, which "go on" is about as well. */
  touring?: boolean
  /** Whether the avatar comes along with the visitor, who may say how: "don't touch anything". */
  following?: boolean
  /** Whether there is a last gesture for "do that again" to repeat. */
  repeat?: boolean
}

export interface Heard {
  actions: Action[]
  /** What is left for the reply engine: the whole text when nothing in it was an order. */
  question: string
}

/** The other way. */
export const flip = { left: 'right', right: 'left', up: 'down', down: 'up' } as const

/** What "no, the other way" means after an order. */
export function opposite(action: Action): Action | undefined {
  switch (action.do) {
    case 'side':
      return { ...action, side: flip[action.side] }
    case 'turn': {
      if (action.side === 'around') return undefined
      // It has turned by now, so the other side is twice as far: right behind it after a quarter turn.
      const degrees = (2 * (action.degrees ?? 90)) % 360
      return degrees === 180
        ? { do: 'turn', side: 'around' }
        : { do: 'turn', side: flip[action.side], degrees }
    }
    case 'glance':
      return action.way in flip ? { ...action, way: flip[action.way as keyof typeof flip] } : undefined
    case 'raise':
      return action.hand === 'both' ? undefined : { ...action, hand: flip[action.hand] }
    case 'back':
      return { ...action, do: 'closer' }
    case 'closer':
    case 'ahead':
      return { ...action, do: 'back' }
    default:
      return undefined
  }
}

/** Orders that end a walk, a gesture or a reply rather than begin one. */
export const isStop = (action: Action) =>
  action.do === 'stop' || action.do === 'stay' || action.do === 'quiet'
