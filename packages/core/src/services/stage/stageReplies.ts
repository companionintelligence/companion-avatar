import {
  beside,
  distance,
  inSentence,
  isStop,
  type Action,
  type Stage,
  type Trouble
} from '@ci-avatar/engine/walk'
import { unplaced } from './realRoom'
import { director, sight, StageState } from './stageService'

/**
 * What the avatar says about its own movements. The lines are fixed, so they can be recorded, and short,
 * because the visitor is watching the answer happen. A stop gets no words at all: silence is the answer.
 */

type Heading =
  | 'follow'
  | 'come'
  | 'closer'
  | 'front'
  | 'behind'
  | 'back'
  | 'aside'
  | 'ahead'
  | 'side'
  | 'round'
  | 'orbit'
  | 'explore'
  | 'stroll'
  | 'go'
  | 'there'
  | 'touch'
  | 'tour'
  | 'resume'
  | 'use'
  | 'sit'
  | 'stand'
  | 'home'
  | 'stay'
  | 'wait'
  | 'pace'

export const ACKNOWLEDGEMENTS: Record<Heading, readonly string[]> = {
  follow: ['Lead the way.', 'I’m right with you.'],
  come: ['Coming.', 'On my way.'],
  closer: ['Of course.', 'A little closer, then.'],
  front: ['Coming.', 'On my way.'],
  behind: ['Right behind you.', 'On my way.'],
  back: ['Sure, a little more room.', 'Of course.'],
  aside: ['Sorry, I’ll move.', 'After you.'],
  ahead: ['On my way.', 'Of course.'],
  side: ['On my way.', 'Of course.'],
  round: ['Of course.', 'Once around, then.'],
  orbit: ['Of course.', 'Once around, then.'],
  explore: ['I’ll have a look around.', 'Good idea. I’ll stretch my legs.'],
  stroll: ['I’ll stretch my legs.', 'Of course.'],
  go: ['On my way.', 'Of course.'],
  there: ['On my way.', 'Of course.'],
  touch: ['Of course.', 'Right away.'],
  tour: ['Come along, I’ll show you around.', 'With pleasure. Follow me.'],
  resume: ['Now, where were we?', 'Of course.'],
  use: ['Right away.', 'Of course.'],
  sit: ['Don’t mind if I do.', 'Good idea.'],
  stand: ['Up I get.', 'Ready when you are.'],
  home: ['Back to where we started.', 'On my way.'],
  stay: ['I’ll wait here.', 'Staying right here.'],
  wait: ['Of course.', 'Sure.'],
  pace: ['Sure.', 'Of course.']
}

/** From an orb that is asked for arms or a face. It flares up instead. No host is one, so this is not recorded. */
export const GLOWS = [
  'I’m only a light, with no arms and no face. This is me glowing.',
  'No arms and no face, I’m afraid. I glow instead.'
] as const

/** At the end of a tour, so the visitor knows that was all of it. */
export const TOURED = 'That’s everything here. Ask me about anything you’d like to see again.'

/** For the one gesture that needs words: leaning over with a hand by the mouth. */
export const SECRETS = ['I rehearse my wave when you’re not looking.', 'I still can’t whistle.'] as const

export const REFUSALS: Record<Trouble, readonly string[]> = {
  route: ['I can’t find a way over there.', 'Something is in the way.'],
  blocked: ['That spot is taken.', 'I can’t stand there.'],
  floor: ['I need to see more of the floor first.'],
  aim: ['Point at the floor first, then ask me again.'],
  seat: ['There’s nowhere to sit here.'],
  space: ['I’m out of room this way.', 'There’s no more room that way.'],
  near: ['This is as close as I can get.'],
  already: ['That’s done already.'],
  largest: ['This is as big as I get.'],
  smallest: ['This is as small as I get.'],
  carry: ['That stays in place. I can show you where it is.'],
  occupied: ['There’s something there already. Try another spot.'],
  handsFull: ['Let me put this down first. Where should it go?'],
  unknown: ['I’m not sure what you mean.']
}

/** To an order that comes before the avatar does. It is carried out then. */
export const COMING = ['One moment, I’m on my way.', 'I’ll be right there.'] as const

