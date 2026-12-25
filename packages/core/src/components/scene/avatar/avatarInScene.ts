import { createSimpleStore } from '@hexafield/simple-store'

/**
 * Whether an avatar stands in the scene: loaded, and its head found if it has one. The controls let nobody into VR or AR
 * before that. There would be nobody to meet, and in a scene that waits for its files as a whole, such as the plain studio
 * for its light, the wearer would stay where the avatar stands, because `<XR>` is not there yet to notice the session.
 */
export const AvatarInScene = createSimpleStore(false)

/** For the effect in which an avatar looks for its head. Cleaning the effect up takes the avatar out of the scene. */
export function standInScene(): () => void {
  AvatarInScene.set(true)
  return () => AvatarInScene.set(false)
}
