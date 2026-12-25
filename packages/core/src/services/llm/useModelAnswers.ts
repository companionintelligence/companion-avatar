import { useSyncExternalStore } from 'react'

import { LLMSettingsState } from '../../config/settingsStore'
import { TalkStore } from '../talk/talkService'

const subscribe = (listener: () => void) => {
  const settings = LLMSettingsState.subscribe(listener)
  const talk = TalkStore.subscribe(listener)
  return () => {
    settings()
    talk()
  }
}

const snapshot = () => {
  const talk = TalkStore.get().state
  return LLMSettingsState.get().llm_provider !== 'script' || talk === 'connecting' || talk === 'live'
}

/**
 * Whether an AI model answers what the person says now. In the scripted demo none does: its lines are written in
 * advance. A live talk is answered by the server's model, whatever the chat is set to.
 */
export function useModelAnswers(): boolean {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/** Said wherever an AI model answers. */
export const MODEL_NOTICE = 'You are talking to an AI, not a person. It can be wrong.'

/** Who answers, in words for the person. Keep it in sight wherever they can talk or type. */
export function useAnswerNotice(): string {
  return useModelAnswers() ? MODEL_NOTICE : 'The replies here are scripted. No AI or person is answering.'
}
