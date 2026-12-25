import { meant } from '@ci-avatar/engine/walk'
import type { EmotionType } from '../../emote/emoteTypes'

/**
 * The replies the app gives without a model: a file of answers, each group with the phrases that ask for it. The host
 * of a scene has a script of their own, in `guide.ts`.
 */

export interface DirectedResponse {
  id?: string
  /** `{name}`, `{time}` and `{date}` stand for the avatar's name and this device's clock. */
  response: string
  /** The face to say it with, one of the app's own emotions. Left out, it is read from the words. */
  emotion?: EmotionType
}

/** What asks for something. */
export interface Phrases {
  // Backward compatibility: support legacy single trigger as well as new multiple triggers
  trigger?: string
  /**
   * Anything may follow a phrase that ends in "…", such as "remind me to …". "… died …" may be said anywhere, and
   * "^see you" where no words such as "I can" lead into it.
   */
  triggers?: readonly string[]
}

export interface TriggerGroup extends Phrases {
  responses: DirectedResponse[]
}

export interface DirectedConfig {
  triggers: TriggerGroup[]
}

/**
 * Whether a group answers what every visitor may need to know: what the app sees, hears and keeps of them, how the two
 * hear each other, and the way out. No host has an answer of their own to that. So every host gives the shared one, and
 * is recorded with it.
 */
export const saidByEveryHost = (group?: TriggerGroup): boolean =>
  /^(privacy|camera|seeing|microphone|sound|leaving)-/.test(group?.responses[0]?.id ?? '')

/** Whether a group tells how to be heard. */
export const tellsOfMicrophone = (group?: TriggerGroup): boolean =>
  Boolean(group?.responses[0]?.id?.startsWith('microphone'))

/** What somebody hears who asks for the microphone with it on. */
export const HEARD = 'I hear you. The button that turned the microphone on turns it off again.'

/** Short forms and other spellings, so that a phrase is written only once. */
const spelled: Record<string, string> = {
  u: 'you',
  r: 'are',
  ur: 'your',
  wat: 'what',
  thx: 'thanks',
  pls: 'please',
  im: 'i am',
  ive: 'i have',
  youre: 'you are',
  its: 'it is',
  thats: 'that is',
  theres: 'there is',
  whats: 'what is',
  wheres: 'where is',
  whens: 'when is',
  whos: 'who is',
  hows: 'how is',
  lets: 'let us',
  dont: 'do not',
  doesnt: 'does not',
  didnt: 'did not',
  cant: 'can not',
  cannot: 'can not',
  wont: 'will not',
  ok: 'okay',
  color: 'colour',
  favorite: 'favourite'
}

