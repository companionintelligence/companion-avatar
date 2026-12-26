import {
  isStop,
  opposite,
  type Action,
  type Feeling,
  type Move,
  type Named,
  type Vocabulary
} from './commands'
import { inSentence } from './grammar/names'
import {
  Walker,
  apart,
  around,
  clear,
  lengthOf,
  delta,
  distance,
  free,
  heading,
  nearestFree,
  personalSpace,
  radius,
  route,
  segmentDistance,
  step,
  waysFrom,
  type Area,
  type Point
} from './navigation'
import { closest, shorter, walkRelative, type Relative } from './relative'

export type Vec3 = readonly [number, number, number]

/** Where and which way: yaw 0 faces +Z, toward the visitor. */
export interface Pose extends Point {
  yaw: number
}

/** What a hand can do with a thing: start it, and stop it again. */
export interface Use {
  /** On the button that starts it, and the plainest way to ask: "Play a record". One to three words. */
  on: string
  /** On the button that stops it: "Stop the music". */
  off: string
  /** More ways to ask for each, in lower case. "Turn it on" and "start the turntable" always work. */
  onWords?: readonly string[]
  offWords?: readonly string[]
  /** What the avatar says when it has started it. */
  line: string
  /** Where the hand goes, when that is not the middle of the thing, metres. */
  hand?: Vec3
}

/** Something in a scene that can be walked to, pointed at and talked about. */
export interface Thing {
  id: string
  label: string
  /** Every way to say it, without "the". */
  words: readonly string[]
  /** The point to look and point at, metres. */
  at: Vec3
  /** Where to stand beside it. Worked out from the floor when left out. */
  stand?: Point
  /** Size of the box that can be tapped, centred on `at`. */
  size?: Vec3
  /** What the avatar says about it when no reply engine answers. */
  line?: string
  /** Its home is a fixture with a slot. Only these loose objects can travel. */
  portable?: { home: string }
  /** One support surface, its resting point and a clear approach, in metres. */
  slot?: { label: string; words: readonly string[]; at: Vec3; stand: Point }
  use?: Use
}

/** Somewhere to sit. */
export interface Seat extends Point {
  id: string
  label: string
  words: readonly string[]
  /** Which way a seated person faces. */
  yaw: number
  /** Top of the seat above the floor, metres. */
  height: number
  /** Free floor at the end of it, to come from when a low table stands before it. */
  from?: Point
}

/** A scene as the avatar's feet know it: open floor, what stands on it, and what has a name. */
export interface Stage {
  floor: Area
  start: Pose
  things: readonly Thing[]
  seats: readonly Seat[]
}

export const emptyStage: Stage = {
  floor: { bounds: [], objects: [], circles: [] },
  start: { x: 0, z: 0, yaw: 0 },
  things: [],
  seats: []
}

/** What the director is told each frame. */
export interface Frame {
  /** The visitor's place on the floor: a headset, or the camera's own spot on a flat screen. */
  viewer: Point
  /** The way the visitor looks, radians from +Z. */
  look: number
  /** How far to a side of that they see, radians. As much as most headsets show when left out. */
  view?: number
  /** Whether they look at a phone in their hand, and not through a headset. */
  phone?: boolean
  /** Floor seen this moment, in a real room. The stage's own floor otherwise. */
  area?: Area
  /** The last floor point the visitor pointed at. */
  aim?: Point
  /** Whether the avatar is speaking. */
  talking?: boolean
  /** Whether a gesture is still being made. Left out where nothing makes them. */
  gesturing?: boolean
  /** Whether the visitor's hands are followed, and whether one is on the hand held out to it. */
  hands?: boolean
  met?: boolean
}

/** Hands held up or held out. `beat` counts seconds since the visitor's own met it. */
export interface Palm {
  way: 'five' | 'shake' | 'up'
  hand: 'left' | 'right' | 'both'
  beat?: number
}

export type Posture = 'stand' | 'sitting' | 'seated' | 'rising'

/** What went wrong, so a caller can put it in its own words. */
export type Trouble =
  | 'route'
  | 'blocked'
  | 'floor'
  | 'aim'
  | 'seat'
  | 'space'
  | 'near'
  | 'already'
  /** As big, or as small, as it can be. */
  | 'largest'
  | 'smallest'
  | 'handsFull'
  | 'occupied'
  /** A fixed object. */
  | 'carry'
  | 'unknown'

export type StageEvent =
  | { type: 'perform'; move: Move }
  /** A look on the face. */
  | { type: 'feel'; feeling: Feeling }
  /** Something about a thing in the scene: on the way there to show it, or as it starts. */
  | { type: 'say'; line: string }
  /** Stop speaking. */
  | { type: 'hush' }
  /** Drop any gesture. */
  | { type: 'still' }
  | { type: 'size'; size: 'bigger' | 'smaller' | 'life' }
  | { type: 'home' }
  | { type: 'help' }
  /** Everything here has been shown. */
  | { type: 'toured' }
  /** The visitor's hand has met the one held out to it. */
  | { type: 'met'; way: 'five' | 'shake' }
  | { type: 'refused'; action: Action; trouble: Trouble }
  | { type: 'done'; action: Action }

/**
 * Gestures that need the whole body, so a walk ends and a seat is left first: how far off the visitor should be, how far
 * the hands go out, and what to call each.
 */
const whole: Partial<Record<Move, { room: number; reach: number; doing: string }>> = {
  dance: { room: 2.1, reach: 0.85, doing: 'Dancing' },
  bow: { room: 1.5, reach: 0.3, doing: 'Taking a bow' },
  spin: { room: 1.3, reach: 0.45, doing: 'Spinning' },
  pose: { room: 1.5, reach: 0.65, doing: 'Posing' },
  stretch: { room: 1.5, reach: 0.55, doing: 'Stretching' },
  squat: { room: 1.3, reach: 0.85, doing: 'Squatting' },
  jump: { room: 1.3, reach: 0.85, doing: 'Jumping' },
  loosen: { room: 1.3, reach: 0.65, doing: 'Loosening up' }
}
export const wholeBody = Object.keys(whole) as readonly Move[]

/** The least there is between two people who sit side by side, metres. */
export const abreast = 0.6
/** The Rocketbox chair clips: how far behind the feet the hips land, and the seat they were made for. */
export const seatDepth = 0.45
export const clipSeatHeight = 0.48
const sitSeconds = 2.6
const riseSeconds = 2.2
/** Orders that a stop can cut short and "keep going" can take up again. */
const resumable = [
  'come',
  'closer',
  'back',
  'ahead',
  'side',
  'aside',
  'front',
  'behind',
  'go',
  'show',
  'touch',
  'there',
  'home',
  'round',
  'orbit',
  'stroll',
  'sit'
]
/** Small errands. A walk together goes on after one, and a tour can be taken up again. */
const errands = ['look', 'point', 'glance', 'face', 'show', 'use', 'touch', 'fetch', 'raise', 'hand', 'wait']
/** What to do when anything will do. */
const tricks: readonly Move[] = [
  'dance',
  'spin',
  'bow',
  'cheer',
  'jump',
  'pose',
  'guns',
  'peace',
  'amaze',
  'wish',
  'salute',
  'clap'
]
/** Orders with a line of their own to say. */
const speaks = (action: Action) =>
  action.do === 'tour' ||
  action.do === 'fetch' ||
  (action.do === 'show' && !action.ask) ||
  (action.do === 'use' && action.on !== false)
/** How long a visitor who has just spoken may wait for their answer to begin, seconds. */
const patience = 8
/** How long "it" stays the thing that was spoken of last, and how long a walk can be taken up again, seconds. */
const memory = 90
const recall = 300
/** How long "no, the other one" is about the last order, and how long "that" is what was pointed at, seconds. */
const correction = 25
const pointed = 8
/** Standing turns smaller than this are left to the head, radians. */
const ease = 0.3
/** How long an arm takes to get to what it reaches for, seconds. */
const reach = 0.8
/** A flat screen's camera has no body to walk into, but from any nearer it sees nothing but a chest, metres. */
const closeUp = 1.1
/** How long a hand waits to be met by a person, and how soon one that only a camera can see gives up, seconds. */
const offer = 7
const alone = 1.4
/** How long hands stay together, seconds. */
const together = { five: 0.45, shake: 1.7 } as const
/** How long a turn to a camera may take before the avatar settles where it is, seconds. */
const attention = 2.5
const paces = { slower: 0.72, normal: 1.05, faster: 1.4 } as const
/** How many places a look around takes in when something else is to be done after it. */
const few = 3

const notes: Partial<Record<Trouble, string>> = {
  near: 'As close as I can',
  seat: 'Nowhere to sit',
  aim: 'Point at the floor',
  already: 'Done already',
  carry: 'Fixed in place',
  handsFull: 'Put the held item down first',
  occupied: 'That spot is taken'
}

