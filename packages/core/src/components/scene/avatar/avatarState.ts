import { createSimpleStore } from '@hexafield/simple-store'
import { useSyncExternalStore } from 'react'

import { forgetScene, openScene } from '../environment/scenes/openScene'
import { AvatarOptions, isRocketboxAvatar } from './AvatarOptions'

export const AVATAR_SELECTION_STORAGE_KEY = 'ci_avatar_selected_model'

/**
 * Catalog files that were replaced under a new name (/assets/ is cached for a year, so a changed file
 * needs one), or that were the same model twice. A selection stored under the old path loads the one that is left.
 */
// Keep old choices from reopening retired downloads. Never rewrite a visitor's unrelated custom URL.
const retired = new Set([
  '/assets/avatars/vrm/workboy.vrm',
  '/assets/avatars/vrm/erik.vrm',
  '/assets/avatars/vrm/yuki.vrm',
  '/assets/avatars/vrm/casualman.vrm',
  '/assets/avatars/vrm/scout.vrm',
  '/assets/avatars/vrm/maya.vrm',
  '/assets/avatars/vrm/kenji.vrm',
  '/assets/avatars/ci-companion-teal-01.glb',
  '/assets/avatars/ci-companion-coral-01.glb',
  '/assets/avatars/ci-companion-violet-01.glb',
  '/assets/avatars/ci-companion-amber-01.glb',
  'https://arweave.net/gfVzs1oH_aPaHVxpQK86HT_rqzyrFPOUKUrDJ30yprs',
  'https://arweave.net/jPOg-G0MPH55ZQmamFhT9f8cHn-hjeAQ0mRO5gWeKMQ',
  'https://arweave.net/Ea1KXujzJatQgCFSMzGOzp_UtHqB1pyia--U3AtkMAY'
])

const REPLACED_MODELS = new Map<string, string>([
  ['/assets/avatars/humgen-aria-01.vrm', AvatarOptions.Aria],
  ['/assets/avatars/humgen-aria-02.vrm', AvatarOptions.Aria],
  ['/assets/avatars/25-1-3_CI_model_male_Jack.glb', AvatarOptions.Noor],
  ['/assets/avatars/25-1-3_CI_model_male_Jack.hd.glb', AvatarOptions.Noor],
  // A rebuilt avatar has the name of the file it replaced, with `.hd` in it.
  ...Object.values(AvatarOptions)
    .filter((path) => path.endsWith('.hd.glb'))
    .map((path): [string, string] => [path.replace('.hd.glb', isRocketboxAvatar(path) ? '.mid.glb' : '.glb'), path])
])

function readSelectedModel(): string {
  try {
    const value = typeof localStorage === 'undefined' ? null : localStorage.getItem(AVATAR_SELECTION_STORAGE_KEY)
    const stored = value?.trim() || AvatarOptions.Greg
    if (retired.has(stored)) return AvatarOptions.Greg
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
  /**
   * A catalog path or any user-supplied GLB/VRM URL. See resolveAvatarSource. A scene opens with its host, and the
   * stored choice waits for a scene without one.
   */
  selectedModel: (openScene()?.host ?? readSelectedModel()) as string,
  /** The model that could not be shown last, until another is chosen. The default stands in for it. */
  failedModel: null as string | null,
  visemesEnabled: true,
  selectedAnimation: '',
  emotesEnabled: true,
  animationsEnabled: true,
  dynamicsEnabled: true
})

/** Whether nobody can be shown: not even the default could be loaded, or there is no 3D view. */
export const nobodyHere = ({ selectedModel, failedModel } = AvatarState.get()): boolean =>
  failedModel === selectedModel

/** Settles for whoever stands in. A stored choice that cannot be shown is forgotten, or every visit would tell of it. */
export function keepStandIn(): void {
  const { failedModel } = AvatarState.get()
  AvatarState.set((now) => ({ ...now, failedModel: null }))
  try {
    if (readSelectedModel() === failedModel) localStorage.removeItem(AVATAR_SELECTION_STORAGE_KEY)
  } catch {
    // Nothing could have been stored.
  }
}
const chosenModel = () => AvatarState.get().selectedModel

/**
 * The chosen avatar, for the component that shows it. `useSimpleStore` listens only once it is mounted, and does not look
 * whether anything changed before that. An avatar can fail to load that early, and the default one would never come.
 */
export const useSelectedModel = (): string => useSyncExternalStore(AvatarState.subscribe, chosenModel)

/** Whether nobody can be shown, for the same component. */
export const useNobodyHere = (): boolean => useSyncExternalStore(AvatarState.subscribe, () => nobodyHere())

/** Applies and remembers a catalog selection or a validated custom avatar source. Choosing one clears a failure. */
export function setSelectedAvatarModel(selectedModel: string): void {
  AvatarState.set((previous) => ({ ...previous, selectedModel, failedModel: null }))
  forgetScene()
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(AVATAR_SELECTION_STORAGE_KEY, selectedModel)
  } catch {
    // The current visit still uses the selection when browser storage is unavailable.
  }
}