/** What was said, as words alone: "What’s UP?" and "what is up" are the same, and so are "¡Olá!" and "ola". */
export const plain = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\p{M}'’]/gu, '')
    .toLowerCase()
    .replaceAll('+', ' plus ')
    .replaceAll('%', ' percent ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => spelled[word] ?? word)
    .join(' ')

/** Words that do not say what a message is about. */
const small = new Set(
  (
    'a about again all also am an and any anything are as at be been bit but by can could did do does eight even ever ' +
    'everybody everyone five for four from get give go got have here how i if in is it just know let like little many ' +
    'mate me mine more much my nine now of on one or our please quite really say see seven should six so some ' +
    'something still tell ten than that the them then there these they think this those three to today tomorrow ' +
    'tonight too two up us very want was were what when where which who why will with would you your yours'
  ).split(' ')
)
const greetings = 'bye cheers goodbye goodnight hello hey hi hiya howdy sorry thank thanks yo'.split(' ')
/** Words that open and close a message. They matter only in one that says nothing else. */
const courtesies = new Set([...greetings, ...'ah er hmm no oh okay right sure uh um well yes'.split(' ')])

/** Words that lead into the next one and give it another sense: "I can see you", "What are you listening to?" */
const leading = new Set('a can could did do i if me must should they to us we what when who you'.split(' '))

/** What a message says, one thing after the other. A greeting is one, even with no full stop after it. */
export const sayings = (message: string): string[] =>
  message
    .replace(/^(\W*(?:good (?:morning|afternoon|evening)|hello|hi|hey))\b[\s,]*(?=\w)/i, '$1. ')
    .split(/[.!?]+/)
    .map(plain)
    .filter(Boolean)

interface Phrase {
  /** Words alone, as `plain` gives them. */
  text: string
  /** Whether anything may follow it. */
  open: boolean
  /** Whether it counts wherever it is said. */
  anywhere: boolean
  /** Whether it counts only where nothing leads into it. */
  apart: boolean
}

/** Whether a message is about a phrase it contains, with at most `more` other words that matter. */
function isAbout(
  said: string,
  { text, open, anywhere, apart }: Phrase,
  more: number,
  name?: string
): boolean {
  const at = ` ${said} `.indexOf(` ${text} `)
  if (!text || at < 0) return false
  if (apart && leading.has(said.slice(0, at).trim().split(' ').pop()!)) return false
  if (anywhere || (open && more && at === 0)) return true
  const words = text.split(' ')
  const matter = (part: string, politely: boolean) =>
    part
      .split(' ')
      .filter(
        (word) =>
          word &&
          word !== name &&
          !/^\d+$/.test(word) &&
          !small.has(word) &&
          !words.includes(word) &&
          (politely || !courtesies.has(word))
      )
  // Of several courtesies the last one counts: "Okay, bye."
  const others = [
    ...matter(said.slice(0, at), false),
    ...matter(said.slice(at + text.length), courtesies.has(text))
  ]
  // A lone word has to be all there is, or "Do squats help?" would ask for help. So do small words, or "Who are you
  // voting for?" would ask for a name. Only a greeting may open a message with something more: "Hello, my friend."
  const tells =
    words.length > 1 ? words.some((word) => !small.has(word)) : at === 0 && greetings.includes(text)
  return others.length <= (tells ? more : 0)
}

/** What a group listens for. Read once, because each message is held against every phrase. */
const listening = new WeakMap<Phrases, Phrase[]>()
function phrasesOf(group: Phrases): Phrase[] {
  const known = listening.get(group)
  if (known) return known
  const phrases = (group.triggers ?? [group.trigger ?? '']).map((trigger) => ({
    text: plain(trigger),
    open: trigger.endsWith(' …'),
    anywhere: trigger.startsWith('… '),
    apart: trigger.startsWith('^')
  }))
  listening.set(group, phrases)
  return phrases
}

/** Every word that some groups listen for, for the slips. */
const vocabularies = new WeakMap<readonly Phrases[], readonly string[]>()
function wordsOf(groups: readonly Phrases[]): readonly string[] {
  const known = vocabularies.get(groups)
  if (known) return known
  const phrases = groups.flatMap((group) => phrasesOf(group).flatMap(({ text }) => text.split(' ')))
  const words = [...new Set([...small, ...courtesies, ...phrases])]
  vocabularies.set(groups, words)
  return words
}

/** What was said with its typing slips put right: "wat is your nme". */
const mended = (said: string, known: readonly string[]) =>
  said
    .split(' ')
    .map((word) => (word.length < 3 || known.includes(word) ? word : (meant(word, known) ?? word)))
    .join(' ')

/**
 * The group that a message asks for: the one with its very words, else the one with the longest phrase that it is
 * about. Beside the phrase there may be one more word that matters, or as many as `more` says, so that "print hello
 * world in red" is not a greeting. What was said last comes first, because that is what waits for an answer: "Good
 * morning! How are you?"
 */
export function findGroup<Group extends Phrases>(
  message: string,
  { triggers }: { triggers: readonly Group[] },
  name?: string,
  more = 1
): Group | undefined {
  const groups = triggers.map((group) => ({ group, phrases: phrasesOf(group) }))
  const exact = (said: string) =>
    groups.find(({ phrases }) => phrases.some(({ text }) => text === said))?.group
  const longest = (said: string) => {
    let best: Group | undefined
    let length = 0
    for (const { group, phrases } of groups)
      for (const phrase of phrases)
        if (phrase.text.length > length && isAbout(said, phrase, more, name))
          [best, length] = [group, phrase.text.length]
    return best
  }
  const find = (parts: readonly string[]) => {
    for (const said of parts) {
      // "You are so very kind" is no different from "you are kind", nor "I am feeling sad" from "I feel sad".
      const bare = said
        .replace(/\b(?:so|very|really|such|quite) (?=\w)/g, '')
        .replace('i am feeling', 'i feel')
      const found = exact(said) ?? exact(bare) ?? longest(said) ?? (bare === said ? undefined : longest(bare))
      if (found) return found
    }
    return undefined
  }
  const whole = plain(message)
  const parts = [...new Set([...sayings(message).slice(-4).reverse(), whole])]
  const found = exact(whole) ?? find(parts)
  // Slips are looked for in a short message only: each word is held against every word there is.
  return found || message.length > 100 ? found : find(parts.map((said) => mended(said, wordsOf(triggers))))
}

/** The answer given last, which is not given twice running. */
let last: DirectedResponse | undefined

const clock = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' })
const calendar = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full' })

/**
 * What to answer when no model is connected. `name` is what the avatar answers to. Without one, the answers that give
 * a name are left out.
 */
export function scriptedReply(
  message: string,
  config: DirectedConfig,
  name?: string
): DirectedResponse | undefined {
  const group = findGroup(message, config, name?.toLowerCase()) ?? findGroup('default', config)
  const fits = group?.responses.filter(({ response }) => name || !response.includes('{name}')) ?? []
  const fresh = fits.filter((reply) => reply !== last)
  const choice = fresh.length ? fresh : fits
  last = choice[Math.floor(Math.random() * choice.length)]
  const now = new Date()
  return (
    last && {
      ...last,
      response: last.response
        .replaceAll('{name}', name ?? '')
        .replaceAll('{time}', clock.format(now))
        .replaceAll('{date}', calendar.format(now))
    }
  )
}
