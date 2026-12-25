/**
 * Takes the place of the app's voice in the test page's build (vite.bench.config.ts). It makes no sound, so it needs no tap
 * and no permission, and it tells the avatar what the browser's own voice would: the words, and when each one is spoken.
 */
import { syntheticSpeechDuration, syntheticWordTimings } from '../../../../packages/core/src/services/tts/syntheticSpeech'
import type { SpeechTimings, useTTSService as AppVoice } from '../../../../packages/core/src/services/tts/ttsService'

const LINE =
  'This is how I move while I talk to you. My mouth follows every word, my eyes look around, and my hands and shoulders ' +
  'never quite keep still. If this looks smooth, then the rest of the conversation will be smooth as well.'
const DURATION = syntheticSpeechDuration(LINE)

/** When the line began, in seconds. Null while the avatar is silent. */
let began: number | null = null
let timings: SpeechTimings = { ...syntheticWordTimings(LINE), revision: 0 }

/** Has the avatar say its line over and over, or be quiet. */
export const setSpeaking = (speaking: boolean): void => {
  began = speaking ? performance.now() / 1000 : null
  timings = { ...timings, revision: timings.revision + 1 }
}

const currentLine = () => {
  if (began !== null && performance.now() / 1000 - began > DURATION) setSpeaking(true)
  return began
}

const voice: ReturnType<typeof AppVoice> = {
  state: { isSpeaking: false, audioQueue: 0 },
  actions: {
    speak: async () => null,
    stopSpeaking: () => setSpeaking(false),
    playAudioBuffer: async () => {},
    getQueueStatus: () => ({ queueLength: 0, isProcessing: false, nextExpectedId: 0, messages: [] }),
    getAnalyser: () => undefined,
    getCurrentSpeechInfo: () => {
      const startTime = currentLine()
      return startTime === null
        ? { text: '', duration: 0, startTime: 0, audioContext: null }
        : { text: LINE, duration: DURATION, startTime, audioContext: null }
    },
    getSpeechTimings: () => (began === null ? null : timings)
  }
}

export const useTTSService: typeof AppVoice = () => voice
