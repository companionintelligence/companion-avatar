import { inBay07 } from '../../../../services/llm/config/bay07'
import { sceneFor, sceneInUrl, type SceneSpec } from '.'

/**
 * The scene this page is open on: the one its address names, or June's on a new installation of an app. Undefined
 * leaves the choice to the page. Changing scene loads the page again, so the answer holds until then.
 */
export function openScene(): SceneSpec | undefined {
  if (typeof window === 'undefined') return undefined
  const id = sceneInUrl(window.location?.search ?? '') ?? (inBay07() ? 'retrofutura' : undefined)
  return id && sceneFor(id)
}