/** What is left to say of an order that is over. Of a look or a raised hand that is nothing. */
const afterwards = (action: Action, note: string) => {
  if (action.do === 'turn' || errands.includes(action.do)) return 'Ready'
  if (note === 'Standing up') return 'Standing'
  return note === 'Walking' || note === 'Stepping back' ? 'Arrived' : note
}
/** "At the jars", "Showing the Xerox Alto". */
const about = (doing: string, { label }: Thing | Seat) => `${doing} the ${inSentence(label)}`

const troubles: Record<string, Trouble> = {
  'No clear route': 'route',
  'That spot is blocked': 'blocked',
  'Check the walk area': 'floor',
  'Check floor and place again': 'floor',
  'No room to step back': 'space',
  'As close as I can': 'near'
}

/** A share of a movement that sets off gently and settles gently. */
const smooth = (share: number) => {
  const t = Math.min(1, Math.max(0, share))
  return t * t * (3 - 2 * t)
}

/** Whether an order is about a thing here. */
const names = (action: Action) => 'to' in action || 'at' in action || 'what' in action

/** An order being carried out. It yields once a frame, and ends with what went wrong, if anything did. */
type Task = Generator<void, Trouble | void, void>

const flat = (at: Vec3): Point => ({ x: at[0], z: at[2] })

/** The first of these by some measure of how far it is. */
const nearest = <T>(list: readonly T[], far: (item: T) => number): T | undefined =>
  [...list].sort((a, b) => far(a) - far(b))[0]

/**
 * Carries out orders one after another: walk there, turn, sit, point it out, say something about it.
 *
 * Pure logic with no clock and no renderer. `tick` moves it on; the scene reads where the body is and
 * what it is doing, and hears about gestures and speech through `onEvent`. A new order always replaces
 * the walk in progress, and a stop always wins.
 */
export class Director {
  walker: Walker
  stage: Stage
  posture: Posture = 'stand'
  /** How far through sitting down or standing up, 0 to 1. */
  progress = 0
  /** What the eyes are on when it is not the visitor. */
  gaze?: Vec3
  /** What the arm points at. */
  point?: Vec3
  /** What a hand is on, while it starts or stops something. */
  private contact?: Vec3
  carrying?: string
  /** Per visit, never written into a shared scene definition. */
  placements: ReadonlyMap<string, string> = new Map()

  get touch(): Vec3 | undefined {
    return this.contact ?? (this.carrying ? this.grip() : undefined)
  }

  private grip(): Vec3 {
    const hand = step(step(this.position, this.yaw, 0.39), this.yaw - Math.PI / 2, 0.24)
    return [hand.x, 1.02, hand.z]
  }

  /** Where a loose thing is now, including while walking. */
  item(id: string): Thing | undefined {
    const thing = this.stage.things.find((entry) => entry.id === id)
    if (!thing?.portable) return thing
    if (id === this.carrying) return { ...thing, at: this.touch!, stand: this.position }
    const fixture = this.placements.get(id) ?? thing.portable.home
    const slot = this.stage.things.find((entry) => entry.id === fixture)?.slot
    return slot ? { ...thing, at: slot.at, stand: slot.stand } : thing
  }
  /** The hands that are held up, or held out for the visitor's own. */
  palm?: Palm
  /** What the visitor is being shown, until nothing more is said about it. It belongs in the picture. */
  showing?: Vec3
  /** The seat in use, from going down on it to being up again. */
  seat?: Seat
  /** How far that seat sits above or below the clip's own chair, metres. */
  lift = 0
  /** The things that are on: a record playing, a stove lit. A new list whenever one changes. */
  using: readonly string[] = []
  /** The last thing that was shown or spoken of, which "it" means for a while. */
  it?: string
  /** The last of them that can be started and stopped, for "turn it off" from the chair it has sat down on since. */
  private switched?: string
  /** The walk that a stop or a question cut short, for "keep going". */
  paused?: Action
  /** How fast this avatar walks until the visitor asks for another pace, m/s. Its personality sets it. */
  usualPace: number = paces.normal
  /** The last gesture, for "do that again". */
  last?: Move
  /** The order being carried out. */
  current?: Action
  /** Where a tapped or ordered walk is heading. */
  goal?: Point
  onEvent: (event: StageEvent) => void
  random: () => number
  private queue: Action[] = []
  private task?: Task
  /** A gesture that uses the legs is playing, so the next step has to end it. */
  private dancing = false
  /** The task moves the body itself, across floor the walker would refuse: into a seat and out of it. */
  private hands = false
  private frame: Required<Pick<Frame, 'viewer' | 'look' | 'area'>> & Frame
  private dt = 0
  private note = 'Ready'
  private visited: string[] = []
  /** What has been shown, for "what else is there?". */
  private shown: string[] = []
  /** What to go back to once the list is done: a walk together outlasts an errand. */
  private then?: Action
  /** Seconds a tour still gives an answer to begin. */
  private patience = 0
  private forget = 0
  private moved = false
  /** The last order that named a thing or a side, the last about a thing, and how long they can be put right. */
  private recent?: Action
  private recentThing?: Action
  private correct = 0
  /** How long ago the visitor pointed somewhere new. */
  private sinceAim = Infinity
  /** Where "over there" is: what was pointed at when it was said, wherever the hand has gone since. */
  private spot?: Point
  private spotted = true
  /** The pace to go back to after a walk that was to be quick or slow. */
  private lent?: number
  private lapse = 0
  /** Seconds left of turning to a visitor who is only a camera. */
  private attending = 0

  constructor(
    stage: Stage = emptyStage,
    options: { solid?: boolean; onEvent?: (event: StageEvent) => void; random?: () => number } = {}
  ) {
    this.stage = stage
    this.onEvent = options.onEvent ?? (() => {})
    this.random = options.random ?? Math.random
    this.walker = this.fresh(stage.start)
    this.walker.solid = options.solid ?? false
    this.frame = {
      viewer: step(stage.start, stage.start.yaw, 1.8),
      look: stage.start.yaw + Math.PI,
      area: stage.floor
    }
  }

  private fresh(pose: Pose) {
    const walker = new Walker(pose, pose.yaw)
    walker.pace = this.walker?.pace ?? this.usualPace
    walker.solid = this.walker?.solid ?? false
    walker.yields = true
    walker.ease = ease
    return walker
  }

  /**
   * Turn to the visitor, who has just spoken. In a room the avatar keeps facing a person anyway. On a flat
   * screen the visitor is only a camera, and an avatar that spun round to it could never be seen from the side.
   */
  attend(after = 0) {
    this.attending = attention + after
  }

  /** The visitor has asked something that somebody else will answer. A tour waits for that. */
  listen() {
    this.attend()
    this.patience = patience
    this.moved = true
  }

  /** Whether the visitor is a person in the room, who needs space, or only a camera. */
  set solid(value: boolean) {
    this.walker.solid = value
  }
  get solid() {
    return this.walker.solid
  }

  get position() {
    return this.walker.position
  }
  get yaw() {
    return this.walker.yaw
  }
  /** Whether there is anything to stop: an order, a walk, or getting into a seat or out of one. */
  get busy() {
    return (
      !!this.task || this.walker.mode !== 'Stay' || this.posture === 'sitting' || this.posture === 'rising'
    )
  }
  /** Whether the body is on its way somewhere. */
  get moving() {
    return this.walker.speed > 0.05 || this.walker.path.length > 0 || (this.hands && this.posture === 'stand')
  }
  /** How far into a seat the body is: 0 on its feet, 1 seated. People go down, and up, in the first half of it. */
  get seating() {
    const moved = smooth((this.progress - 0.15) / 0.4)
    if (this.posture === 'sitting') return moved
    if (this.posture === 'rising') return 1 - moved
    return this.posture === 'seated' ? 1 : 0
  }
  /** In a few words, for a status line. */
  get status() {
    if (this.posture === 'seated') return 'Seated'
    if (this.posture === 'sitting') return 'Sitting down'
    if (this.posture === 'rising') return 'Standing up'
    return this.walker.mode === 'Stay' && !this.walker.path.length ? this.note : this.walker.status
  }

  /** A new scene: stand at its start and forget the last one's orders. */
  enter(stage: Stage) {
    this.stage = stage
    this.clear()
    this.place(stage.start)
    this.visited = []
    this.shown = []
    this.using = []
    this.carrying = undefined
    this.placements = new Map()
    this.it = this.switched = undefined
    this.paused = undefined
    this.recent = this.recentThing = undefined
    this.patience = 0
    this.note = 'Ready'
  }

  /** Put the avatar down here at once: a new scene, or a spot chosen in a real room. */
  place(pose: Pose) {
    this.clear()
    this.walker = this.fresh(pose)
    this.posture = 'stand'
    this.progress = 0
    this.lift = 0
    this.seat = undefined
  }

  private clear() {
    this.queue = []
    this.then = undefined
    this.task = undefined
    this.current = undefined
    this.goal = undefined
    this.hands = false
    this.showing = undefined
    this.hurry()
    this.relax()
    this.walker.ease = ease
    if (this.walker.mode !== 'Stay') this.walker.stop('Staying here')
  }

  /** Eyes, arms and hands off whatever they were on, and the body free to turn to the visitor. */
  private relax() {
    this.gaze = undefined
    this.point = undefined
    this.contact = undefined
    this.palm = undefined
    this.walker.facing = undefined
  }

