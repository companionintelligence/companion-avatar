/** Typing slips: "stpo", "trun aroud", "show me the telascope". */
import type { Vocabulary } from './orders.ts'

/** The words most orders are made of. "What" is first because "wat" is more often that than "wait". */
const common = (
  'what again ahead and angry around aside at away back backwards bench bigger bow bring can cancel chair ' +
  'check cheer circle clap close closer come could cry dance dancing do down eight enough explore face ' +
  'faster five follow for forward forwards four freeze from get give go guide halt hand hands happy have ' +
  'head hello help here high hold home how in into it jump just laugh laughing left let light little look ' +
  'louder make me middle move music my next nine nod now off on one or out over pause peace play please ' +
  'point pose quickly quiet raise read right rotate round run sad salute say scared seat seven shake show ' +
  'shrug shut sideways silence sit six slow slower slowly smaller smile some speed spin squat stand start ' +
  'stay step steps still stop straight stretch surprise surprised switch take talking tell ten thank ' +
  'thanks that the then there this three to touch tour turn two up wait walk walking wave waving where ' +
  'whisper window with yawn you your'
).split(' ')

/** Real words that would pass for a slip: "let's go to the sea" is not "to the seat", nor a sign somebody to sing. */
const real = new Set(
  (
    'act add alter aurora bail ban bars beard bearing bee begun ben bet bets boom boot bot both bother ' +
    'brian bring bunch bus buy buys cap car cart center chai chairs chase chat cheese chin choir clause ' +
    'click coarse cold compute create creates creator cue cut decade decode desks die dive drove drums ' +
    'drunk exits failing falling fat fee filing filling fin finer fist flour font forgot freeing fur god ' +
    'grain grass greet had hall hat hell her hers homer joe kid ladder lap late latter leader leaking ' +
    'leaks leaves lesser letter lie lies liking lively lives living log loo lose lot lots mad man may meat ' +
    'men menus mercy met meter mid milk min mode moose mount mum muse naughty net pace paint pane pants ' +
    'past paste path paused pay per pie piece pin pint pitch plan plane planes plans plant plants player ' +
    'players posse quiet quit quite quote rails ram ran rat read ready red rocks rod roots rot running ' +
    'sake salt salut sat sea seen self series serve shell shield shirt shore shot sign sin sing slave ' +
    'sloppy smell socks sole son sore sort spaces spies spinner spinners stairs star staring starry state ' +
    'states steal steel steve stool stops store stores sweat taking tale tan tap taught tax teach tech ' +
    'tells theme thin think thinks thirty tie tied ties tight tim tree tried tries trying types urn vice ' +
    'wet whole widow wiring write years'
  ).split(' ')
)

/** Whether a word is another one with two letters that changed places, one typed twice, or one left out. */
function slipped(typed: string, word: string): boolean {
  let i = 0
  while (i < typed.length && typed[i] === word[i]) i++
  const [here, there] = [typed.slice(i), word.slice(i)]
  if (typed.length === word.length)
    return here[0] === there[1] && here[1] === there[0] && here.slice(2) === there.slice(2)
  if (typed.length > word.length) return i > 0 && here[0] === typed[i - 1] && here.slice(1) === there
  return i > 0 && (word.length > 3 || there[0] === typed[i - 1]) && there.slice(1) === here
}

const bones = (word: string) => word.replace(/[aeiouy]+/g, '-').replace(/(.)\1/g, '$1')
const vowels = (word: string): string[] => word.match(/[aeiouy]+/g) ?? []

/**
 * Whether a longer word is another one with a wrong vowel, or with two of them in each other's place, because those
 * are what people get wrong: "lantarn", "speekers", "bycicle".
 */
function misspelt(typed: string, word: string): boolean {
  if (typed.length < 5 || word.length < 5 || typed[0] !== word[0] || bones(typed) !== bones(word))
    return false
  const [own, right] = [vowels(typed), vowels(word)]
  return own.filter((one, i) => one !== right[i]).length < 2 || `${own.sort()}` === `${right.sort()}`
}

/** Which of these words was meant, if one of them can be told. A real word is never a slip. */
export const meant = (typed: string, words: readonly string[]): string | undefined =>
  real.has(typed)
    ? undefined
    : (words.find((word) => slipped(typed, word)) ?? words.find((word) => misspelt(typed, word)))

/**
 * The text with its slips put right, or undefined when there are none to see. For a short text in which nothing
 * was understood as it was written: only one that then reads as an order counts.
 */
export function mend(text: string, scene: Vocabulary): string | undefined {
  if (text.length > 100) return undefined
  const names = (scene.things ?? []).flatMap(({ words }) =>
    words
      .join(' ')
      .toLowerCase()
      .split(/[^a-z]+/)
  )
  const known = [...new Set([...common, ...names, ...names.map((name) => name.replace(/([^e])s$/, '$1'))])]
  const apart = (word: string) => {
    const first = known.find(
      (one) => one.length > 1 && word.startsWith(one) && known.includes(word.slice(one.length))
    )
    return first && `${first} ${word.slice(first.length)}`
  }
  // "Stoooop!" No word has one letter three times running.
  const mended = text.replace(/([a-z])\1{2,}/gi, '$1').replace(/[a-z']+/gi, (typed) => {
    const word = typed.toLowerCase()
    if (word.length < 3 || word.includes("'") || known.includes(word) || real.has(word)) return typed
    return meant(word, known) ?? apart(word) ?? typed
  })
  return mended === text ? undefined : mended
}
