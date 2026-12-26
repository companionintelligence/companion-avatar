import { FEELINGS, MOVES, inSentence, type Move, type Stage } from '@ci-avatar/engine/walk'
import { characterName, type Character } from '../../services/characters'
import { commandsFor, type StageCommand } from '../../services/stage'
import { SCENES, type SceneSpec } from '../scene/environment/scenes'
import type { Section } from './galleryState'

/**
 * What the gallery shows, read from what the app has: a new scene, person or move appears here by itself. Nothing in
 * this file may import three.js.
 */

export const titleOf = ({ title, label }: Pick<SceneSpec, 'title' | 'label'>) => title ?? label

/** Omitting the section opens the whole room. Back returns to the gallery. */
export const addressOf = ({ id }: Pick<SceneSpec, 'id'>, section?: Section) =>
  section ? `?env=${id}&gallery=${section}` : `?env=${id}`

/** Gestures the page has no button for, and how to ask for each. */
const quiet: Partial<Record<Move, readonly [label: string, say: string]>> = {
  nod: ['Nod', 'Nod your head'],
  shake: ['Shake head', 'Shake your head'],
  text: ['Check phone', 'Check your phone'],
  knock: ['Knock', 'Knock on the door']
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

const gesture = (move: Move): StageCommand => {
  const [label, say] = quiet[move] ?? [capital(move), move]
  return { id: move, label, say, actions: [{ do: 'perform', move }] }
}

/** The looks the face can be asked for. */
export const FACES: readonly StageCommand[] = FEELINGS.map((feeling) => ({
  id: feeling,
  label: capital(feeling),
  say: `Look ${feeling}`,
  actions: [{ do: 'feel', feeling }]
}))

export interface MoveGroup {
  title: string
  moves: StageCommand[]
}

/** Every gesture, what takes the visitor's hand too, and every order that makes sense right now. */
export function movesFor(
  stage: Pick<Stage, 'things' | 'seats'>,
  status: Parameters<typeof commandsFor>[1]
): { gestures: StageCommand[]; together: StageCommand[]; orders: MoveGroup[] } {
  const { walk, show, gestures: hands } = commandsFor(stage, status)
  const gestures = hands.filter(({ actions }) => actions[0].do === 'perform')
  const known = new Set(gestures.map(({ id }) => id))
  const uses = show.filter(({ actions }) => actions[0].do === 'use')
  return {
    gestures: [...gestures, ...MOVES.filter((move) => !known.has(move)).map(gesture)],
    together: hands.filter((command) => !gestures.includes(command)),
    orders: [
      { title: 'Walking and sitting', moves: walk },
      { title: 'What is here', moves: show.filter((command) => !uses.includes(command)) },
      { title: 'Start and stop', moves: uses }
    ].filter(({ moves }) => moves.length)
  }
}

/** What one of the cast says to let their voice be heard: the welcome to their own scene, or who they are. */
export function lineOf({ source, name, about }: Character): string {
  const welcome = SCENES.find(({ host }) => host === source)?.guide?.hello
  return welcome?.replaceAll('{name}', name) ?? `Hello, I’m ${name}, ${about}.`
}

export interface Phrases {
  title: string
  phrases: string[]
}

const long =
  'I have been thinking all day about what to ask you, and I wrote down a list, and then I lost the list, so now I am ' +
  'just going to keep typing until something comes back to me, which it has not, but thank you for listening all the ' +
  'same.'

/**
 * Whether anything can be asked here. A scene's host keeps to the script of their scene until a model is connected,
 * and of the small talk has an answer only to the first group.
 */
export const talksFreely = ({ scripted, scene }: { scripted: boolean; scene: Pick<SceneSpec, 'guide'> }) =>
  !scripted || !scene.guide

export const SMALL_TALK: readonly Phrases[] = [
  {
    title: 'Small talk',
    phrases: ['Hello!', 'How are you today?', 'What can you do?', 'Tell me a joke', 'Thank you', 'Goodbye']
  },
  {
    title: 'Riddles and questions',
    phrases: [
      'Who are you?',
      'Ask me a riddle',
      'Say a tongue twister',
      'What is your favourite colour?',
      'Is this private?'
    ]
  },
  {
    title: 'Warm and cold words',
    phrases: [
      'I love you',
      'You look wonderful',
      'I feel sad today',
      'Are you angry with me?',
      'You are useless'
    ]
  },
  {
    title: 'Long and short answers',
    phrases: [
      'Answer in one word',
      'Tell me a story',
      'Count to ten',
      'What day is it?',
      'What time is it?',
      'What can I do in augmented reality?'
    ]
  },
  {
    title: 'Awkward ones',
    phrases: [
      '…',
      'asdfghjkl',
      'WHY ARE YOU JUST STANDING THERE',
      '¿Hablas español?',
      'Bonjour',
      'Follow me on social media',
      'Come here. Actually, no.',
      long
    ]
  }
]

/** Phrases that show what can be asked in a scene, in its own words. */
export function ordersFor({ stage }: Pick<SceneSpec, 'stage'>): Phrases[] {
  const things = stage.things.map(({ label }) => inSentence(label))
  const [first, second = first] = things
  const used = stage.things.flatMap(({ use }) => (use ? [use.on, use.off] : []))
  const seats = stage.seats.map(({ label }) => inSentence(label))
  return [
    {
      title: 'Walking',
      phrases: [
        'Come here',
        'Follow me',
        'Take two steps back',
        'Go to my left',
        // Among furniture there is no way all round the visitor.
        first ? 'Walk up and down' : 'Walk around me',
        'Have a look around',
        'Walk a little faster',
        'Come here, then turn around',
        'Go back to your place'
      ]
    },
    {
      title: 'Showing',
      phrases: first
        ? [
            ...(second === first ? [] : ['Give me a tour']),
            ...things.slice(0, 4).map((thing) => `Show me the ${thing}`),
            `Tell me about the ${first}`,
            `Walk over to the ${second}`,
            `Point at the ${first}`
          ]
        : []
    },
    { title: 'Starting and stopping', phrases: used },
    {
      title: 'Sitting',
      phrases: seats.length ? ['Have a seat', ...seats.map((seat) => `Sit on the ${seat}`), 'Stand up'] : []
    },
    {
      title: 'Gestures',
      phrases: [
        'Give me a wave',
        'Show me your dance moves',
        'Can you clap your hands?',
        'Give us a twirl',
        'Come here and take a bow',
        'Jump for joy',
        'Tell me a secret',
        'Do finger guns',
        'Stop'
      ]
    },
    { title: 'Feelings', phrases: ['Smile', ...FACES.slice(1).map(({ say }) => say)] }
  ].filter(({ phrases }) => phrases.length)
}

/** What a scene's host has an answer for. */
export function questionsFor({ guide, host }: Pick<SceneSpec, 'guide' | 'host'>): Phrases[] {
  if (!guide) return []
  return [
    {
      title: `Questions for ${characterName(host) ?? 'your guide'}`,
      phrases: ['Who are you?', ...guide.asks.map(({ ask }) => ask)]
    }
  ]
}