  /** Walk quickly or slowly for one order, and at the usual pace again from the next. */
  private hurry(how?: Action['how']) {
    if (this.lent !== undefined) this.walker.pace = this.lent
    this.lent = how && this.walker.pace
    if (how) this.walker.pace = this.gaits[how === 'quickly' ? 2 : 0]
  }

  private still() {
    this.dancing = false
    this.onEvent({ type: 'still' })
  }

  /** The names an order can use here. */
  vocabulary(name?: string): Vocabulary {
    // What a button calls a thing is always one of its names.
    const called = ({ id, label, words }: { id: string; label: string; words: readonly string[] }) => ({
      id,
      words: [...new Set([label.toLowerCase(), ...words])]
    })
    const things: Named[] = [
      ...this.stage.things.map((thing) => {
        const { use } = thing
        if (!use) return called(thing)
        const [on, off] = [
          [use.on, ...(use.onWords ?? [])],
          [use.off, ...(use.offWords ?? [])]
        ]
        return { ...called(thing), use: { on, off }, on: this.using.includes(thing.id) }
      }),
      ...this.stage.seats.map((seat) => ({ ...called(seat), seat: true }))
    ]
    return {
      name,
      things,
      slots: this.stage.things.flatMap(({ id, slot }) =>
        slot ? [{ id, words: [slot.label.toLowerCase(), ...slot.words] }] : []
      ),
      carrying: this.carrying,
      it: this.it,
      switched: this.it && this.switched,
      that: this.pointedAt?.id,
      recent: this.recent,
      recentThing: this.recentThing,
      moved: this.moved,
      repeat: !!this.last,
      paused: !!this.paused,
      touring: this.current?.do === 'tour',
      following: this.walker.mode === 'Follow'
    }
  }

  /** The thing the visitor has just pointed at: the one nearest to that part of the floor. */
  private get pointedAt() {
    const { aim } = this.frame
    if (!aim || this.sinceAim > pointed) return undefined
    const far = (thing: Thing) => distance(flat(thing.at), aim)
    const thing = nearest(
      this.stage.things.map((t) => (t.portable ? this.item(t.id)! : t)),
      far
    )
    return thing && far(thing) < 1.2 ? thing : undefined
  }

  /** What is going on now that could be taken up again later. */
  private get underway(): Action | undefined {
    const { current } = this
    // An errand on the way is a part of the walk together.
    if (this.walker.mode === 'Follow' || this.then) return { do: 'follow' }
    if (this.walker.mode === 'Explore' || current?.do === 'explore') return { do: 'explore' }
    if (current?.do === 'tour') {
      const left = this.unseen().length
      return left ? { do: 'tour', stops: Math.min(current.stops ?? left, left) } : undefined
    }
    // Once a thing is on, or off, nothing is left of the order.
    if (current?.do === 'use') return current.on === !this.using.includes(current.what) ? current : undefined
    return current && resumable.includes(current.do) ? current : undefined
  }

  /** Carry out orders one after another, replacing whatever was under way. */
  order(actions: Action | readonly Action[]) {
    const list = (Array.isArray(actions) ? (actions as readonly Action[]) : [actions as Action]).map(
      (action): Action => (action.do === 'surprise' ? { do: 'perform', move: this.trick() } : action)
    )
    if (!list.length) return
    // On a tour it would speak again at the next thing, so there it waits with the rest of the round.
    if (list[0].do === 'quiet' && this.current?.do === 'tour') list[0] = { do: 'stop' }
    const latest = [...list].reverse()
    const last = latest.find((action) => action.do === 'sit' || opposite(action) || names(action))
    if (last) [this.recent, this.correct] = [last, correction]
    this.recentThing = latest.find(names) ?? this.recentThing
    // A wave does not end a walk, and neither does a change of pace. Two gestures take turns.
    while (
      list.length &&
      this.aside(list[0]) &&
      !(this.gestural(list[0]) && list[1] && this.gestural(list[1]))
    ) {
      this.now(list[0])
      list.shift()
    }
    if (!list.length) return
    // A tap gives the order and its place at once, and the place comes with the next frame.
    if (list.some((action) => action.do === 'there')) this.spotted = false
    const { underway } = this
    if (list[0].do === 'resume') {
      if (!this.paused) return this.refuse(list[0], 'unknown')
      list[0] = this.paused
      this.paused = undefined
    }
    // "Next!" on a tour leaves what is being shown and goes on with the round.
    if (list[0].do === 'tour' && list[0].stops && this.current?.do === 'tour') {
      if (this.it) this.seen(this.it)
      if (!this.current.stops) list[0] = { do: 'tour', stops: this.unseen().length || 1 }
    }
    const errand = list.every((action) => errands.includes(action.do) || this.aside(action))
    this.paused = errand || isStop(list[0]) ? (underway ?? this.paused) : undefined
    this.lapse = recall
    this.patience = 0
    // What it says about the next thing would otherwise wait for the end of what it is saying about this one.
    if (list.some(speaks)) this.onEvent({ type: 'hush' })
    this.clear()
    if (errand && underway?.do === 'follow') this.then = underway
    // A stop does not wait for the next frame.
    if (list[0].do === 'stop' || list[0].do === 'stay') {
      const [stop] = list
      this.walker.stop('Staying here')
      this.note = 'Staying here'
      if (stop.do === 'stop') {
        this.still()
        this.onEvent({ type: 'hush' })
      }
      this.onEvent({ type: 'done', action: stop })
      list.shift()
    }
    this.queue = list
    this.next()
  }

  /** A gesture of its own choosing, but not the last one again. */
  private trick(): Move {
    return this.pick(tricks.filter((move) => move !== this.last))
  }

  private pick<T>(list: readonly T[]): T {
    return list[Math.min(list.length - 1, Math.floor(this.random() * list.length))]
  }

  private gestural(action: Action) {
    return action.do === 'perform' || action.do === 'again'
  }

  /** Whether an order can be done without disturbing the walk or the seat. */
  private aside(action: Action): boolean {
    if (action.do === 'again') return !this.last || !wholeBody.includes(this.last)
    if (action.do === 'perform') return !wholeBody.includes(action.move)
    // A tour that has not stopped goes on by itself.
    if (action.do === 'resume') return !this.paused && this.current?.do === 'tour'
    return ['quiet', 'pace', 'size', 'help', 'feel'].includes(action.do)
  }

  private now(action: Action) {
    switch (action.do) {
      case 'quiet':
        this.onEvent({ type: 'hush' })
        break
      case 'pace':
        this.walker.pace = this.nextPace(action.pace)
        this.lent = undefined
        this.note = 'Walking ' + (action.pace === 'normal' ? 'normally' : action.pace)
        break
      case 'size':
        this.onEvent({ type: 'size', size: action.size })
        break
      case 'help':
        this.onEvent({ type: 'help' })
        break
      case 'feel':
        this.onEvent({ type: 'feel', feeling: action.feeling })
        break
      case 'again':
        if (!this.last) return this.refuse(action, 'unknown')
        this.perform(this.last)
        break
      case 'perform':
        this.perform(action.move)
        break
    }
    this.onEvent({ type: 'done', action })
  }

  private perform(move: Move) {
    this.last = move
    this.dancing = wholeBody.includes(move)
    this.onEvent({ type: 'perform', move })
  }

  /** Slow, usual and quick for this avatar, m/s. */
  private get gaits() {
    return [paces.slower, paces.normal, paces.faster].map((pace) => (pace * this.usualPace) / paces.normal)
  }

  private nextPace(change: keyof typeof paces) {
    if (change === 'normal') return this.usualPace
    const steps = this.gaits
    const at = nearest([0, 1, 2], (i) => Math.abs(steps[i] - this.walker.pace))!
    return steps[Math.max(0, Math.min(2, at + (change === 'faster' ? 1 : -1)))]
  }

  private refuse(action: Action, trouble: Trouble) {
    this.note = notes[trouble] ?? 'No clear way'
    // One order that fails ends the list: "go to the door and bow" is not a bow in the wrong place. "Play a
    // record and dance" is still a dance when the record is playing already.
    if (trouble !== 'already') this.queue = []
    this.onEvent({ type: 'refused', action, trouble })
  }

  /** Start the next order in the list. */
  private next(): void {
    const action = this.queue.shift() ?? this.then
    // Together again, there is nothing to "keep going" with.
    if (action && action === this.then) this.then = this.paused = undefined
    this.current = action
    this.task = undefined
    this.hurry(action?.how)
    if (!action) return
    this.showing = undefined
    if (action.do !== 'perform' && action.do !== 'again' && this.aside(action)) {
      this.now(action)
      return this.next()
    }
    if (this.dancing && !['perform', 'again', 'look', 'point', 'face', 'wait'].includes(action.do))
      this.still()
    this.task = this.run(action)
  }

