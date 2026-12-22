/** What the engines' voices are called in the settings, where an id such as bf_emma says little. */

export interface VoiceChoice {
  value: string
  label: string
  /** It speaks a language other than English. */
  foreign?: boolean
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

const languages = new Intl.DisplayNames(['en'], { type: 'language' })

/** A name with its language: "British English" for en-GB, and for en_GB, as Android and Piper write it. */
function speaking(name: string, tag: string): Omit<VoiceChoice, 'value'> {
  let language = tag
  try {
    language = languages.of(tag.replace('_', '-')) ?? tag
  } catch {
    // Not a language tag at all.
  }
  return { label: `${name}, ${language}`, foreign: !/^en([-_]|$)/i.test(tag) }
}

/** The English voices that Kokoro’s authors rate C or better, and all of the British ones, which are few. */
export const kokoroVoices: readonly VoiceChoice[] = (
  'af_heart af_bella af_nicole af_aoede af_kore af_sarah af_alloy af_nova am_michael am_fenrir am_puck ' +
  'bf_emma bf_isabella bf_alice bf_lily bm_george bm_fable bm_daniel bm_lewis'
)
  .split(' ')
  .map((id) => {
    const accent = id[0] === 'b' ? 'British' : 'American'
    return { value: id, label: `${capital(id.slice(3))} (${accent} ${id[1] === 'f' ? 'woman' : 'man'})` }
  })

export const pocketVoices: readonly VoiceChoice[] = [
  ...['alba', 'azelma', 'cosette', 'eponine', 'fantine'].map((id) => ({
    value: id,
    label: `${capital(id)} (woman)`
  })),
  ...['javert', 'jean', 'marius'].map((id) => ({ value: id, label: `${capital(id)} (man)` }))
]

/** The names OpenAI gave its voices, which many other speech servers answer to as well. */
export const serverVoices = 'alloy ash coral echo fable nova onyx sage shimmer'.split(' ')

/** "Cori, British English" for en_GB-cori-medium. The quality is there when it is not the usual one. */
export function piperVoice(id: string): VoiceChoice {
  const [language, name, quality] = id.split('-')
  const voice = speaking(capital(name.replaceAll('_', ' ')), language)
  if (quality !== 'medium') voice.label += `, ${quality.replace('x_low', 'lowest')} quality`
  return { value: id, ...voice }
}

/** "Google UK English Female, British English, online": such a voice of the browser is spoken by a server. */
export function deviceVoiceChoice({ name, lang, voiceURI, localService }: SpeechSynthesisVoice): VoiceChoice {
  const voice = speaking(name, lang)
  if (!localService) voice.label += ', online'
  return { value: voiceURI || name, ...voice }
}
