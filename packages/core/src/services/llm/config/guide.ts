import { inSentence, type Stage } from '@ci-avatar/engine/walk'
import type { SceneSpec } from '../../../components/scene/environment/scenes'
import type { SceneGuide } from '../../../components/scene/environment/scenes/sceneSpec'
import { characterFor, characterName } from '../../characters'
import type { EmotionType } from '../../emote/emoteTypes'
import { helpLine, list, SECRETS, sentencesOf } from '../../stage/stageReplies'
import { director, onStageEvent } from '../../stage/stageService'
import { findGroup, plain, sayings } from './scriptedReply'
import { smallTalk, type Kind } from './smallTalk'

/** Several words, such as "Violet Orb", describe an avatar and are no name to give. */
const givenName = (name: string | undefined) => (name?.includes(' ') ? undefined : name)

/** A script calls its speaker {name}, because any avatar can be picked to host any scene. */
const named = (line: string, name: string | undefined) =>
  line.replaceAll('{name}', givenName(name) ?? 'your guide')

interface Reply {
  line: string
  emotion?: EmotionType
}

interface Answer extends Reply {
  words: readonly string[]
}

/** What a host says to small talk that their own script has no topic for, in sentences that every host has recorded. */
const manners: Partial<Record<Kind, Reply>> = {
  how: { line: 'Ready when you are.', emotion: 'happy' },
  thanks: { line: 'With pleasure.', emotion: 'happy' },
  bye: { line: 'I’ll wait here.', emotion: 'happy' },
  no: { line: 'Ready when you are.' },
  sing: { line: SECRETS[1], emotion: 'happy' },
  sad: { line: 'I’m sorry, that sounds very hard. Staying right here.', emotion: 'sad' }
}

const singular = (text: string) => plain(text).replace(/(\w{3})s\b/g, '$1')

/**
 * The answer a question names. The longest phrase wins, so "second tape bank" is not taken for the tapes. Only when
 * there is none may a plural differ, so "those copper pans" asks about the pan.
 */
function about(question: string, answers: readonly Answer[]): Answer | undefined {
  for (const form of [plain, singular]) {
    const asked = ` ${form(question)} `
    let best: Answer | undefined
    let longest = 0
    for (const answer of answers)
      for (const phrase of answer.words.map(form))
        if (phrase.length > longest && asked.includes(` ${phrase} `))
          [best, longest] = [answer, phrase.length]
    if (best) return best
  }
  return undefined
}

const thingsToTell = ({ things }: Pick<Stage, 'things'>): Answer[] =>
  things.flatMap(({ words, line }) => (line ? [{ words, line }] : []))

/** What can be shown and started here, out of the middle of the help. */
const offer = (stage: Stage) => sentencesOf(helpLine(stage)).slice(1, -1).join(' ')

/** The kind of small talk that a message is from end to end. "Good morning! How are you?" asks how they are. */
function chatter(message: string, name?: string): Kind | undefined {
  let kind: Kind | undefined
  for (const said of sayings(message)) {
    kind = said === name ? 'hello' : findGroup(said, smallTalk, name, 0)?.kind
    if (!kind) return undefined
  }
  return kind
}

/**
 * The line said last, here or by the avatar as it moves. "Pardon?" brings it back, "yes" goes on from it, and a second
 * question running that has no answer gets an offer.
 */
let last = ''
/** The last line about a thing, and the stage it was said on. */
let told: { line: string; on: Stage } | undefined
onStageEvent((event) => {
  if (event.type === 'say') told = { line: (last = event.line), on: director.stage }
  else if (event.type === 'help') last = helpLine(director.stage)
})

/** Keeps a line that is not from a host's own script. "Pardon?" asks for that one too. */
export const rememberLine = (line: string): void => {
  last = line
}

/**
 * What the avatar told the visitor last as it showed or started something here. "How old is it?" asks about that. Each
 * telling is an object of its own, also when it is the same line again.
 */
export const toldHere = () => (told?.on === director.stage ? told : undefined)