  private run(action: Action): Task {
    switch (action.do) {
      case 'follow':
        return this.follow()
      case 'come':
        return this.beside('Come')
      case 'closer':
        return this.beside('Closer', action.metres)
      case 'back':
        return this.beside('Back', action.metres)
      case 'ahead':
        return this.onward(action.metres)
      case 'side':
        return this.beside(action.side === 'left' ? 'Left' : 'Right', action.metres)
      case 'turn':
        return this.turn(action.side, action.degrees)
      case 'face':
        return this.face()
      case 'front':
        return this.beside('Front')
      case 'behind':
        return this.behind()
      case 'stroll':
        return this.stroll()
      case 'aside':
        return this.makeWay()
      case 'round':
        return this.round(action.what)
      case 'orbit':
        return this.circle(this.frame.viewer, 1.3)
      case 'go':
        if (action.behind || action.and) return this.goRound(action.to, action.and)
        return action.metres ? this.toward(action.to, action.metres) : this.go(action.to)
      case 'glance':
        return this.glance(action.way, action.arm)
      case 'fetch':
        return this.fetch(action)
      case 'hand':
        return this.offer(action.way)
      case 'raise':
        return this.raise(action.hand)
      case 'wait':
        return this.linger(action.seconds)
      case 'touch':
        return this.feelOf(action.what)
      case 'tour':
        return this.tour(action.stops)
      case 'look':
        return this.regard(action.at, false)
      case 'point':
        return this.regard(action.at, true)
      case 'show':
        return this.show(action.what, !action.ask)
      case 'use':
        return this.use(action.what, action.on)
      case 'there':
        return this.there()
      case 'explore':
        return this.explore()
      case 'sit':
        return this.sit(action)
      case 'stand':
        return this.rise()
      case 'home':
        return this.home()
      case 'perform':
        return this.act(action.move)
      case 'again':
        return this.act(this.last)
      default:
        return this.wait(0)
    }
  }

  private *follow(): Task {
    yield* this.rise()
    this.walker.command('Follow')
  }

  private *beside(order: Relative, metres?: number): Task {
    yield* this.rise()
    const { area, viewer, look } = this.frame
    // Beside a camera is out of the picture, so there a side is a step across it. So is "two steps left".
    if ((metres || !this.solid) && (order === 'Left' || order === 'Right')) {
      const goal = this.sideways(order === 'Left' ? 1 : -1, shorter(metres ?? 1))
      return goal ? yield* this.walkTo(goal) : 'space'
    }
    walkRelative(order, this.walker, area, viewer, look, metres)
    return yield* this.arrive()
  }

  /** Behind a person, near enough to be in the same picture. Behind a camera nobody would see it. */
  private *behind(): Task {
    if (!this.solid) return 'route'
    yield* this.rise()
    const { viewer, look } = this.frame
    const goal = [0, 0.35, -0.35, 0.7, -0.7]
      .flatMap((off) => [1.1, 1.3, 1.6].map((far) => step(viewer, look + Math.PI + off, far)))
      .find(this.reachable(viewer))
    return goal ? yield* this.walkTo(goal) : 'route'
  }

  /** To and fro across the visitor's view, ending where it began. */
  private *stroll(): Task {
    yield* this.rise()
    const from = this.position
    const ends = [1, -1].flatMap((side) => this.sideways(side, [1.8, 1.5, 1.2, 0.9, 0.6]) ?? [])
    if (!ends.length) return 'space'
    for (const end of [...ends, from]) {
      const trouble = yield* this.walkTo(end)
      if (trouble) return trouble
    }
  }

  /** To the far side of a thing as the visitor sees it, or halfway between two. */
  private *goRound(id: string, other?: string): Task {
    const [one, two] = [this.whereIs(id), other && this.whereIs(other)]
    if (!one || (other && !two)) return 'unknown'
    this.mention(id)
    yield* this.rise()
    const { viewer } = this.frame
    const away = heading(viewer, one)
    const goal = two
      ? nearestFree({ x: (one.x + two.x) / 2, z: (one.z + two.z) / 2 }, this.ground, 0.9)
      : [0, 0.35, -0.35, 0.7, -0.7, 1, -1]
          .flatMap((off) => [0.6, 0.8, 1, 1.3].map((far) => step(one, away + off, far)))
          .find(this.reachable(one))
    const trouble = goal ? yield* this.walkTo(goal) : 'route'
    if (trouble) return trouble
    yield* this.turnTo(viewer)
  }

  /** Straight on, the way the body faces, but not through the visitor. */
  private *onward(metres = 1.3): Task {
    yield* this.rise()
    return yield* this.stride(this.yaw, metres)
  }

  /** Where the longest of these strides ends that there is floor for, and that keeps clear of the visitor. */
  private longest(way: number, lengths: readonly number[]): Point | undefined {
    const { area, viewer } = this.frame
    // The whole stride does. It must not end behind a visitor it would have to walk through.
    const least = Math.min(closest, distance(this.position, viewer) - 1e-6)
    return lengths
      .map((length) => step(this.position, way, length))
      .find(
        (point) => clear(this.position, point, area) && segmentDistance(viewer, this.position, point) >= least
      )
  }

