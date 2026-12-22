import { isStop, type Action, type Feeling, type Move, type Named, type Vocabulary } from './commands'
import {
  Walker,
  around,
  clear,
  lengthOf,
  delta,
  distance,
  free,
  heading,
  nearestFree,
  radius,
  route,
  step,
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
  /** What the avatar says on the way to start it. */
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
  /** Floor seen this moment, in a real room. The stage's own floor otherwise. */
  area?: Area
  /** The last floor point the visitor pointed at. */
  aim?: Point
  /** Whether the avatar is speaking. */
  talking?: boolean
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
  | 'unknown'

export type StageEvent =
  | { type: 'perform'; move: Move }
  /** A look on the face. */
  | { type: 'feel'; feeling: Feeling }
  /** Something about a thing in the scene, said on the way to it. */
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
  | { type: 'refused'; action: Action; trouble: Trouble }
  | { type: 'done'; action: Action }

/** Gestures that need the whole body, so a walk ends and a seat is left first, and the room each takes. */
const room: Partial<Record<Move, number>> = { dance: 2.1, bow: 1.5, spin: 1.3, pose: 1.5, stretch: 1.5 }
export const wholeBody = Object.keys(room) as readonly Move[]

/** The Rocketbox chair clips: how far behind the feet the hips land, and the seat they were made for. */
export const seatDepth = 0.45
export const clipSeatHeight = 0.48
const sitSeconds = 2.6
const riseSeconds = 2.2
/** Orders that a stop can cut short and "keep going" can take up again. */
const resumable = ['come', 'closer', 'front', 'go', 'show', 'there', 'home', 'round', 'orbit', 'sit']
/** Small errands. A walk together goes on after one, and a tour can be taken up again. */
const errands = ['look', 'point', 'glance', 'face', 'show', 'use', 'touch']
/** Orders with a line of their own to say on the way. */
const speaks = (action: Action) =>
  action.do === 'tour' ||
  (action.do === 'show' && !action.ask) ||
  (action.do === 'use' && action.on !== false)
/** How long a visitor who has just spoken may wait for their answer to begin, seconds. */
const patience = 8
/** How long "it" stays the thing that was spoken of last, and how long a walk can be taken up again, seconds. */
const memory = 90
const recall = 300
/** Standing turns smaller than this are left to the head, radians. */
const ease = 0.3
/** How long an arm takes to get to what it reaches for, seconds. */
const reach = 0.8
/** How long a turn to a camera may take before the avatar settles where it is, seconds. */
const attention = 2.5
const paces = { slower: 0.72, normal: 1.05, faster: 1.4 } as const

const notes: Partial<Record<Trouble, string>> = {
  near: 'As close as I can',
  seat: 'Nowhere to sit',
  aim: 'Point at the floor',
  already: 'Done already'
}

const troubles: Record<string, Trouble> = {
  'No clear route': 'route',
  'That spot is blocked': 'blocked',
  'Check the walk area': 'floor',
  'Check floor and place again': 'floor',
  'No room to step back': 'space',
  'As close as I can': 'near'
}

type Task = Generator<void, Trouble | undefined, void>

const flat = (at: Vec3): Point => ({ x: at[0], z: at[2] })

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
  /** Radians turned on the spot, which a turning clip's phase follows. */
  turned = 0
  /** Turning speed on the spot, radians a second. */
  turning = 0
  /** What the eyes are on when it is not the visitor. */
  gaze?: Vec3
  /** What the arm points at. */
  point?: Vec3
  /** What a hand is on, while it starts or stops something. */
  touch?: Vec3
  /** How far the seat in use sits above or below the clip's own chair, metres. */
  lift = 0
  /** The things that are on: a record playing, a stove lit. A new list whenever one changes. */
  using: readonly string[] = []
  /** The last thing that was shown or spoken of, which "it" means for a while. */
  it?: string
  /** The walk that a stop or a question cut short, for "keep going". */
  paused?: Action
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
  private seat?: Seat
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
    walker.pace = this.walker?.pace ?? paces.normal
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
  /** How far into a seat the body is: 0 on its feet, 1 seated. */
  get seating() {
    if (this.posture === 'seated') return 1
    return this.posture === 'sitting' ? this.progress : this.posture === 'rising' ? 1 - this.progress : 0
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
    this.it = undefined
    this.paused = undefined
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
    this.gaze = undefined
    this.point = undefined
    this.touch = undefined
    this.walker.facing = undefined
    this.walker.ease = ease
    if (this.walker.mode !== 'Stay') this.walker.stop('Staying here')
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
        return { ...called(thing), use: { on, off } }
      }),
      ...this.stage.seats.map((seat) => ({ ...called(seat), seat: true }))
    ]
    return { name, things, it: this.it, moved: this.moved, repeat: !!this.last, paused: !!this.paused }
  }

  /** What is going on now that could be taken up again later. */
  private get underway(): Action | undefined {
    const { current } = this
    if (this.walker.mode === 'Follow') return { do: 'follow' }
    if (this.walker.mode === 'Explore' || current?.do === 'explore') return { do: 'explore' }
    if (current?.do === 'tour') {
      const left = this.unseen().length
      return left ? { do: 'tour', stops: Math.min(current.stops ?? left, left) } : undefined
    }
    return current && resumable.includes(current.do) ? current : undefined
  }

  /** Carry out orders one after another, replacing whatever was under way. */
  order(actions: Action | readonly Action[]) {
    const list = Array.isArray(actions) ? [...(actions as readonly Action[])] : [actions as Action]
    if (!list.length) return
    // A wave does not end a walk, and neither does a change of pace.
    while (list.length && this.aside(list[0])) {
      this.now(list[0])
      list.shift()
    }
    if (!list.length) return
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
    const errand = list.every((action) => errands.includes(action.do))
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

  /** Whether an order can be done without disturbing the walk or the seat. */
  private aside(action: Action): boolean {
    if (action.do === 'again') return !this.last || !wholeBody.includes(this.last)
    if (action.do === 'perform') return !wholeBody.includes(action.move)
    return ['quiet', 'pace', 'size', 'help', 'feel'].includes(action.do)
  }

  private now(action: Action) {
    switch (action.do) {
      case 'quiet':
        this.onEvent({ type: 'hush' })
        break
      case 'pace':
        this.walker.pace = this.nextPace(action.pace)
        this.note =
          action.pace === 'faster'
            ? 'Walking faster'
            : action.pace === 'slower'
              ? 'Walking slower'
              : 'Walking normally'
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

  private nextPace(change: keyof typeof paces) {
    if (change === 'normal') return paces.normal
    const steps = [paces.slower, paces.normal, paces.faster]
    const at = steps.reduce(
      (best, pace, i) =>
        Math.abs(pace - this.walker.pace) < Math.abs(steps[best] - this.walker.pace) ? i : best,
      0
    )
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
    if (action === this.then) this.then = undefined
    this.current = action
    this.task = undefined
    if (!action) return
    if (action.do !== 'perform' && action.do !== 'again' && this.aside(action)) {
      this.now(action)
      return this.next()
    }
    if (this.dancing && !['perform', 'again', 'look', 'point', 'face'].includes(action.do)) this.still()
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
        return this.turn(action.side)
      case 'face':
        return this.face()
      case 'front':
        return this.beside('Front')
      case 'aside':
        return this.makeWay()
      case 'round':
        return this.round(action.what)
      case 'orbit':
        return this.circle(this.frame.viewer, 1.3)
      case 'go':
        return action.metres ? this.toward(action.to, action.metres) : this.go(action.to)
      case 'glance':
        return this.glance(action.way)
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
        return this.sit(action.on)
      case 'stand':
        return this.stand()
      case 'home':
        return this.home()
      case 'perform':
        return this.act(action.move)
      case 'again':
        return this.act(this.last)
      default:
        return this.nothing()
    }
  }

  // eslint-disable-next-line require-yield
  private *nothing(): Task {
    return undefined
  }

  private *follow(): Task {
    yield* this.rise()
    this.walker.command('Follow')
    return undefined
  }

  private *beside(order: Relative, metres?: number): Task {
    yield* this.rise()
    const { area, viewer, look } = this.frame
    // Beside a camera is out of the picture, so there a side is a step across it. So is "two steps left".
    if ((metres || !this.solid) && (order === 'Left' || order === 'Right'))
      return yield* this.stride(look + ((order === 'Left' ? 1 : -1) * Math.PI) / 2, metres ?? 1)
    walkRelative(order, this.walker, area, viewer, look, metres)
    return yield* this.arrive()
  }

  /** Straight on, the way the body faces, but not through the visitor. */
  private *onward(metres = 1.3): Task {
    yield* this.rise()
    return yield* this.stride(this.yaw, metres)
  }

  /** So far in one direction, or the most of it there is floor for. */
  private *stride(way: number, metres: number): Task {
    const { area, viewer } = this.frame
    const goal = shorter(metres)
      .map((length) => step(this.position, way, length))
      .find((point) => clear(this.position, point, area) && distance(point, viewer) >= closest)
    return goal ? yield* this.walkTo(goal) : 'space'
  }

  /** A step across the visitor's view, to the side with more room or the one it is on already. */
  private *makeWay(): Task {
    yield* this.rise()
    const { area, viewer, look } = this.frame
    const off = delta(look, heading(viewer, this.position))
    for (const side of off < 0 ? [-1, 1] : [1, -1]) {
      const way = look + (side * Math.PI) / 2
      const goal = [1.3, 1, 0.75]
        .map((length) => step(this.position, way, length))
        .find((point) => clear(this.position, point, area) && distance(point, viewer) >= closest)
      if (goal) return yield* this.walkTo(goal)
    }
    return 'space'
  }

  /** Once round a thing or a seat, or in a small circle beside itself. */
  private *round(id?: string): Task {
    if (!id) {
      yield* this.rise()
      // Start along the way it faces, so the circle begins without a turn.
      const centre = step(this.position, this.yaw + Math.PI / 2, 0.75)
      const trouble = yield* this.circle(centre, 0.75)
      return trouble ? yield* this.circle(step(this.position, this.yaw - Math.PI / 2, 0.75), 0.75) : trouble
    }
    const thing = this.find(id)
    const seat = this.stage.seats.find((seat) => seat.id === id)
    if (!thing && !seat) return 'unknown'
    if (thing) this.mention(id)
    return yield* this.circle(thing ? flat(thing.at) : seat!, 0.45)
  }

  /** All the way round a point, as near to it as there is floor but no nearer than `from`. */
  private *circle(centre: Point, from: number): Task {
    yield* this.rise()
    const map = this.ground
    const here = heading(centre, this.position)
    const count = 14
    const ring: Point[] = []
    for (let i = 0; i < count; i++) {
      const angle = here + (i / count) * Math.PI * 2
      let spot: Point | undefined
      for (let far = from; far <= 2.6 && !spot; far += 0.1) {
        const point = step(centre, angle, far)
        if (free(point, map)) spot = point
      }
      // Something stands against a wall. There is no way round it.
      if (!spot) return 'route'
      ring.push(spot)
    }
    // Set off to whichever side is nearer the way it faces.
    const [first, ...round] = ring
    const turn = (point: Point) => Math.abs(delta(this.yaw, heading(this.position, point)))
    if (turn(round.at(-1)!) < turn(round[0])) round.reverse()
    const path: Point[] = []
    let at = this.position
    for (const point of [first, ...round, first]) {
      if (distance(at, point) < 0.06) continue
      const leg = clear(at, point, map) ? [at, point] : route(at, point, map)
      // The next spot round is just beside this one. A long way to it is a way round something else.
      if (!leg.length || (path.length && lengthOf(leg) > 2.5)) return 'route'
      path.push(...leg.slice(1))
      at = point
    }
    this.goal = at
    this.walker.command('Walk', at)
    this.walker.path = path
    this.walker.status = 'Walking'
    return yield* this.arrive()
  }

  /** Part of the way to a thing: three steps toward the window. */
  private *toward(id: string, metres: number): Task {
    yield* this.rise()
    const thing = this.find(id)
    const seat = this.stage.seats.find((seat) => seat.id === id)
    if (!thing && !seat) return 'unknown'
    if (thing) this.mention(id)
    const spot = thing ? this.standFor(thing) : this.approach(seat!)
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
    if (distance(this.position, goal) < 0.06) return undefined
    this.goal = goal
    this.walker.command('Walk', goal, backward)
    return yield* this.arrive()
  }

  private *arrive(): Task {
    this.walker.facing = undefined
    while (this.walker.mode !== 'Stay') yield
    this.goal = undefined
    const status = this.walker.status
    if (status === 'Arrived' || status === 'Beside you') {
      this.note = status
      return undefined
    }
    return troubles[status] ?? 'route'
  }

  /** Turn on the spot until the body faces a point or a heading. */
  private *turnTo(face: Point | number, within = 0.08): Task {
    this.walker.facing = face
    this.walker.ease = 0
    // A turn never takes longer than this, whatever the floor does under it.
    for (let left = 4; left > 0; left -= this.dt) {
      const wanted = typeof face === 'number' ? face : heading(this.position, face)
      if (Math.abs(delta(this.yaw, wanted)) < within) break
      yield
    }
    this.walker.ease = ease
    return undefined
  }

  private *wait(seconds: number): Task {
    for (let left = seconds; left > 0; left -= this.dt) yield
    return undefined
  }

  private *turn(side: 'left' | 'right' | 'around'): Task {
    yield* this.rise()
    // The avatar's own left, which is a growing yaw.
    const yaw = this.yaw + (side === 'around' ? Math.PI : side === 'left' ? Math.PI / 2 : -Math.PI / 2)
    this.gaze = this.ahead(yaw)
    yield* this.turnTo(yaw)
    this.note = 'Turned'
    // Hold the pose to be looked at, then come back to the visitor when either of them speaks.
    for (let left = 12; left > 0 && !this.frame.talking; left -= this.dt) yield
    this.gaze = undefined
    this.walker.facing = undefined
    return undefined
  }

  private *face(): Task {
    this.gaze = undefined
    if (this.posture !== 'stand') return undefined
    yield* this.turnTo(this.frame.viewer)
    this.walker.facing = undefined
    this.note = 'Facing you'
    return undefined
  }

  /** Half turned from a thing to the visitor, as a guide stands: an arm for one and the face for the other. */
  private open(at: Vec3): number {
    const to = heading(this.position, flat(at))
    const turn = delta(to, heading(this.position, this.frame.viewer))
    return to + Math.sign(turn) * Math.min(Math.abs(turn) / 2, 0.8)
  }

  private ahead(yaw: number): Vec3 {
    const p = step(this.position, yaw, 3)
    return [p.x, 1.5, p.z]
  }

  /** Look some way for a moment, with the head and eyes only. */
  private *glance(way: 'up' | 'down' | 'left' | 'right' | 'there'): Task {
    const { aim } = this.frame
    if (way === 'there' && !aim) return 'aim'
    const [x, , z] = this.ahead(this.yaw + (way === 'left' ? 1.1 : way === 'right' ? -1.1 : 0))
    const near = step(this.position, this.yaw, 1)
    this.gaze =
      way === 'there'
        ? [aim!.x, 0, aim!.z]
        : way === 'up'
          ? [x, 4.6, z]
          : way === 'down'
            ? [near.x, 0, near.z]
            : [x, 1.5, z]
    this.note = way === 'there' ? 'Looking there' : 'Looking ' + way
    yield* this.wait(2.8)
    this.gaze = undefined
    return undefined
  }

  /** From here on "it" is this. */
  private mention(id: string) {
    this.it = id
    this.forget = memory
    this.moved = false
  }

  private find(id: string) {
    return this.stage.things.find((thing) => thing.id === id)
  }

  /** The floor as a walk will find it. A person in the room stands on part of it. */
  private get ground(): Area {
    const { area, viewer } = this.frame
    return this.solid ? around(area, viewer, this.position) : area
  }

  /** Where to stand for a thing: the scene's own spot, or the best free floor around it. */
  standFor(thing: Thing): Point | undefined {
    const { viewer } = this.frame
    const area = this.ground
    if (thing.stand && free(thing.stand, area)) return thing.stand
    const centre = flat(thing.at)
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
    return spots
      .sort((a, b) => a.cost - b.cost)
      .find(({ spot }) => distance(this.position, spot) < 0.06 || route(this.position, spot, area).length > 0)
      ?.spot
  }

  private *go(id: string): Task {
    const seat = this.stage.seats.find((seat) => seat.id === id)
    if (seat) {
      const near = this.approach(seat)
      if (!near) return 'route'
      this.mention(id)
      const trouble = yield* this.walkTo(near)
      if (!trouble) this.note = 'At the ' + seat.label.toLowerCase()
      return trouble
    }
    const thing = this.find(id)
    if (!thing) return 'unknown'
    this.mention(id)
    yield* this.rise()
    const spot = this.standFor(thing)
    if (!spot) return 'route'
    const trouble = yield* this.walkTo(spot)
    if (trouble) return trouble
    this.gaze = thing.at
    yield* this.turnTo(flat(thing.at), 0.5)
    yield* this.wait(0.9)
    this.gaze = undefined
    this.walker.facing = undefined
    this.note = 'At the ' + thing.label.toLowerCase()
    return undefined
  }

  private *regard(id: string, pointing: boolean): Task {
    const thing = this.find(id) ?? this.stage.seats.find((seat) => seat.id === id)
    if (!thing) return 'unknown'
    this.mention(id)
    const at: Vec3 = 'at' in thing ? thing.at : [thing.x, thing.height, thing.z]
    this.gaze = at
    if (this.posture === 'stand')
      yield* pointing ? this.turnTo(this.open(at), 0.15) : this.turnTo(flat(at), 0.25)
    if (pointing) this.point = at
    this.note = (pointing ? 'Pointing at the ' : 'Looking at the ') + thing.label.toLowerCase()
    yield* this.wait(pointing ? 3 : 4.5)
    this.point = undefined
    this.gaze = undefined
    this.walker.facing = undefined
    return undefined
  }

  private *show(id: string, speak: boolean): Task {
    const thing = this.find(id)
    if (!thing) return yield* this.go(id)
    this.mention(id)
    yield* this.rise()
    const spot = this.standFor(thing)
    // A guide talks on the way over. Waiting for the walk to end would leave the visitor in silence.
    if (speak) this.onEvent({ type: 'say', line: thing.line ?? `This is the ${thing.label.toLowerCase()}.` })
    // Out of reach is still worth showing from here.
    if (spot) yield* this.walkTo(spot)
    this.gaze = thing.at
    yield* this.turnTo(this.open(thing.at), 0.15)
    this.point = thing.at
    this.note = 'Showing the ' + thing.label.toLowerCase()
    yield* this.wait(1.5)
    // The hand stays on the thing while the eyes come back to see whether it is being looked at.
    this.gaze = undefined
    yield* this.wait(1.7)
    this.point = undefined
    this.walker.facing = undefined
    this.visited.push(id)
    this.seen(id)
    return undefined
  }

  private seen(id: string) {
    if (!this.shown.includes(id)) this.shown.push(id)
  }

  private unseen() {
    return this.stage.things.filter((thing) => !this.shown.includes(thing.id))
  }

  /** A guide's round: everything here one after another, or only so many that have not been shown. */
  private *tour(stops?: number): Task {
    if (!stops) this.shown = []
    for (let left = stops ?? Infinity; left > 0 && this.unseen().length; left--) {
      const [next] = this.unseen().sort(
        (a, b) => distance(this.position, flat(a.at)) - distance(this.position, flat(b.at))
      )
      // The last one is said to the end, and a question on the way is answered, before moving on.
      while (this.frame.talking || this.patience > 0) yield
      yield* this.show(next.id, true)
      this.seen(next.id)
      yield* this.wait(0.7)
    }
    while (this.frame.talking) yield
    if (this.unseen().length) return undefined
    this.note = 'Tour finished'
    this.onEvent({ type: 'toured' })
    return undefined
  }

  /** Walk to a thing and lay a hand on it for a moment. */
  private *feelOf(id: string): Task {
    const thing = this.find(id)
    if (!thing) return 'unknown'
    this.mention(id)
    yield* this.rise()
    const spot = this.standFor(thing)
    if (!spot) return 'route'
    const trouble = yield* this.walkTo(spot)
    if (trouble) return trouble
    const hand = thing.use?.hand ?? thing.at
    this.gaze = hand
    yield* this.turnTo(flat(hand), 0.12)
    this.touch = hand
    this.note = 'At the ' + thing.label.toLowerCase()
    yield* this.wait(reach + 1.6)
    this.touch = undefined
    this.gaze = undefined
    this.walker.facing = undefined
    return undefined
  }

  /** Walk to a thing, put a hand on it, and start it or stop it. */
  private *use(id: string, on = !this.using.includes(id)): Task {
    const thing = this.find(id)
    if (!thing?.use) return 'unknown'
    this.mention(id)
    if (on === this.using.includes(id)) return 'already'
    yield* this.rise()
    const spot = this.standFor(thing)
    if (!spot) return 'route'
    if (on) this.onEvent({ type: 'say', line: thing.use.line })
    const trouble = yield* this.walkTo(spot)
    if (trouble) return trouble
    const hand = thing.use.hand ?? thing.at
    this.gaze = hand
    yield* this.turnTo(flat(hand), 0.12)
    this.touch = hand
    this.note = on ? thing.use.on : thing.use.off
    yield* this.wait(reach)
    this.using = on ? [...this.using, id] : this.using.filter((other) => other !== id)
    yield* this.wait(0.5)
    this.touch = undefined
    // A moment to watch it start.
    yield* this.wait(on ? 1.4 : 0.6)
    this.gaze = undefined
    this.walker.facing = undefined
    return undefined
  }

  private *there(): Task {
    const { aim, area } = this.frame
    if (!aim) return 'aim'
    // A hand is not a surveyor: a spot just inside a table means the floor beside it.
    const goal = nearestFree(aim, area, 0.5)
    if (!goal) return 'blocked'
    return yield* this.walkTo(goal)
  }

  /** Wander from one thing to the next, or about the floor when nothing here has a name. */
  private *explore(): Task {
    yield* this.rise()
    if (this.stage.things.length < 2) {
      this.walker.command('Explore')
      return undefined
    }
    this.visited = []
    for (;;) {
      const fresh = this.stage.things.filter((thing) => !this.visited.includes(thing.id))
      if (!fresh.length) {
        this.visited = this.visited.slice(-1)
        yield
        continue
      }
      const thing = fresh[Math.min(fresh.length - 1, Math.floor(this.random() * fresh.length))]
      this.visited.push(thing.id)
      const spot = this.standFor(thing)
      if (!spot || (yield* this.walkTo(spot))) {
        yield* this.wait(0.8)
        continue
      }
      this.gaze = thing.at
      yield* this.turnTo(flat(thing.at), 0.3)
      this.note = 'Looking at the ' + thing.label.toLowerCase()
      yield* this.wait(3 + this.random() * 2)
      this.gaze = undefined
      this.walker.facing = undefined
      yield* this.wait(1.5 + this.random() * 2)
      // Never wander off in the middle of a sentence, or before an answer.
      while (this.frame.talking || this.patience > 0) yield
    }
  }

  private *home(): Task {
    this.onEvent({ type: 'home' })
    const trouble = yield* this.walkTo(this.stage.start)
    if (trouble) return trouble
    yield* this.turnTo(this.stage.start.yaw, 0.12)
    this.walker.facing = undefined
    this.note = 'Back at the start'
    return undefined
  }

  /** Step back first when a dance would be in the visitor's face. */
  private *makeRoom(metres: number): Task {
    const { area, viewer } = this.frame
    const short = metres - distance(viewer, this.position)
    if (short < 0.15) return undefined
    const out = heading(viewer, this.position)
    const goal = shorter(short)
      .map((length) => step(this.position, out, length))
      .find((point) => clear(this.position, point, area))
    if (goal) yield* this.walkTo(goal, true)
    return undefined
  }

  private *act(move?: Move): Task {
    if (!move) return 'unknown'
    if (wholeBody.includes(move)) {
      this.walker.stop('Staying here')
      yield* this.rise()
      yield* this.makeRoom(room[move] ?? 0)
    }
    this.last = move
    if (move === 'spin') {
      // All the way round on the spot, ending where it began.
      const from = this.yaw
      const seconds = 1.7
      for (let t = 0; t < seconds; t += this.dt) {
        const k = Math.min(1, t / seconds)
        this.hands = true
        this.walker.yaw = from + Math.PI * 2 * (k * k * (3 - 2 * k))
        yield
      }
      this.walker.yaw = from
      this.hands = false
      return undefined
    }
    this.perform(move)
    yield* this.wait(0.4)
    return undefined
  }

  // ── Sitting ──────────────────────────────────────────────────────────────

  /** Feet stand here to sit down: the clip carries the hips back from it onto the seat. */
  private dock(seat: Seat): Point {
    return step(seat, seat.yaw, seatDepth)
  }

  /** Free floor in front of a seat, from which the last steps are taken backwards. */
  approach(seat: Seat): Point | undefined {
    const dock = this.dock(seat)
    const area = this.ground
    for (const ahead of [0.2, 0.3, 0.42, 0.55])
      for (const off of [0, 0.35, -0.35, 0.7, -0.7]) {
        const spot = step(dock, seat.yaw + off, ahead)
        if (!free(spot, area)) continue
        if (distance(this.position, spot) < 0.06 || route(this.position, spot, area).length) return spot
      }
    return undefined
  }

  /** Move in a straight line whatever the floor says, for the last half metre to a seat. */
  private *glide(goal: Point, speed: number): Task {
    this.hands = true
    while (distance(this.position, goal) > 0.01) {
      const way = heading(this.position, goal)
      const stride = Math.min(distance(this.position, goal), speed * this.dt)
      this.walker.position = step(this.position, way, stride)
      this.walker.travelled += Math.cos(delta(this.yaw, way)) < 0 ? -stride : stride
      this.walker.speed = speed
      yield
    }
    this.walker.speed = 0
    return undefined
  }

  private *swivel(yaw: number, rate = 2.4): Task {
    this.hands = true
    while (Math.abs(delta(this.yaw, yaw)) > 0.01) {
      const turn = delta(this.yaw, yaw)
      this.walker.yaw += Math.sign(turn) * Math.min(Math.abs(turn), rate * this.dt)
      yield
    }
    return undefined
  }

  private *sit(id?: string): Task {
    if ((this.posture === 'sitting' || this.posture === 'seated') && (!id || this.seat?.id === id))
      return undefined
    yield* this.rise()
    const seats = this.stage.seats
      .filter((seat) => !id || seat.id === id)
      .map((seat) => ({ seat, near: this.approach(seat) }))
      .filter((option): option is { seat: Seat; near: Point } => !!option.near)
      .sort((a, b) => distance(this.position, a.near) - distance(this.position, b.near))
    if (!seats.length) return id || !this.stage.seats.length ? 'seat' : 'route'
    const { seat, near } = seats[0]
    this.mention(seat.id)
    const trouble = yield* this.walkTo(near)
    if (trouble) return trouble
    this.walker.stop('Sitting down')
    yield* this.swivel(seat.yaw)
    yield* this.glide(this.dock(seat), 0.5)
    this.seat = seat
    this.lift = Math.max(-0.12, Math.min(0.12, seat.height - clipSeatHeight))
    this.posture = 'sitting'
    this.progress = 0
    // `advance` carries the posture on, so a stop here still lands on the seat rather than in mid-air.
    while (this.posture === 'sitting') yield
    this.note = 'Seated'
    return undefined
  }

  private *stand(): Task {
    if (this.posture === 'stand') return undefined
    yield* this.rise()
    this.note = 'Standing'
    return undefined
  }

  /** Get up from a seat and step clear of it. Nothing to do when already on both feet. */
  private *rise(): Task {
    if (this.posture === 'stand') return undefined
    const { seat } = this
    while (this.posture === 'sitting') yield
    if (this.posture === 'seated') {
      this.posture = 'rising'
      this.progress = 0
    }
    while (this.posture === 'rising') yield
    if (seat) {
      const near = this.approachFrom(seat)
      if (near) yield* this.glide(near, 0.6)
    }
    this.hands = false
    return undefined
  }

  /** The free spot in front of a seat being left. No route can start from the seat itself. */
  private approachFrom(seat: Seat): Point | undefined {
    const dock = this.dock(seat)
    for (const ahead of [0.2, 0.3, 0.42, 0.55, 0.7])
      for (const off of [0, 0.35, -0.35, 0.7, -0.7]) {
        const spot = step(dock, seat.yaw + off, ahead)
        if (free(spot, this.frame.area)) return spot
      }
    return nearestFree(dock, this.frame.area, 1.2)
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
    this.frame = { ...frame, area }
    const yaw = this.yaw
    this.advance(dt)

    if (this.task) {
      const { done, value } = this.task.next()
      if (done) {
        const action = this.current
        this.task = undefined
        this.hands = this.posture !== 'stand'
        if (action && value) this.refuse(action, value)
        else if (action) this.onEvent({ type: 'done', action })
        if (action && !['turn', 'stay', 'look', 'glance'].includes(action.do)) this.attend()
        // `refuse` empties the list, and an event may have replaced it.
        if (!this.task) this.next()
      }
    }
    const idle = !this.task && !this.steering && this.posture === 'stand' && this.walker.mode === 'Stay'
    if (idle && !this.solid) {
      this.attending = Math.max(0, this.attending - dt)
      const turning = this.attending > 0 && this.attending <= attention
      this.walker.facing = turning ? undefined : this.yaw
    } else if (idle) this.walker.facing = undefined
    // With no order and no floor there is nothing to walk on, and nothing to complain about either.
    if (!this.hands && this.posture === 'stand' && !this.steering && area.bounds.length)
      this.walker.tick(dt, area, frame.viewer, frame.look)

    const turned = delta(yaw, this.yaw)
    this.turning = dt > 0 ? turned / dt : 0
    if (this.walker.speed < 0.08) this.turned += turned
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
    if (!director.approach(seat)) problems.push(`${seat.id} has no clear floor in front of it`)
    if (seat.height < clipSeatHeight - 0.12 || seat.height > clipSeatHeight + 0.12)
      problems.push(`${seat.id} is ${seat.height} m high`)
  }
  return problems
}

/** The clearance a passage needs, for a scene builder: two body radii and a little. */
export const passage = radius * 2 + 0.06
