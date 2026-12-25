import { createSimpleStore } from '@hexafield/simple-store'
import { useSyncExternalStore } from 'react'

import { inBay07 } from '../../../services/llm/config/bay07'
import { AvatarOptions, isRocketboxAvatar } from './AvatarOptions'

export const AVATAR_SELECTION_STORAGE_KEY = 'ci_avatar_selected_model'

/**
 * Catalog files that were replaced under a new name (/assets/ is cached for a year, so a changed file
 * needs one). A selection stored under the old path loads the new file.
 */
const REPLACED_MODELS = new Map<string, string>([
  ['/assets/avatars/humgen-aria-01.vrm', AvatarOptions.Aria],
  ['/assets/avatars/humgen-aria-02.vrm', AvatarOptions.Aria],
  // A rebuilt avatar has the name of the file it replaced, with `.hd` in it.
  ...Object.values(AvatarOptions)
    .filter((path) => path.endsWith('.hd.glb'))
    .map((path): [string, string] => [path.replace('.hd.glb', isRocketboxAvatar(path) ? '.mid.glb' : '.glb'), path])
])

function readSelectedModel(): string {
  try {
    const value = typeof localStorage === 'undefined' ? null : localStorage.getItem(AVATAR_SELECTION_STORAGE_KEY)
    const stored = value?.trim() || AvatarOptions.Greg
    return REPLACED_MODELS.get(stored) ?? stored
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
  selectedModel: (inBay07() ? AvatarOptions['Rocketbox Female 07'] : readSelectedModel()) as string,
  /** The model that could not be loaded last, until another is chosen. The default is shown instead. */
  failedModel: null as string | null,
  visemesEnabled: true,
  selectedAnimation: '',
  emotesEnabled: true,
  animationsEnabled: true,
  dynamicsEnabled: true
})

const chosenModel = () => AvatarState.get().selectedModel

/**
 * The chosen avatar, for the component that shows it. `useSimpleStore` listens only once it is mounted, and does not look
 * whether anything changed before that. An avatar can fail to load that early, and the default one would never come.
 */
export const useSelectedModel = (): string => useSyncExternalStore(AvatarState.subscribe, chosenModel)

/** Applies and remembers a catalog selection or a validated custom avatar source. Choosing one clears a failure. */
export function setSelectedAvatarModel(selectedModel: string): void {
  AvatarState.set((previous) => ({ ...previous, selectedModel, failedModel: null }))
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(AVATAR_SELECTION_STORAGE_KEY, selectedModel)
  } catch {
    // The current visit still uses the selection when browser storage is unavailable.
  }
}
