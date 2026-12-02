import { createSimpleStore } from '@hexafield/simple-store'

import { AvatarOptions } from './AvatarOptions'

export const AVATAR_SELECTION_STORAGE_KEY = 'ci_avatar_selected_model'

function readSelectedModel(): string {
  try {
    const value = typeof localStorage === 'undefined' ? null : localStorage.getItem(AVATAR_SELECTION_STORAGE_KEY)
    return value?.trim() || AvatarOptions.Greg
  } catch {
    return AvatarOptions.Greg
  }
}

/**
 * Which avatar is mounted, and which per-frame producers are live.
 *
 * Deliberately its own module rather than living beside the renderer: the
 * Settings panel needs to read and set it, and importing it from `AvatarModel`
 * dragged three.js into every consumer — including jsdom component tests, where
 * it fails to resolve outright.
 */
export const AvatarState = createSimpleStore({
  /** A catalog path or any user-supplied GLB/VRM URL. See resolveAvatarSource. */
  selectedModel: readSelectedModel() as string,
  visemesEnabled: true,
  selectedAnimation: '',
  emotesEnabled: true,
  animationsEnabled: true,
  dynamicsEnabled: true
})

/** Applies and remembers a catalog selection or a validated custom avatar source. */
export function setSelectedAvatarModel(selectedModel: string): void {
  AvatarState.set((previous) => ({ ...previous, selectedModel }))
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(AVATAR_SELECTION_STORAGE_KEY, selectedModel)
  } catch {
    // The current visit still uses the selection when browser storage is unavailable.
  }
}
