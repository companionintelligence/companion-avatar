import type { SceneSpec } from '../../../components/scene/environment/scenes'
import { characterFor, characterName } from '../../characters'
import type { EmotionType } from '../../emote/emoteTypes'
import { helpLine, sentencesOf } from '../../stage/stageReplies'

/** Whether `phrase` occurs in `text` as words of its own: "tape" is not in "tapestry". Both in lower case. */
export function mentions(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(text)
}

const greetings = ['hi', 'hello', 'hey', 'who', 'tour', 'job', 'work']

/** A script calls its speaker {name}, because any avatar can be picked to host any scene. */
const named = (line: string, name: string | undefined) => line.replaceAll('{name}', name ?? 'your guide')

/**
 * What a scene's host says when no model is connected: about the thing or topic the question names, about
 * themselves, or that the replies are scripted. The longest phrase wins, so "second tape bank" is not taken for
 * the tapes. `speaker` is whoever is in the scene, by name.
 */
export function guideReply(
  { stage, guide, host }: Pick<SceneSpec, 'stage' | 'guide' | 'host'>,
  question: string,
  speaker = characterName(host)
): { response: string; emotion?: EmotionType } | undefined {
  if (!guide) return undefined
  const text = question.toLowerCase().replaceAll('’', "'")
  const answers = [
    ...stage.things.flatMap(({ words, line }) => (line ? [{ words, line }] : [])),
    ...guide.topics
  ] as { words: readonly string[]; line: string; emotion?: EmotionType }[]
  let best: (typeof answers)[number] | undefined
  let longest = 0
  for (const answer of answers)
    for (const word of answer.words)
      if (word.length > longest && mentions(text, word)) [best, longest] = [answer, word.length]
  if (best) return { response: named(best.line, speaker), emotion: best.emotion }
  const names = speaker ? [...greetings, speaker.toLowerCase()] : greetings
  return {
    response: named(names.some((word) => mentions(text, word)) ? guide.hello : guide.otherwise, speaker)
  }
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
      ...(guide ? [guide.hello, ...guide.topics.map((topic) => topic.line), guide.otherwise] : []),
      helpLine(stage)
    ].flatMap((line) => sentencesOf(named(line, characterName(host))))
  )
]

/**
 * The part a model plays: the character this avatar is, and what is around them. Undefined when there is neither, as
 * for an avatar outside the cast in the empty studio.
 */
export function rolePrompt(scene: SceneSpec | undefined, avatar = scene?.host): string | undefined {
  const character = characterFor(avatar)
  if (!character && !scene?.guide) return undefined
  const name = characterName(avatar)
  return [
    character
      ? `You play ${character.name}, ${character.about}. You are an AI guide.`
      : `You are an AI guide${name ? ' called ' + name : ''}.`,
    'Give a warm, precise reply in one or two short spoken sentences.',
    ...(scene?.guide ? [scene.guide.setting, 'Explain one tangible detail at a time.'] : []),
    'Never claim to have accessed real records or controlled hardware.'
  ].join(' ')
}
