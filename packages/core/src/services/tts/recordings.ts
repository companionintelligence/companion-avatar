import { cleanText } from './textUtils'

/** When the words of a line fall, and its mouth shapes where they are known, in milliseconds. */
export interface LineTimings {
  words: string[]
  wtimes: number[]
  wdurations: number[]
  /** HeadTTS names: sil PP FF TH DD kk CH SS nn RR aa E I O U. */
  visemes?: string[]
  vtimes?: number[]
  vdurations?: number[]
}

/** A sentence recorded in a character's voice. */
export interface Recording {
  url: string
  timings: Required<LineTimings>
}

/** One sentence in a character's file, as `scripts/voices/record.mjs` writes it. */
type RecordedLine = Required<LineTimings> & { say: string; url: string }

/**
 * What the cast is recorded saying, a file for each of them. It is part of the app's code and not of its media, which
 * a browser keeps for a year: a new release must never look for the recordings of an old one.
 */
const files = import.meta.glob<RecordedLine[]>('./recorded/*.json', { eager: true, import: 'default' })

/** The voice service leaves out the marks nobody pronounces, so a sentence is looked up without them. */
const key = (speaker: string, sentence: string) => `${speaker}: ${cleanText(sentence).trim()}`

const recorded = new Map<string, Recording>(
  Object.entries(files).flatMap(([file, lines]) => {
    const speaker = file.slice('./recorded/'.length, -'.json'.length)
    return lines.map(({ say, url, ...timings }) => [key(speaker, say), { url, timings }] as const)
  })
)

/**
 * The recording of a sentence by one of the cast. The words must match exactly: a model's own words, or a line changed
 * since, are never given to a recording of something else.
 */
export const recordingOf = (speaker: string | undefined, sentence: string): Recording | undefined =>
  speaker ? recorded.get(key(speaker, sentence)) : undefined