/** A host's answer, about the scene or about themselves. */
function hostReply(stage: Stage, guide: SceneGuide, question: string, name?: string): Reply {
  const answers = [...thingsToTell(stage), ...guide.topics]
  // "Can you hear me?" is small talk, and not about what there is to hear in a machine room.
  const talk = chatter(question, name)
  const told = talk ? undefined : about(question, answers)
  if (told) return told

  const kind = talk ?? findGroup(question, smallTalk, name)?.kind
  const topic = (id?: string) => guide.topics.find((one) => one.id === id)
  const own = topic(kind) ?? (kind && manners[kind])
  if (own) return own
  const honest = topic('real') ?? { line: guide.otherwise }
  switch (kind) {
    case 'hello':
    case 'who':
      // The greeting says who and where they are, so what is asked after it gets another answer.
      if (last !== guide.hello) return { line: guide.hello }
      return kind === 'who' ? honest : { line: offer(stage) }
    case 'real':
      return honest
    case 'help':
      return { line: helpLine(stage) }
    case 'yes': {
      const offers = guide.asks.map(({ ask }) => about(ask, answers)?.line)
      return { line: offers[offers.indexOf(last) + 1] ?? helpLine(stage) }
    }
    case 'again':
      return { line: last || guide.hello }
    case 'joke':
      return { line: SECRETS.find((line) => line !== last)!, emotion: 'happy' }
    default:
      return { line: last === guide.otherwise ? offer(stage) : guide.otherwise }
  }
}

/**
 * What is said in a scene when no model is connected: about the thing or topic the question names, about the host, or
 * that the replies are scripted. Without a host, only the things have something to say. `speaker` is whoever is in the
 * scene, by name.
 */
export function guideReply(
  { stage, guide, host }: Pick<SceneSpec, 'stage' | 'guide' | 'host'>,
  question: string,
  speaker = characterName(host)
): { response: string; emotion?: EmotionType } | undefined {
  const reply = guide
    ? hostReply(stage, guide, question, speaker?.toLowerCase())
    : about(question, thingsToTell(stage))
  if (!reply) return undefined
  last = reply.line
  return { response: named(reply.line, speaker), emotion: reply.emotion }
}

/** Every sentence a host can say in their scene without a model, for the recordings and the tests of them. */
export const guideSentences = ({
  stage,
  guide,
  host
}: Pick<SceneSpec, 'stage' | 'guide' | 'host'>): string[] => [
  ...new Set(
    [
      ...stage.things.flatMap(({ line, use }) => [line ?? '', use?.line ?? '']),
      ...(guide
        ? [
            guide.hello,
            ...[...guide.topics, ...Object.values(manners)].map(({ line }) => line),
            guide.otherwise
          ]
        : []),
      helpLine(stage)
    ].flatMap((line) => sentencesOf(named(line, characterName(host))))
  )
]

/** What a model is told that a visitor sees: in the words of the scene's script, or else by the names of the things. */
function setting({ stage, guide }: Pick<SceneSpec, 'stage' | 'guide'>): string | undefined {
  const things = stage.things.map(({ label }) => 'the ' + inSentence(label))
  const description =
    guide?.setting ?? (things.length ? `The visitor can see ${list(things, 'and')}.` : undefined)
  const loose = stage.things.filter((t) => t.portable).map((t) => inSentence(t.label))
  const spots = stage.things.flatMap((t) => (t.slot ? [inSentence(t.slot.label)] : []))
  if (!loose.length || !spots.length) return description
  return `${description} Visitors may ask you to carry the ${list(loose, 'or')} to the ${list(spots, 'or')}. Each spot holds one item. Do not claim a move succeeded without confirmation.`
}

/**
 * The part a model plays: the character this avatar is, and what is around them. An avatar outside the cast is a guide
 * where there is something to see, and elsewhere has only its name. Told only to explain one detail at a time, a model
 * gave one with everything: somebody who thought of their exam heard how nice the herbs smell.
 */
export function rolePrompt(scene: SceneSpec | undefined, avatar = scene?.host): string | undefined {
  const character = characterFor(avatar)
  const name = givenName(characterName(avatar))
  const around = scene && setting(scene)
  if (!character && !around) return name && `Your name is ${name}.`
  return [
    character
      ? `You play ${character.name}, ${character.about}. You are an AI guide.`
      : `You are an AI guide${name ? ' called ' + name : ''}.`,
    'Give a warm, precise reply in one or two short spoken sentences.',
    ...(around ? [around, 'Speak of the place only when you are asked about it, one detail at a time.'] : []),
    'Never claim to have accessed real records or controlled hardware.'
  ].join(' ')
}