  /**
   * Where a stride to one side of the visitor's view ends, 1 for their left and -1 for their right: straight across,
   * or aslant where something stands there. The more it turns to them or away, the less a stride counts.
   */
  private sideways(side: number, lengths: readonly number[]): Point | undefined {
    const way = this.frame.look + (side * Math.PI) / 2
    const across = (spot: Point) =>
      distance(this.position, spot) * Math.cos(delta(way, heading(this.position, spot)))
    const spots = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05]
      .flatMap((turn) => this.longest(way + side * turn, lengths) ?? [])
      .filter((spot) => across(spot) >= 0.3)
    return nearest(spots, (spot) => -(across(spot) ** 2) / distance(this.position, spot))
  }

  /** So far in one direction, or the most of it there is floor for. */
  private *stride(way: number, metres: number): Task {
    const goal = this.longest(way, shorter(metres))
    return goal ? yield* this.walkTo(goal) : 'space'
  }

  /**
   * Out of the visitor's way ahead: straight across it, to the side the avatar is on already or else to the other.
   * Where both are shut it goes aslant, rather away from the visitor than toward them.
   */
  private *makeWay(): Task {
    yield* this.rise()
    const { viewer, look } = this.frame
    const off = (spot: Point) => distance(viewer, spot) * Math.sin(delta(look, heading(viewer, spot)))
    const sides = off(this.position) < 0 ? [-1, 1] : [1, -1]
    const goal = [0, -0.35, -0.7, -1.05, 0.35, 0.7]
      .flatMap((turn) => sides.map((side) => look + side * (Math.PI / 2 + turn)))
      .flatMap((way) => this.longest(way, [1.3, 1, 0.75]) ?? [])
      .find((spot) => Math.abs(off(spot)) >= abreast)
    return goal ? yield* this.walkTo(goal) : 'space'
  }

  /** Once round a thing or a seat, or in a small circle of its own. */
  private *round(id?: string): Task {
    if (!id) {
      yield* this.rise()
      // With the middle to one side, along the way it faces, the circle begins without a turn.
      for (const side of [0.5, -0.5, 0, 1]) {
        const middle = step(this.position, this.yaw + side * Math.PI, 0.75)
        if (!(yield* this.circle(middle, 0.75, true))) return
      }
      return 'route'
    }
    const spot = this.whereIs(id)
    if (!spot) return 'unknown'
    this.mention(id)
    return yield* this.circle(spot, 0.45)
  }

  /**
   * All the way round a point, as near to it as there is floor but no nearer than `from`. Where something else stands in
   * the way it goes as far as it can to either side and comes back, unless only a `whole` round will do.
   */
  private *circle(centre: Point, from: number, whole = false): Task {
    yield* this.rise()
    const map = this.ground
    const here = heading(centre, this.position)
    const count = 14
    const ring = Array.from({ length: count }, (_, i) => {
      const angle = here + (i / count) * Math.PI * 2
      for (let far = from; far <= 2.6; far += 0.1) {
        const spot = step(centre, angle, far)
        if (free(spot, map) && !this.walled(spot, centre)) return spot
      }
      return undefined
    })
    // On its own side something else may stand, so it begins at the first spot to either hand that it can get to.
    const to = waysFrom(this.position, map)
    let start: Point[] = []
    const begin = ring
      .map((_, i) => i)
      .sort((a, b) => Math.min(a, count - a) - Math.min(b, count - b))
      .find((i) => (start = ring[i] ? to(ring[i]).slice(1) : []).length)
    if (begin === undefined) return 'route'
    ring.push(...ring.splice(0, begin))
    const first = ring[0]!
    /** From spot to spot, up to one that there is no short way to: a long one goes round something else. */
    const through = (spots: readonly (Point | undefined)[]) => {
      const way = [first]
      let reached = 0
      for (const spot of spots) {
        const leg = spot ? route(way.at(-1)!, spot, map) : []
        if (!leg.length || lengthOf(leg) > 2.5) break
        way.push(...leg.slice(1))
        reached++
      }
      return { way, reached }
    }
    // Set off to whichever side is nearer the way it faces.
    const sides = [[...ring.slice(1), first], [...ring].reverse()]
    const turn = ([spot]: (typeof sides)[number]) =>
      spot ? Math.abs(delta(this.yaw, heading(this.position, spot))) : Infinity
    if (turn(sides[1]) < turn(sides[0])) sides.reverse()
    const one = through(sides[0])
    if (one.reached === count) return yield* this.along([...start, ...one.way.slice(1)])
    const other = through(sides[1])
    // Something stands against a wall. There is no way round it.
    if (whole || one.reached + other.reached < count / 2) return 'route'
    let way = start
    for (const { way: there, reached } of [one, other]) {
      if (!reached) continue
      const trouble = yield* this.along([...way, ...there.slice(1)])
      if (trouble) return trouble
      way = [...there].reverse().slice(1)
    }
    return yield* this.along(way)
  }

  /** Walk a way that has been worked out already. */
  private *along(way: Point[]): Task {
    const goal = way.at(-1)!
    this.goal = goal
    this.walker.command('Walk', goal)
    this.walker.path = way
    this.walker.status = 'Walking'
    return yield* this.arrive()
  }

  /** Part of the way to a thing: three steps toward the window. */
  private *toward(id: string, metres: number): Task {
    const place = this.named(id)
    if (!place) return 'unknown'
    this.mention(id)
    yield* this.rise()
    const spot = this.standFor(place)
    const way = spot ? route(this.position, spot, this.ground) : []
    if (!way.length) return 'route'
    let left = metres
    for (let i = 1; i < way.length; i++) {
      const leg = distance(way[i - 1], way[i])
      if (leg >= left) return yield* this.walkTo(step(way[i - 1], heading(way[i - 1], way[i]), left))
      left -= leg
    }
    return yield* this.walkTo(spot!)
  }

  /** Walk to a point and wait to get there. */
  private *walkTo(goal: Point, backward = false): Task {
    yield* this.rise()
    if (distance(this.position, goal) < 0.06) return
    this.goal = goal
    this.walker.command('Walk', goal, backward)
    return yield* this.arrive()
  }

  private *arrive(): Task {
    this.walker.facing = undefined
    // It is still on its way to do something there, unless the walk was all.
    this.note = this.walker.reverse ? 'Stepping back' : 'Walking'
    while (this.walker.mode !== 'Stay') yield
    this.goal = undefined
    const status = this.walker.status
    if (status === 'Beside you') this.note = status
    else if (status !== 'Arrived') return troubles[status] ?? 'route'
  }

  /** Turn on the spot until the body faces a point or a heading. */
  private *turnTo(face: Point | number, within = 0.08): Task {
    this.walker.facing = face
    this.walker.ease = 0
    const wanted = () => (typeof face === 'number' ? face : heading(this.position, face))
    // A turn never takes longer than this, whatever the floor does under it.
    yield* this.wait(4, () => Math.abs(delta(this.yaw, wanted())) < within)
    this.walker.ease = ease
  }

  /** Let so many seconds pass, or fewer when what it waits for has come. */
  private *wait(seconds: number, enough: () => unknown = () => false): Task {
    for (let left = seconds; left > 0 && !enough(); left -= this.dt) yield
  }

  private *turn(side: 'left' | 'right' | 'around', degrees = side === 'around' ? 180 : 90): Task {
    yield* this.rise()
    // The avatar's own left, which is a growing yaw.
    let left = (degrees / 180) * Math.PI
    this.note = 'Turning'
    // More than half way round would go the shorter way, so it is done in parts.
    while (left > 0.01) {
      const part = Math.min(left, Math.PI * 0.75)
      const yaw = this.yaw + (side === 'left' ? part : -part)
      this.gaze = this.ahead(yaw)
      yield* this.turnTo(yaw)
      left -= part
    }
    this.note = 'Turned'
    // Hold the pose to be looked at, then come back to the visitor when either of them speaks.
    yield* this.wait(this.queue.length ? 0.6 : 12, () => this.frame.talking)
  }

  private *face(): Task {
    this.gaze = undefined
    if (this.outOfSight(this.frame.viewer)) yield* this.rise()
    if (this.posture !== 'stand') return
    this.note = 'Facing you'
    yield* this.turnTo(this.frame.viewer)
  }

  /** Whether something is behind its back, or its seat. Neither a hand nor the eyes get round to that. */
  private outOfSight(at: Point) {
    return Math.abs(delta(this.yaw, heading(this.position, at))) > 2
  }

  /** Half turned from a thing to the visitor, as a guide stands: an arm for one and the face for the other. */
  private open(at: Vec3): number {
    const to = heading(this.position, flat(at))
    const turn = delta(to, heading(this.position, this.frame.viewer))
    return to + Math.sign(turn) * Math.min(Math.abs(turn) / 2, 0.8)
  }

  /** A point to look at, so far away and so high. */
  private ahead(yaw: number, far = 3, height = 1.5): Vec3 {
    const { x, z } = step(this.position, yaw, far)
    return [x, height, z]
  }

  /** Look some way for a moment, with the head and eyes alone unless it is behind, or point there as well. */
  private *glance(way: 'up' | 'down' | 'left' | 'right' | 'there' | 'me', arm = false): Task {
    const spot = way === 'me' ? this.frame.viewer : way === 'there' ? this.frame.aim : undefined
    if (way === 'there' && !spot) return 'aim'
    const behind = spot && this.outOfSight(spot)
    if (behind) yield* this.rise()
    if (way === 'me') {
      this.note = 'Pointing at you'
      const { viewer } = this.frame
      if (this.posture === 'stand') yield* this.turnTo(viewer, 0.3)
      this.point = [viewer.x, 1.35, viewer.z]
      return yield* this.wait(2.2)
    }
    if (spot) this.gaze = [spot.x, 0, spot.z]
    else if (way === 'up') this.gaze = this.ahead(this.yaw, 3, 4.6)
    else if (way === 'down') this.gaze = this.ahead(this.yaw, 1, 0)
    else this.gaze = this.ahead(this.yaw + (way === 'left' ? 1.1 : -1.1))
    if (spot && (arm || behind) && this.posture === 'stand') {
      yield* this.turnTo(this.open(this.gaze), 0.15)
      // Back to the visitor when that is over, as from pointing at a thing.
      if (arm) this.attend()
    }
    this.note = (arm ? 'Pointing ' : 'Looking ') + way
    if (arm) this.point = this.gaze
    yield* this.wait(2.8)
  }

  /** A small lifting arc keeps the underside off the edge of the work surface. */
  private *transfer(from: Vec3, to: Vec3) {
    for (let time = 0; time < 0.46; time += this.dt) {
      const t = time / 0.46
      const f = t * t * (3 - 2 * t)
      this.contact = [
        from[0] + (to[0] - from[0]) * f,
        from[1] + (to[1] - from[1]) * f + 0.09 * Math.sin(Math.PI * f),
        from[2] + (to[2] - from[2]) * f
      ]
      yield
    }
    this.contact = to
  }

  /** Commit only at contact. An interrupted walk leaves a prop where it was, or in the hand. */
  private *fetch(action: Action & { do: 'fetch' }): Task {
    const { what, to } = action
    const prop = this.find(what)
    if (!prop) return 'unknown'
    if (!prop.portable) {
      this.onEvent({ type: 'refused', action, trouble: 'carry' })
      return yield* this.regard(what, true)
    }
    if (this.carrying && this.carrying !== what) return 'handsFull'
    const slot = to && this.find(to)?.slot
    if (to && !slot) return 'unknown'
    if (
      to &&
      this.stage.things.some(
        (t) => t.portable && t.id !== what && (this.placements.get(t.id) ?? t.portable.home) === to
      )
    )
      return 'occupied'
    if (!this.carrying && to && (this.placements.get(what) ?? prop.portable.home) === to) return 'already'
    this.mention(what)
    if (!this.carrying) {
      const trouble = yield* this.goTo(prop)
      if (trouble) return trouble
      this.note = about('Picking up', prop)
      const pick: Vec3 = [prop.at[0], prop.at[1] + 0.033, prop.at[2]]
      yield* this.reachFor(pick)
      yield* this.wait(reach)
      this.carrying = what
      yield* this.transfer(pick, this.grip())
      this.relax()
    } else if (!slot) return 'already'
    this.note = about('Holding', prop)
    if (!slot || !to) return
    const trouble = yield* this.goTo({ ...prop, at: slot.at, stand: slot.stand })
    if (trouble) return trouble
    this.note = about('Placing', prop)
    this.gaze = slot.at
    yield* this.turnTo(flat(slot.at), 0.12)
    yield* this.transfer(this.grip(), [slot.at[0], slot.at[1] + 0.033, slot.at[2]])
    yield* this.wait(0.16)
    this.placements = new Map(this.placements).set(what, to)
    this.carrying = undefined
    this.note = about('Placed', prop)
    yield* this.wait(0.25)
  }

  /** Stand and wait before the next order. */
  private *linger(seconds: number): Task {
    this.note = 'Waiting a moment'
    yield* this.wait(seconds)
  }

  /** Put one hand up, or both. */
  private *raise(hand: Palm['hand']): Task {
    this.palm = { way: 'up', hand }
    this.note = 'Hands up'
    yield* this.wait(3.2)
  }

  /**
   * Hold a hand out within reach of the visitor's and wait for it. A flat screen has no hand to meet it, so there
   * it goes on by itself.
   */
  private *offer(way: 'five' | 'shake'): Task {
    yield* this.rise()
    const { viewer } = this.frame
    let note = way === 'five' ? 'High five' : 'Shaking hands'
    if (this.solid && distance(this.position, viewer) > closest + 0.12) {
      walkRelative('Closer', this.walker, this.frame.area, viewer, this.frame.look, 9)
      const trouble = yield* this.arrive()
      // A hand can be held out from where it stands, too, and the visitor can come to it.
      if (trouble && trouble !== 'near') note = 'Come a little closer'
    }
    this.note = note
    yield* this.turnTo(this.frame.viewer, 0.12)
    this.walker.facing = undefined
    this.palm = { way, hand: 'right' }
    let left: number = this.frame.hands ? offer : alone
    while (left > 0 && !this.frame.met) {
      left -= this.dt
      yield
    }
    if (this.frame.met || !this.frame.hands) {
      this.onEvent({ type: 'met', way })
      for (let beat = 0; beat < together[way]; beat += this.dt) {
        this.palm = { way, hand: 'right', beat }
        yield
      }
    }
    this.palm = undefined
    yield* this.wait(0.4)
  }

  /** From here on "it" is this. */
  private mention(id: string) {
    this.it = id
    if (this.find(id)?.use) this.switched = id
    this.forget = memory
    this.moved = false
  }

  private find(id: string) {
    return this.item(id)
  }

  /** The thing or the seat of this name. */
  private named(id: string): Thing | Seat | undefined {
    return this.find(id) ?? this.stage.seats.find((seat) => seat.id === id)
  }

  /** Where that is on the floor. */
  private whereIs(id: string): Point | undefined {
    const place = this.named(id)
    return place && 'at' in place ? flat(place.at) : place
  }

  /** The floor as a walk will find it. A person in the room stands on part of it. */
  private get ground(): Area {
    const { area, viewer } = this.frame
    return this.solid ? around(area, viewer, this.position) : area
  }

  /** Whether a wall is between two places. What is behind one is beside nothing, and the visitor would not see it. */
  private walled(a: Point, b: Point) {
    return this.solid && apart(a, b, this.frame.area)
  }

  /** Tells of any spot whether the body can stand on it and get there, and be `by` something without a wall between. */
  private reachable(by?: Point) {
    const area = this.ground
    const to = waysFrom(this.position, area)
    return (spot: Point) =>
      free(spot, area) &&
      !(by && this.walled(spot, by)) &&
      (distance(this.position, spot) < 0.06 || to(spot).length > 0)
  }

  /**
   * Where to stand for a thing: the scene's own spot, or the best free floor around it. A seat is come to from the
   * front.
   */
  standFor(place: Thing | Seat): Point | undefined {
    const reachable = this.reachable()
    if (!('at' in place)) return this.before(place).find(reachable)
    const { viewer } = this.frame
    const area = this.ground
    if (place.stand && free(place.stand, area)) return place.stand
    const centre = flat(place.at)
    const toViewer = heading(centre, viewer)
    const spots: { spot: Point; cost: number }[] = []
    for (const away of [0.75, 1, 1.3, 1.7])
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2
        const spot = step(centre, angle, away)
        if (!free(spot, area)) continue
        // Beside it, not between it and the visitor, and not behind it either.
        const off = Math.abs(delta(toViewer, angle))
        const cost = distance(this.position, spot) * 0.4 + away + (off < 0.5 ? 1.2 : 0) + (off > 2 ? 1.5 : 0)
        spots.push({ spot, cost })
      }
    return spots.sort((a, b) => a.cost - b.cost).find(({ spot }) => reachable(spot))?.spot
  }

  /** Walk to where one stands for a thing or a seat. */
  private *goTo(place: Thing | Seat): Task {
    yield* this.rise()
    const spot = this.standFor(place)
    return spot ? yield* this.walkTo(spot) : 'route'
  }

  private *go(id: string): Task {
    const place = this.named(id)
    if (!place) return 'unknown'
    this.mention(id)
    const trouble = yield* this.goTo(place)
    if (trouble) return trouble
    this.note = about('At', place)
    if ('at' in place) {
      this.gaze = this.showing = place.at
      yield* this.turnTo(flat(place.at), 0.5)
      yield* this.wait(0.9)
    }
  }

  private *regard(id: string, pointing: boolean): Task {
    const thing = this.named(id)
    if (!thing) return 'unknown'
    this.mention(id)
    const at: Vec3 = 'at' in thing ? thing.at : [thing.x, thing.height, thing.z]
    if (this.outOfSight(flat(at))) yield* this.rise()
    this.gaze = this.showing = at
    this.note = about(pointing ? 'Pointing at' : 'Looking at', thing)
    if (this.posture === 'stand')
      yield* pointing ? this.turnTo(this.open(at), 0.15) : this.turnTo(flat(at), 0.25)
    if (pointing) this.point = at
    yield* this.wait(pointing ? 3 : 4.5)
  }

  private *show(id: string, speak: boolean): Task {
    const thing = this.find(id)
    if (!thing) return yield* this.go(id)
    this.mention(id)
    this.showing = thing.at
    yield* this.rise()
    // A guide talks on the way over. Waiting for the walk to end would leave the visitor in silence.
    if (speak) this.onEvent({ type: 'say', line: thing.line ?? `${about('This is', thing)}.` })
    // Out of reach is still worth showing from here.
    yield* this.goTo(thing)
    this.note = about('Showing', thing)
    this.gaze = thing.at
    yield* this.turnTo(this.open(thing.at), 0.15)
    this.point = thing.at
    yield* this.wait(1.5)
    // The hand stays on the thing while the eyes come back to see whether it is being looked at.
    this.gaze = undefined
    yield* this.wait(1.7)
    this.relax()
    this.visited.push(id)
    this.seen(id)
    yield* this.sayOn()
  }

  /** In a list, all there is to say about one thing is said before the next order: "light the lamp, then sit". */
  private *sayOn(): Task {
    if (this.queue.length) yield* this.wait(8, () => !this.frame.talking)
  }

  private seen(id: string) {
    if (!this.shown.includes(id)) this.shown.push(id)
  }

  private unseen() {
    return this.stage.things.filter((thing) => !this.shown.includes(thing.id)).map((t) => this.item(t.id)!)
  }

  /** A guide's round: everything here one after another, or only so many that have not been shown. */
  private *tour(stops?: number): Task {
    if (!stops) this.shown = []
    for (let left = stops ?? Infinity; left > 0 && this.unseen().length; left--) {
      const next = nearest(this.unseen(), (thing) => distance(this.position, flat(thing.at)))!
      // The last one is said to the end, and a question on the way is answered, before moving on.
      while (this.frame.talking || this.patience > 0) yield
      yield* this.show(next.id, true)
      this.seen(next.id)
      yield* this.wait(0.7)
    }
    while (this.frame.talking) yield
    if (this.unseen().length) return
    this.showing = undefined
    this.note = 'Tour finished'
    this.onEvent({ type: 'toured' })
  }

  /** Walk to a thing and lay a hand on it for a moment. */
  private *feelOf(id: string): Task {
    if (this.carrying) return 'handsFull'
    const thing = this.find(id)
    if (!thing) return 'unknown'
    this.mention(id)
    const trouble = yield* this.goTo(thing)
    if (trouble) return trouble
    this.showing = thing.at
    this.note = about('At', thing)
    yield* this.reachFor(thing.use?.hand ?? this.near(thing))
    yield* this.wait(reach + 1.6)
  }

  /** Look at something within reach and put a hand on it. */
  private *reachFor(hand: Vec3): Task {
    this.gaze = hand
    yield* this.turnTo(flat(hand), 0.12)
    this.contact = hand
  }

  /** Where a hand meets a thing: on the side of it that the avatar stands at, not in its middle. */
  private near({ at, size }: Thing): Vec3 {
    if (!size) return at
    const [dx, dz] = [this.position.x - at[0], this.position.z - at[2]]
    const share = Math.min(0.5 / Math.hypot(dx / size[0], dz / size[2]), 1)
    return [at[0] + dx * share, at[1], at[2] + dz * share]
  }

  /** Walk to a thing, put a hand on it, and start it or stop it. */
  private *use(id: string, on = !this.using.includes(id)): Task {
    const thing = this.find(id)
    if (this.carrying) return 'handsFull'
    if (!thing?.use) return 'unknown'
    this.mention(id)
    if (on === this.using.includes(id)) return 'already'
    this.showing = thing.at
    const trouble = yield* this.goTo(thing)
    if (trouble) return trouble
    this.note = on ? thing.use.on : thing.use.off
    yield* this.reachFor(thing.use.hand ?? thing.at)
    yield* this.wait(reach)
    this.using = on ? [...this.using, id] : this.using.filter((other) => other !== id)
    // Said now, because it is about what is to be seen and heard from here on.
    if (on) this.onEvent({ type: 'say', line: thing.use.line })
    yield* this.wait(0.5)
    this.contact = undefined
    // A moment to watch it start.
    yield* this.wait(on ? 1.4 : 0.6)
    yield* this.sayOn()
  }

  private *there(): Task {
    if (!this.spot) return 'aim'
    // A hand is not a surveyor: a spot just inside a table means the floor beside it.
    const goal = nearestFree(this.spot, this.frame.area, 0.5)
    if (!goal) return 'blocked'
    return yield* this.walkTo(goal)
  }

  /**
   * Wander from one thing to the next, or about the floor when nothing here has a name. It goes on until somebody ends
   * it, or for a few places when there is an order after it.
   */
  private *explore(): Task {
    yield* this.rise()
    if (this.stage.things.length < 2) {
      this.walker.command('Explore')
      if (!this.queue.length) return
      const looking = () => this.walker.status === 'Taking a look'
      for (let places = 0; places < few; places++) {
        yield* this.wait(8, looking)
        yield* this.wait(3, () => !looking())
      }
      this.walker.stop()
      return
    }
    this.visited = []
    for (let places = 0; !this.queue.length || places < few; places++) {
      const fresh = this.stage.things.filter((thing) => !this.visited.includes(thing.id))
      if (!fresh.length) {
        this.visited = this.visited.slice(-1)
        yield
        continue
      }
      const thing = this.item(this.pick(fresh).id)!
      this.visited.push(thing.id)
      if (yield* this.goTo(thing)) {
        yield* this.wait(0.8)
        continue
      }
      this.note = about('Looking at', thing)
      this.gaze = thing.at
      yield* this.turnTo(flat(thing.at), 0.3)
      yield* this.wait(3 + this.random() * 2)
      this.relax()
      yield* this.wait(1.5 + this.random() * 2)
      // Never wander off in the middle of a sentence, or before an answer.
      while (this.frame.talking || this.patience > 0) yield
    }
  }

  private *home(): Task {
    this.onEvent({ type: 'home' })
    const trouble = yield* this.walkTo(this.stage.start)
    if (trouble) return trouble
    this.note = 'Back at the start'
    yield* this.turnTo(this.stage.start.yaw, 0.12)
  }

  /** Step back first when a dance would be in the visitor's face, and off from a counter its arms would go through. */
  private *makeRoom(metres: number, reach: number): Task {
    const { area, viewer } = this.frame
    const short = metres - distance(viewer, this.position)
    if (short >= 0.15) {
      const out = heading(viewer, this.position)
      const goal = shorter(short)
        .map((length) => step(this.position, out, length))
        .find((point) => clear(this.position, point, area))
      if (goal) yield* this.walkTo(goal, true)
    }
    const here = this.position
    const near = Math.min(metres, distance(viewer, here))
    // All the room its arms need, or half of that where the floor has no more. A few centimetres are not worth a step.
    for (const spare of [reach - radius, (reach - radius) / 2]) {
      if (free(here, area, spare - 0.1)) return
      const open = (spot: Point) =>
        free(spot, area, spare) && distance(viewer, spot) >= near && clear(here, spot, area)
      const goal = nearestFree(here, area, 1.2, open)
      if (!goal) continue
      yield* this.walkTo(goal)
      return yield* this.wait(
        2,
        () => Math.abs(delta(this.yaw, heading(this.position, this.frame.viewer))) < 0.4
      )
    }
  }

  private *act(move?: Move): Task {
    if (!move) return 'unknown'
    const act = whole[move]
    if (act) {
      this.walker.stop('Staying here')
      yield* this.rise()
      yield* this.makeRoom(act.room, act.reach)
      this.note = act.doing
    }
    this.last = move
    if (move === 'spin') {
      // All the way round on the spot, ending where it began.
      const from = this.yaw
      const seconds = 1.7
      for (let t = 0; t < seconds; t += this.dt) {
        this.hands = true
        this.walker.yaw = from + Math.PI * 2 * smooth(t / seconds)
        yield
      }
      this.walker.yaw = from
      this.hands = false
      this.note = 'Ready'
      return
    }
    this.perform(move)
    yield* this.wait(0.4)
    // What comes next waits for the end of this one: "wave, then bow". It may still be on its way here.
    if (this.queue.length && this.frame.gesturing !== undefined) {
      yield* this.wait(1.5, () => this.frame.gesturing)
      yield* this.wait(14, () => !this.frame.gesturing)
    }
  }

  // ── Sitting ──────────────────────────────────────────────────────────────

  /** Feet stand here to sit down: the clip carries the hips back from it onto the seat. */
  private dock(seat: Seat): Point {
    return step(seat, seat.yaw, seatDepth)
  }

  /**
   * The floor in front of a seat, the nearest and the straightest first. The last steps are taken backwards from
   * it.
   */
  private before(seat: Seat, ...further: number[]): Point[] {
    const dock = this.dock(seat)
    const spots = [0.2, 0.3, 0.42, 0.55, ...further].flatMap((ahead) =>
      [0, 0.35, -0.35, 0.7, -0.7].map((off) => step(dock, seat.yaw + off, ahead))
    )
    return seat.from ? [seat.from, ...spots] : spots
  }

  /** Move in a straight line whatever the floor says, for the last half metre to a seat. */
  private *glide(goal: Point, speed: number): Task {
    this.hands = true
    while (distance(this.position, goal) > 0.01) {
      this.walker.shuffle(goal, speed, this.dt)
      yield
    }
    // To the point: free floor may end within the last centimetre, and no walk can start off it.
    this.walker.position = goal
    this.walker.speed = 0
  }

  /** The same with the face forward, along a table that no walk would go so near to. */
  private *edge(goal: Point): Task {
    if (distance(this.position, goal) > 0.3) yield* this.swivel(heading(this.position, goal))
    yield* this.glide(goal, 0.6)
  }

  private *swivel(yaw: number, rate = 2.4): Task {
    this.hands = true
    while (Math.abs(delta(this.yaw, yaw)) > 0.01) {
      const turn = delta(this.yaw, yaw)
      this.walker.yaw += Math.sign(turn) * Math.min(Math.abs(turn), rate * this.dt)
      yield
    }
  }

  private *sit({ on: id, by, across }: { on?: string; by?: string; across?: true }): Task {
    const thing = by && this.find(by)
    if (thing) {
      id = nearest(this.stage.seats, (seat) => distance(seat, flat(thing.at)))?.id
      if (!id) return 'seat'
    }
    if (across) {
      // Face to face: the least to one side of what the visitor looks at, and the least turned away from them.
      const { viewer, look } = this.frame
      const off = (seat: Seat) =>
        Math.abs(delta(look, heading(viewer, seat))) + Math.abs(delta(seat.yaw, heading(seat, viewer)))
      // Every chair in the visitor's own room has the same name, so "the chair opposite me" may be any of them.
      const named = this.stage.seats.find((seat) => seat.id === id)
      const seats = this.stage.seats.filter(
        (seat) => (!named || seat.label === named.label) && !this.walled(seat, viewer)
      )
      id = nearest(
        seats.filter((seat) => !this.taken(seat)),
        off
      )?.id
      if (!id) return seats.length ? 'blocked' : 'seat'
    }
    if ((this.posture === 'sitting' || this.posture === 'seated') && (!id || this.seat?.id === id)) return
    yield* this.rise()
    const asked = this.stage.seats.filter((seat) => !id || seat.id === id)
    if (!asked.length) return 'seat'
    const vacant = asked.filter((seat) => !this.taken(seat))
    if (!vacant.length) return 'blocked'
    const ways = vacant.flatMap((seat) => {
      const near = this.standFor(seat)
      return near ? [{ seat, near }] : []
    })
    // In the next room the visitor would not see it, so a seat there is only for when there is none in this one.
    const here = ways.filter(({ seat }) => !this.walled(seat, this.frame.viewer))
    const best = nearest(here.length ? here : ways, ({ near }) => distance(this.position, near))
    if (!best) return 'route'
    const { seat, near } = best
    this.mention(seat.id)
    const trouble = yield* this.walkTo(near)
    if (!trouble) {
      this.note = 'Sitting down'
      this.walker.stop(this.note)
      if (near === seat.from && !this.taken(seat)) yield* this.edge(this.dock(seat))
      yield* this.swivel(seat.yaw)
    }
    // The visitor may have got there first.
    if (this.taken(seat)) return 'blocked'
    if (trouble) return trouble
    yield* this.glide(this.dock(seat), 0.5)
    this.seat = seat
    this.lift = Math.max(-0.12, Math.min(0.12, seat.height - clipSeatHeight))
    this.posture = 'sitting'
    this.progress = 0
    // `advance` carries the posture on, so a stop here still lands on the seat rather than in mid-air.
    while (this.posture === 'sitting') yield
    this.note = 'Seated'
  }

  /** Get up from a seat and step clear of it. Nothing to do when already on both feet. */
  private *rise(): Task {
    if (this.posture === 'stand') return
    const { seat } = this
    while (this.posture === 'sitting') yield
    if (this.posture === 'seated') {
      this.posture = 'rising'
      this.progress = 0
    }
    this.note = 'Standing up'
    while (this.posture === 'rising') yield
    if (seat) {
      const near = this.approachFrom(seat)
      if (near) yield* near === seat.from ? this.edge(near) : this.glide(near, 0.6)
    }
    this.hands = false
  }

  /** Whether the visitor is on a seat already, or too near it for the two of them. */
  private taken(seat: Seat) {
    const { viewer } = this.frame
    const dock = this.dock(seat)
    return (
      this.solid &&
      Math.min(distance(seat, viewer), segmentDistance(viewer, dock, seat.from ?? dock)) < abreast
    )
  }

  /** The free spot in front of a seat being left, but not nearer to a person there. No route can start from the seat. */
  private approachFrom(seat: Seat): Point | undefined {
    const { area, viewer } = this.frame
    const dock = this.dock(seat)
    const least = this.solid ? Math.min(distance(dock, viewer), personalSpace) - 1e-6 : 0
    const roomy = (spot: Point) => segmentDistance(viewer, dock, spot) >= least
    const spot = this.before(seat, 0.7).find((spot) => free(spot, area) && roomy(spot))
    // The nearest floor may be across the table that it has come round.
    return spot ?? (seat.from ? undefined : nearestFree(dock, area, 1.2, roomy))
  }

  /** Carry a posture on. It never stops halfway, whatever is ordered meanwhile. */
  private advance(dt: number) {
    if (this.posture === 'sitting') {
      this.progress = Math.min(1, this.progress + dt / sitSeconds)
      if (this.progress >= 1) this.posture = 'seated'
    } else if (this.posture === 'rising') {
      this.progress = Math.min(1, this.progress + dt / riseSeconds)
      if (this.progress >= 1) {
        this.posture = 'stand'
        this.progress = 0
        this.seat = undefined
        this.lift = 0
      }
    }
  }

  // ── Direct control ───────────────────────────────────────────────────────

  /**
   * Steer by hand, from arrow keys or a stick: `forward` and `right` in the visitor's own view, each
   * from -1 to 1. It takes over from an order, and slides along furniture instead of stopping at it.
   */
  steer(right: number, forward: number, dt: number) {
    const push = Math.min(1, Math.hypot(right, forward))
    if (push < 0.15) {
      if (this.steering) {
        this.steering = false
        this.walker.speed = 0
        this.note = 'Staying here'
        this.attend(0.8)
      }
      return
    }
    if (this.posture !== 'stand' || this.hands) {
      if (!this.current || this.current.do !== 'stand') this.order({ do: 'stand' })
      return
    }
    const { look, viewer } = this.frame
    const area = this.solid
      ? { ...this.frame.area, circles: [...this.frame.area.circles, { ...viewer, radius: 0.55 }] }
      : this.frame.area
    // Off the floor, just after leaving a seat, the walker finds its own way back first.
    if (!free(this.position, area)) {
      this.steering = false
      return
    }
    if (!this.steering) {
      this.clear()
      if (this.dancing) this.still()
    }
    this.steering = true
    this.note = 'Walking'
    dt = Math.min(0.05, Math.max(0, dt))
    // Yaw grows to the avatar's left, so the visitor's right is a smaller one.
    const way = look - Math.atan2(right, forward)
    const turn = delta(this.yaw, way)
    this.walker.yaw += Math.sign(turn) * Math.min(Math.abs(turn), dt * 5.2)
    const speed = this.walker.pace * push * Math.max(0, Math.cos(turn))
    this.walker.speed += Math.max(-dt * 5, Math.min(dt * 4, speed - this.walker.speed))
    const stride = this.walker.speed * dt
    for (const slide of [0, 0.5, -0.5, 1, -1, 1.35, -1.35]) {
      const next = step(this.position, way + slide, stride * Math.cos(slide))
      const near = distance(next, viewer)
      if (!this.solid && near < closeUp && near < distance(this.position, viewer)) continue
      if (!clear(this.position, next, area)) continue
      this.walker.travelled += distance(this.position, next)
      this.walker.position = next
      return
    }
    this.walker.speed = 0
  }
  /** Whether the visitor is steering by hand. */
  steering = false

  tick(dt: number, frame: Frame) {
    dt = Math.min(0.05, Math.max(0, Number.isFinite(dt) ? dt : 0))
    this.dt = dt
    const area = frame.area ?? this.stage.floor
    // Nobody starts a sentence with their back to the person it is for.
    if (frame.talking && !this.frame.talking) this.attend()
    // Once an answer has begun there is only its end to wait for.
    if (frame.talking) this.patience = Math.min(this.patience, 0.6)
    else this.patience = Math.max(0, this.patience - dt)
    if ((this.forget -= dt) <= 0) this.it = undefined
    if ((this.lapse -= dt) <= 0) this.paused = undefined
    if ((this.correct -= dt) <= 0) this.recent = this.recentThing = undefined
    this.sinceAim = frame.aim === this.frame.aim ? this.sinceAim + dt : 0
    // A dance goes on after its order is done.
    if (this.frame.gesturing && !frame.gesturing && this.note === (this.last && whole[this.last]?.doing))
      this.note = 'Ready'
    this.frame = { ...frame, area }
    if (!this.spotted) [this.spot, this.spotted] = [frame.aim, true]
    this.advance(dt)

    // An order given while the visitor steers by hand waits until they let go.
    if (this.task && !this.steering) {
      const { done, value } = this.task.next()
      if (done) {
        const action = this.current
        this.task = undefined
        this.relax()
        this.hands = this.posture !== 'stand'
        if (action && value) this.refuse(action, value)
        else if (action) {
          // What comes next says so itself, unless it is a gesture of the hands.
          const next = this.queue[0] ?? this.then
          if (!next || this.aside(next)) this.note = afterwards(action, this.note)
          this.onEvent({ type: 'done', action })
        }
        if (action && !['turn', 'stay', 'look', 'glance'].includes(action.do)) this.attend()
        // `refuse` empties the list, and an event may have replaced it.
        if (!this.task) this.next()
      }
    }
    if (!this.task && !frame.talking) this.showing = undefined
    const idle = !this.task && !this.steering && this.posture === 'stand' && this.walker.mode === 'Stay'
    if (idle && !this.solid) {
      this.attending = Math.max(0, this.attending - dt)
      const turning = this.attending > 0 && this.attending <= attention
      this.walker.facing = turning ? undefined : this.yaw
    } else if (idle) this.walker.facing = undefined
    // With no order and no floor there is nothing to walk on, and nothing to complain about either.
    if (!this.hands && this.posture === 'stand' && !this.steering && area.bounds.length)
      this.walker.tick(dt, area, frame.viewer, frame.look, frame.view, frame.phone)
  }

  /** Whether a stop is what the visitor wants, so a caller can act on it before anything else. */
  static stops(actions: readonly Action[]) {
    return actions.some(isStop)
  }
}

