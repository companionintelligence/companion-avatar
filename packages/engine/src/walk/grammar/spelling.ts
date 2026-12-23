/** Typing slips: "stpo", "trun aroud", "show me the tleescope". */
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
  'cap cart chat chin her muse pane pants past path plan plane plans posse quite rat salut sea self sin son ' +
  'tale urn widow'
).split(' ')

/** Two letters that changed places, one typed twice, or one left out. */
function slipped(typed: string, word: string) {
  let i = 0
  while (i < typed.length && typed[i] === word[i]) i++
  const [here, there] = [typed.slice(i), word.slice(i)]
  if (typed.length === word.length)
    return here[0] === there[1] && here[1] === there[0] && here.slice(2) === there.slice(2)
  if (typed.length > word.length) return i > 0 && here[0] === typed[i - 1] && here.slice(1) === there
  return i > 0 && (word.length > 3 || there[0] === typed[i - 1]) && there.slice(1) === here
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
    return known.find((right) => slipped(word, right)) ?? apart(word) ?? typed
  })
  return mended === text ? undefined : mended
}
