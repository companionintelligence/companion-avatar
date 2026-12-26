import { createSimpleStore } from '@hexafield/simple-store'
import {
  Director,
  emptyStage,
  hear,
  isStop,
  type Action,
  type Area,
  type Stage,
  type StageEvent
} from '@ci-avatar/engine/walk'
import { unplaced } from './realRoom'

/**
 * Where the avatar is and what it has been asked to do, shared by everything that can ask: speech, the
 * chat field, buttons, a tap on the floor, arrow keys and a headset. The scene moves the director on each
 * frame; anything outside a scene only gives it orders and reads the store.
 */

/** What an interface shows about the walk. It changes a few times in an order, never every frame. */
export interface StageStatus {
  /** Whether a scene is moving the director. Without one an order would never be carried out. */
  ready: boolean
  /** In a few words, what the avatar is doing. */
  text: string
  /** Whether it is on its way somewhere or busy with something. */
  busy: boolean
  /** Whether it is in the middle of a gesture it was asked for. A stop ends that, too. */
  gesturing: boolean
  seated: boolean
  following: boolean
  /** The avatar's size against life. */
  size: number
  /** Whether the avatar is away from its place, so "go back" means something. */
  away: boolean
  /** Whether a walk was cut short that "keep going" would take up again. */
  paused: boolean
  /** The ids of the things that are on: a record playing, a stove lit. */
  placements?: ReadonlyMap<string, string>
  carrying?: string
  using: readonly string[]
}

const atRest: StageStatus = {
  ready: false,
  text: 'Ready',
  busy: false,
  gesturing: false,
  seated: false,
  following: false,
  size: 1,
  away: false,
  paused: false,
  placements: undefined,
  carrying: undefined,
  using: []
}

export const StageState = createSimpleStore<StageStatus>({ ...atRest })

type Listener = (event: StageEvent) => void
const listeners = new Set<Listener>()

/** Hear what the avatar is told to do besides walking: gestures, lines, a change of size. */
export function onStageEvent(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

const tell = (event: StageEvent) => {
  for (const listener of [...listeners]) listener(event)
}

const smallest = 0.5
const largest = 1.6
const atLimit = { bigger: 'largest', smaller: 'smallest', life: 'already' } as const
/** Whether the visitor has just asked for more, and the room may be too low for it. */
let growing = false

/** Say so when a change of size that was asked for changes nothing. */
function resize(asked: keyof typeof atLimit) {
  const { size } = StageState.get()
  const next = asked === 'life' ? 1 : size + (asked === 'bigger' ? 0.2 : -0.2)
  const fit = Math.round(Math.min(largest, Math.max(smallest, next)) * 100) / 100
  growing = asked === 'bigger'
  if (fit === size) tell({ type: 'refused', action: { do: 'size', size: asked }, trouble: atLimit[asked] })
  else setStageStatus({ size: fit })
}

/** Keep to a size that the room is high enough for, and give back what has come of it. */
export function fitUnder(most: number): number {
  const size = Math.min(StageState.get().size, Math.floor(most * 100) / 100)
  setStageStatus({ size })
  if (growing && size * sight.life < sight.size + 1e-3)
    tell({ type: 'refused', action: { do: 'size', size: 'bigger' }, trouble: 'largest' })
  growing = false
  return size
}

export const director = new Director(emptyStage, {
  onEvent(event) {
    if (event.type === 'size') resize(event.size)
    tell(event)
  }
})

/** Publish what changed. The scene calls this every frame, so an unchanged status must cost nothing. */
export function setStageStatus(change: Partial<StageStatus>): void {
  const now = StageState.get() as StageStatus
  const keys = Object.keys(change) as (keyof StageStatus)[]
  if (keys.every((key) => now[key] === change[key])) return
  StageState.set({ ...now, ...change })
}

let awaited = false
/** What the avatar was asked for before it was there. */
let early: readonly Action[] | undefined

/** Whether an avatar is on its way. It can be asked for things already, and `begin` does them once it is there. */
export function awaitAvatar(coming: boolean): void {
  awaited = coming
}

/** A new scene: the avatar stands at its start. */
export function enterStage(stage: Stage): void {
  // A spot that was pointed at in another place means nothing here.
  if (stage !== director.stage) aim = undefined
  director.enter(stage)
  growing = false
  setStageStatus({ ...atRest, ready: StageState.get().ready, size: StageState.get().size })
}

/** The scene has gone, or could not be drawn. */
export function leaveStage(): void {
  director.enter(emptyStage)
  sensed = early = undefined
  setStageStatus({ ...atRest })
}

let sensed: Area | undefined
/** Real floor seen by a headset or a phone, used in place of the scene's own until it is cleared. */
export function setSensedFloor(area: Area | undefined): void {
  sensed = area
}
export const sensedFloor = () => sensed

interface Place {
  x: number
  y: number
  z: number
}

/**
 * What the scene and the avatar in it tell each other every frame, in plain numbers for that reason: where the
 * visitor's eyes are, metres in the scene's own frame; the size the avatar is drawn at, and at life size; whether
 * a gesture has its hands; and the palm it is holding out to the visitor.
 */
export const sight = {
  visitor: { x: 0, y: 1.6, z: 1.8 } as Place,
  size: 1,
  life: 1,
  gesturing: false,
  grip: undefined as Place | undefined,
  palm: undefined as Place | undefined
}

/** Steering by hand, in the visitor's own view, each from -1 to 1: arrow keys or a thumbstick. */
export const stick = { right: 0, forward: 0 }

let aim: { x: number; z: number } | undefined
/** The last floor point the visitor pointed at, which "over there" means. */
export function aimAt(point: { x: number; z: number } | undefined): void {
  aim = point
}
export const aimed = () => aim

/** Give an order from a button, a key or a tap. False when no scene can carry it out. */
export function direct(actions: Action | readonly Action[]): boolean {
  if (!StageState.get().ready) return false
  director.order(actions)
  return true
}

/**
 * The first thing an avatar does when it can be seen: what it was asked for meanwhile, or a wave. False when no scene
 * can carry it out.
 */
export function begin(): boolean {
  if (!director.busy && !direct(early ?? { do: 'perform', move: 'wave' })) return false
  early = undefined
  return true
}

/** Orders a sentence held, and what is left of it for the conversation. */
export interface Heard {
  actions: Action[]
  question: string
}

/** Whether the visitor said to stop, wait or be quiet, and nothing else. That is of no use a moment later. */
export function asksToStop(text: string, name?: string): boolean {
  const { actions, question } = hear(text, director.vocabulary(name))
  return !question && actions.length > 0 && actions.every(isStop)
}

/**
 * Carry out the orders in something the visitor said or typed. Undefined when there were none, so the
 * words are only conversation. Give it what the visitor has finished saying, and nothing else: a reply or
 * a half-heard sentence must never move the avatar.
 */
export function takeOrders(text: string, name?: string): Heard | undefined {
  const { ready } = StageState.get()
  if (!ready && !awaited) return undefined
  const { actions, question } = hear(text, director.vocabulary(name))
  if (ready) {
    director.order(actions)
    // The reply engine answers what is left. The avatar turns to whoever is asking, and a tour waits for the answer.
    if (question) director.listen()
  } else if (actions.length) early = unplaced() || actions.every(isStop) ? undefined : actions
  return actions.length ? { actions, question } : undefined
}