/** Problems in a scene's own plan, for a test to print. An empty list means every place can be reached. */
export function checkStage(stage: Stage, visitor: Point = { x: 0, z: 1.8 }): string[] {
  const problems: string[] = []
  const { floor, start } = stage
  if (!floor.bounds.length) return ['no floor']
  if (!free(start, floor)) problems.push('the start is not on clear floor')
  if (!free(visitor, floor)) problems.push('the visitor would not stand on clear floor')
  const director = new Director(stage)
  director.tick(0, { viewer: visitor, look: heading(visitor, start) })
  const ids = new Set<string>()
  const words = new Map<string, string>()
  for (const named of [...stage.things, ...stage.seats]) {
    if (ids.has(named.id)) problems.push(`${named.id} is used twice`)
    ids.add(named.id)
    if (!named.words.length) problems.push(`${named.id} has no words`)
    for (const word of named.words) {
      const key = word.toLowerCase()
      if (words.has(key)) problems.push(`"${word}" names both ${words.get(key)} and ${named.id}`)
      words.set(key, named.id)
      if (/^(?:the|a|an) /i.test(word)) problems.push(`"${word}" must leave out its article`)
    }
  }
  for (const thing of stage.things) {
    if (thing.stand && !free(thing.stand, floor))
      problems.push(`the place to stand for ${thing.id} is not clear floor`)
    const spot = director.standFor(thing)
    if (!spot) problems.push(`${thing.id} cannot be reached`)
    else if (thing.stand && !route(start, spot, floor).length && distance(start, spot) > 0.06)
      problems.push(`there is no way to ${thing.id}`)
    else if (distance(spot, flat(thing.at)) > 3)
      problems.push(
        `${thing.id} is ${distance(spot, flat(thing.at)).toFixed(1)} m from where the avatar stands`
      )
  }
  for (const seat of stage.seats) {
    if (!director.standFor(seat)) problems.push(`${seat.id} has no clear floor in front of it`)
    if (seat.height < clipSeatHeight - 0.12 || seat.height > clipSeatHeight + 0.12)
      problems.push(`${seat.id} is ${seat.height} m high`)
  }
  return problems
}

/** The clearance a passage needs, for a scene builder: two body radii and a little. */
export const passage = radius * 2 + 0.06
