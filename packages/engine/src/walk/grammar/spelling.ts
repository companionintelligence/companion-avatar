/** Typing slips: "stpo", "trun aroud", "show me the telascope". */
import type { Vocabulary } from './orders.ts'

/** The words most orders are made of. "What" is first because "wat" is more often that than "wait". */
const common = (
  'what again ahead and angry around aside at away back backwards bench bigger bow bring can chair check cheer ' +
  'circle clap close closer come could cry dance dancing do down eight explore face faster five follow for ' +
  'forward forwards four from get give go guide hand hands happy have head hello help here high home how in ' +
  'into it jump just laugh laughing left let light little look louder make me middle move music my next ' +
  'nine nod now off on one or out over pause peace play please point pose quickly quiet raise read right ' +
  'rotate round run sad salute say scared seat seven shake show shrug sideways sit six slow slower slowly ' +
  'smaller smile some speed spin squat stand start stay step steps still stop straight stretch surprise ' +
  'surprised switch take talking tell ten thank thanks that the then there this three to touch tour turn ' +
  'two up wait walk walking wave waving where whisper window with yawn you your'
).split(' ')

/** Real words that would pass for a slip: "let's go to the sea" is not "to the seat". */
const real = (
  'aurora cap cart center chat chin creator her muse paint pane pants past path plan plane plans posse quite rat ' +
  'ready salut sea self sin son stairs steal store stores tale teach theme think thinks urn widow'
).split(' ')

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

/**
 * Which of these words was meant, if one of them can be told. In a longer word the vowels may be wrong, because
 * they are what people get wrong: "bycicle", "lantarn", "speekers".
 */
export function meant(typed: string, words: readonly string[]): string | undefined {
  const own = bones(typed)
  return (
    words.find((word) => slipped(typed, word)) ??
    (typed.length > 4 ? words.find((word) => word.length > 4 && bones(word) === own) : undefined)
  )
}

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
  const mended = text.replace(/[a-z']+/gi, (typed) => {
    const word = typed.toLowerCase()
    if (word.length < 3 || word.includes("'") || known.includes(word) || real.includes(word)) return typed
    return meant(word, known) ?? apart(word) ?? typed
  })
  return mended === text ? undefined : mended
}
