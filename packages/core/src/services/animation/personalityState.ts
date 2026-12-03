import { createSimpleStore } from '@hexafield/simple-store'

import { getAvailablePersonalities } from './config/personalityConfig'

export const PERSONALITY_STORAGE_KEY = 'ci_avatar_personality'

const available = new Set(getAvailablePersonalities())

function readPersonality(): string {
  try {
    const stored = typeof localStorage === 'undefined' ? null : localStorage.getItem(PERSONALITY_STORAGE_KEY)
    return stored && available.has(stored) ? stored : 'friendly'
  } catch {
    return 'friendly'
  }
}

/** Shared between the settings UI, animation mixer and conversation prompt. */
export const PersonalitySettingsState = createSimpleStore({ selected: readPersonality() })

export function setPersonalityPreference(personality: string): void {
  const selected = available.has(personality) ? personality : 'friendly'
  PersonalitySettingsState.set({ selected })
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(PERSONALITY_STORAGE_KEY, selected)
  } catch {
    // The current visit still uses the selection when browser storage is unavailable.
  }
}
