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

export interface TriggerGroup {
  // Backward compatibility: support legacy single trigger as well as new multiple triggers
  trigger?: string
  /** The phrases that ask for these answers. Anything may follow one that ends in "…", such as "remind me to …". */
  triggers?: string[]
  responses: DirectedResponse[]
}

export interface DirectedConfig {
  triggers: TriggerGroup[]
}

/** Short forms and other spellings, so that a phrase is written only once. */
const spelled: Record<string, string> = {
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
const courtesies = new Set([...greetings, ...'ah no oh okay right sure well yes'.split(' ')])

interface Phrase {
  /** Words alone, as `plain` gives them. */
  text: string
  /** Whether anything may follow it. */
  open: boolean
}

/** Whether a message is about a phrase it contains, or only happens to contain it. */
function isAbout(said: string, { text, open }: Phrase, name?: string): boolean {
  const at = ` ${said} `.indexOf(` ${text} `)
  if (!text || at < 0) return false
  if (open && at === 0) return true
  const words = text.split(' ')
  const others = `${said.slice(0, at)} ${said.slice(at + text.length)}`
    .split(' ')
    .filter(
      (word) =>
        word &&
        word !== name &&
        !/^\d+$/.test(word) &&
        !small.has(word) &&
        !courtesies.has(word) &&
        !words.includes(word)
    )
  // A lone word has to be all there is, or "Do squats help?" would ask for help. So do small words, or "Who are you
  // voting for?" would ask for a name. Only a greeting may open a message with something more: "Hello, my friend."
  const tells =
    words.length > 1 ? words.some((word) => !small.has(word)) : at === 0 && greetings.includes(text)
  return others.length <= (tells ? 1 : 0)
}

/** What a group listens for. Read once, because each message is held against every phrase. */
const listening = new WeakMap<TriggerGroup, Phrase[]>()
function phrasesOf(group: TriggerGroup): Phrase[] {
  const known = listening.get(group)
  if (known) return known
  const phrases = (group.triggers ?? [group.trigger ?? '']).map((trigger) => ({
    text: plain(trigger),
    open: trigger.endsWith(' …')
  }))
  listening.set(group, phrases)
  return phrases
}

/**
 * The answers to a message: those with the very phrase, else those with the longest phrase that the message is about.
 * Beside the phrase there may be one more word that matters, so that "print hello world in red" is not a greeting. The
 * last sentence comes first, because it is the one that waits for an answer: "Good morning! How are you?"
 */
export function findGroup(
  message: string,
  { triggers }: DirectedConfig,
  name?: string
): TriggerGroup | undefined {
  const groups = triggers.map((group) => ({ group, phrases: phrasesOf(group) }))
  const sentences = message.split(/[.!?]+/).map(plain)
  for (const said of [...sentences.filter(Boolean).reverse(), plain(message)]) {
    // "You are so very kind" is no different from "you are kind".
    const bare = said.replace(/\b(?:so|very|really|such|quite) (?=\w)/g, '')
    const exact = groups.find(({ phrases }) => phrases.some(({ text }) => text === said || text === bare))
    if (exact) return exact.group
    let best: TriggerGroup | undefined
    let longest = 0
    for (const { group, phrases } of groups)
      for (const phrase of phrases)
        if (phrase.text.length > longest && isAbout(said, phrase, name))
          [best, longest] = [group, phrase.text.length]
    if (best) return best
  }
  return undefined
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
