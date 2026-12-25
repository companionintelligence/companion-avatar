import { isNativeShell } from '../../../../config/nativeShell'
import { sceneConfig } from '../../sceneTypes'
import type { EnvironmentPreset } from '../environmentTypes'
import { sceneFor, sceneInUrl, type SceneSpec } from '.'

const SCENE_KEY = 'ci_avatar_scene'
/** The key of `avatarState`, which reads the open scene and so cannot be imported here. */
const CHARACTER_KEY = 'ci_avatar_selected_model'

/** An app opens where it was left. A web page opens on the scene its address names, and never on another. */
const isApp = () =>
  isNativeShell() ||
  import.meta.env.VITE_JUNE_STORE === 'true' ||
  import.meta.env.VITE_MOBILE_STORE_BUILD === 'true'

/** The scene an app was left in, or June's on a new installation, where no character has been chosen yet. */
function lastScene(): EnvironmentPreset | undefined {
  try {
    const left = window.localStorage.getItem(SCENE_KEY)
    if (left) return sceneInUrl('?env=' + left)
    return window.localStorage.getItem(CHARACTER_KEY)?.trim() ? undefined : 'retrofutura'
  } catch {
    return 'retrofutura'
  }
}

/**
 * The scene this page is open on: the one its address names, or in an app the last one, or else the usual one. Undefined
 * is where there is no page. Changing scene loads the page again.
 */
export function openScene(): SceneSpec | undefined {
  if (typeof window === 'undefined') return undefined
  const id = sceneInUrl(window.location?.search ?? '') ?? (isApp() ? lastScene() : undefined)
  return sceneFor(id ?? sceneConfig.environment)
}

/**
 * Open the app here next time. The address names the scene from now on too, so a character chosen in it does not
 * change which scene the rest of this page thinks it is in.
 */
export function keepScene(id: EnvironmentPreset): void {
  if (!isApp()) return
  try {
    const address = new URL(window.location.href)
    if (!sceneInUrl(address.search)) {
      address.searchParams.set('env', id)
      window.history.replaceState(window.history.state, '', address)
    }
    window.localStorage.setItem(SCENE_KEY, id)
  } catch {
    // Without storage the next start is a first one.
  }
}

/** A character was chosen after the scene, so the app opens with that character next time. */
export function forgetScene(): void {
  try {
    window.localStorage.removeItem(SCENE_KEY)
  } catch {
    // Nothing was kept.
  }
}
