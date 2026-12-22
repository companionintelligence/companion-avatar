import { juneRecording } from '../llm/config/bay07'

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
  timings?: LineTimings
}

/**
 * The recording of a sentence by one of the cast, if there is one. The words must match exactly: a model's own
 * words, or a line changed since, are never given to a recording of something else.
 */
export function recordingOf(speaker: string | undefined, sentence: string): Recording | undefined {
  const url = speaker === 'june' ? juneRecording(sentence) : undefined
  return url ? { url } : undefined
}
