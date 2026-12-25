import { createSimpleStore } from '@hexafield/simple-store'
import { useSyncExternalStore } from 'react'

export interface AppConfig {
  microphone: boolean
  bargeInEnabled: boolean
  autoSubmitEnabled: boolean
}

export const initialAppConfig: AppConfig = {
  microphone: false,
  bargeInEnabled: true,
  autoSubmitEnabled: true
}

export const SWITCHES_STORAGE_KEY = 'ci_avatar_switches'

/** The settings that are kept. The microphone is not one of them: every visit starts with it off. */
const switches = ['bargeInEnabled', 'autoSubmitEnabled'] as const

function readSwitches(): Partial<AppConfig> {
  try {
    const kept = JSON.parse(localStorage.getItem(SWITCHES_STORAGE_KEY) ?? '{}')
    return Object.fromEntries(switches.filter((key) => typeof kept[key] === 'boolean').map((key) => [key, kept[key]]))
  } catch {
    return {}
  }
}

export const AppConfigState = createSimpleStore<AppConfig>({ ...initialAppConfig, ...readSwitches() })

/** Keeps the switches for the next visit. One that is where it always was is left out, and follows the default. */
export function keepSwitches(): void {
  const now = AppConfigState.get()
  const moved = switches.filter((key) => now[key] !== initialAppConfig[key]).map((key) => [key, now[key]])
  try {
    localStorage.setItem(SWITCHES_STORAGE_KEY, JSON.stringify(Object.fromEntries(moved)))
  } catch {
    // The current visit still uses them when browser storage is unavailable.
  }
}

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
