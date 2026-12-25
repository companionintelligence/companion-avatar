import { createSimpleStore } from '@hexafield/simple-store'

/**
 * Whether an avatar stands in the scene: loaded, and its head found if it has one. A headset entered before that leaves
 * its wearer standing where the avatar stands, so the controls let nobody into VR or AR until then.
 */
export const AvatarInScene = createSimpleStore(false)

/** For the effect in which an avatar looks for its head. Cleaning the effect up takes the avatar out of the scene. */
export function standInScene(): () => void {
  AvatarInScene.set(true)
  return () => AvatarInScene.set(false)
}
