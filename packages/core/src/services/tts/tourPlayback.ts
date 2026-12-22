import type { ConversationMessage } from '../conversation/conversationType'
import type { Character } from '../characters'
import type { AgentService } from '../useAgent'
import { resumeAudioGraph } from './audioGraph'
import { recordingOf } from './recordings'

export type TourPlayback = { action: 'Intro' | 'Stop' | 'Replay'; run: () => void }

type TourAgent = {
  state: Pick<AgentService['state'], 'ttsIsSpeaking' | 'ttsAudioQueue' | 'llmThinking' | 'vadIsListening' | 'sttIsListening'>
  actions: Pick<AgentService['actions'], 'submitMessage' | 'speak' | 'stopSpeaking' | 'getTTSQueueStatus'>
}

/**
 * The one transport button of a scripted scene. Only a host whose lines are recorded gets it, as `speaker`. Replay
 * must never send another turn.
 */
export function tourPlayback(
  agent: TourAgent,
  last: ConversationMessage | null,
  speaker: Pick<Character, 'id' | 'name'> | undefined
): TourPlayback | undefined {
  const { state, actions } = agent
  if (!speaker || state.vadIsListening || state.sttIsListening) return
  if (state.ttsIsSpeaking || state.ttsAudioQueue || state.llmThinking) {
    return { action: 'Stop', run: actions.stopSpeaking }
  }
  if (!last) return { action: 'Intro', run: () => actions.submitMessage(`Who is ${speaker.name}?`) }
  if (last.isUser || last.reported || last.notice) return

  // The voice player resolves one exact sentence at a time. Never fall back to speaking
  // arbitrary transcript text or skip an unknown suffix left by an interrupted turn.
  const text = last.text.trim()
  const lines = text.match(/[^.!?]+[.!?]+/g)?.map(line => line.trim())
  if (!lines || lines.join(' ') !== text || !lines.every((line) => recordingOf(speaker.id, line))) return

  return {
    action: 'Replay',
    run: () => {
      // A second activation can arrive before React paints Stop. Do not stack another reading.
      const queue = actions.getTTSQueueStatus()
      if (queue.isProcessing || queue.queueLength) return
      // Unlock Web Audio while the tap still counts as a user gesture on iOS.
      void resumeAudioGraph().catch(() => {})
      // Queue synchronously, so Stop cancels every remaining sentence in the same generation.
      for (const line of lines) void actions.speak(line)
    }
  }
}