/** To one in the visitor's own room, where the avatar has no place yet. */
export const UNPLACED = 'Show me where to stand first.'

const turns = new Map<string, number>()
/** One line of a set, never the same one twice running. */
function next(key: string, lines: readonly string[]): string {
  const at = turns.get(key) ?? 0
  turns.set(key, at + 1)
  return lines[at % lines.length]
}

/** The answer when nothing is left to do. "Coming." would be strange from somebody beside you. */
function settled(action: Action): string | undefined {
  const { seated, away } = StageState.get()
  const near = !seated && distance(director.position, sight.visitor) <= beside
  if (action.do === 'come' && near) return 'I’m right with you.'
  if (action.do === 'sit' && seated && !action.on && !action.by && !action.across)
    return 'That’s done already.'
  if ((action.do === 'stand' && !seated) || (action.do === 'home' && !away)) return 'Ready when you are.'
  return undefined
}

/** What is whispered while the avatar leans over. */
export const secret = () => next('whisper', SECRETS)

const takesABody = (action: Action) =>
  ['feel', 'hand', 'surprise'].includes(action.do) || (action.do === 'perform' && action.move !== 'whisper')

/**
 * Something to say as an order starts. Nothing for gestures and turns, which answer for themselves, unless the avatar
 * is an `orb` and has nothing to make a gesture with.
 */
export function acknowledge(actions: readonly Action[], orb = false): string | undefined {
  if (orb && actions.length && actions.every(takesABody)) return next('glow', GLOWS)
  // A thing being shown has its own line, said as the walk to it starts.
  const speaks = (action: Action) =>
    ['show', 'help'].includes(action.do) || (action.do === 'tour' && !!action.stops)
  const told = actions.filter((action) => speaks(action) || action.do in ACKNOWLEDGEMENTS)
  // "Wait, come back" is answered by the coming, and "stand up and follow me" by the following if it stands.
  const first = told.find((action) => action.do !== 'stay' && !settled(action)) ?? told[0]
  if (!first || speaks(first)) return undefined
  return settled(first) ?? next(first.do, ACKNOWLEDGEMENTS[first.do as Heading])
}

/** To orders that have to wait until the avatar is there. A stop gets no words then either. */
export const putOff = (actions: readonly Action[]): string | undefined =>
  actions.every(isStop) ? undefined : unplaced() ? UNPLACED : next('coming', COMING)

export const refuse = (trouble: Trouble) => next('no ' + trouble, REFUSALS[trouble])

/** "The stove, the herbs or the jars", with `join` before the last one. */
export const list = (words: readonly string[], join: string) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${join} ${words.at(-1)}`

/** What can be asked for here, in the avatar's own words. */
export function helpLine({ things, seats }: Pick<Stage, 'things' | 'seats'>): string {
  const places = things.slice(0, 3).map(({ label }) => 'the ' + inSentence(label))
  const tasks = things.flatMap(({ use }) => (use ? [use.on[0].toLowerCase() + use.on.slice(1)] : []))
  const orders = ['come closer', 'take two steps back', 'follow you', 'wave']
  if (seats.length) orders.splice(3, 0, 'have a seat')
  if (things.length > 1) orders.push('give you a tour')
  return [
    `Ask me to ${list(orders, 'or')}.`,
    places.length ? `I can show you ${list(places, 'or')}.` : 'I can walk to any clear spot you choose.',
    ...(tasks.length ? [`I could ${list(tasks.slice(0, 2), 'or')}, too.`] : []),
    'Say stop at any time.'
  ].join(' ')
}

/** A line as the voice takes it, one sentence at a time, which is also how lines are recorded. */
export const sentencesOf = (line: string): string[] =>
  (line.match(/[^.!?]+[.!?]+["”’)]*|[^.!?]+$/g) ?? []).map((sentence) => sentence.trim()).filter(Boolean)

/** Every sentence the avatar can say about moving, for the recordings and for a test of them. */
export const movementSentences = (): string[] => [
  ...new Set(
    [...Object.values(ACKNOWLEDGEMENTS), ...Object.values(REFUSALS), COMING, UNPLACED, SECRETS, TOURED]
      .flat()
      .flatMap(sentencesOf)
  )
]
