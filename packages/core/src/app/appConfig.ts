import { createSimpleStore } from '@hexafield/simple-store'
import { useSyncExternalStore } from 'react'
import type { ConversationState } from '../services/conversation/conversationType'

export interface AppConfig {
  microphone: boolean
  bargeInEnabled: boolean
  autoSubmitEnabled: boolean
  webGPUEnabled: boolean
}

export interface AppState {
  conversation: ConversationState
  isRecording: boolean
  config: AppConfig
}

export const initialAppConfig: AppConfig = {
  microphone: false,
  bargeInEnabled: true,
  autoSubmitEnabled: true,
  webGPUEnabled: import.meta.env.VITE_WEBGPU_ENABLED || true
}

export const AppConfigState = createSimpleStore(
  initialAppConfig
)

const subscribe = (listener: () => void) => AppConfigState.subscribe(listener)
const snapshot = () => AppConfigState.get()

/**
 * The settings, for a component whose effects act on them, such as turning the microphone on. `useSimpleStore`
 * reads the store behind React's back: a change can go unseen until something else renders the component, or be
 * seen first by a render React throws away, and its effect then never runs.
 */
export function useAppConfig(): AppConfig {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}
