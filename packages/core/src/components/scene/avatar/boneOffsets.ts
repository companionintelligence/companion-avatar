import type { Object3D } from 'three'

/**
 * The procedural layer's offsets (see avatarDynamics.ts), added on top of the pose the mixer wrote.
 *
 * They are Euler offsets about each real bone's own axes, and rigs do not agree on those: one number can
 * turn the same bone of two rigs opposite ways, as the head's pitch does on VRM 0.x. So no limb is moved
 * here: where it ends up is the clip's to say.
 */
export type BoneOffsets = Record<string, { x: number; y: number; z: number }>

/** The rig's bone for a channel: by its name, by the lower-case alias, or by the name whatever its case. */
const boneFor = (bones: Record<string, Object3D>, name: string): Object3D | undefined =>
  bones[name] ??
  bones[name.toLowerCase()] ??
  Object.entries(bones).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1]

/** Adds the offsets to the rig and returns the ones that found a bone, so they can be taken off again. */
export const addBoneOffsets = (bones: Record<string, Object3D>, offsets: BoneOffsets): BoneOffsets => {
  const added: BoneOffsets = {}
  for (const [name, offset] of Object.entries(offsets)) {
    const bone = boneFor(bones, name)
    if (!bone) continue
    bone.rotation.x += offset.x
    bone.rotation.y += offset.y
    bone.rotation.z += offset.z
    added[name] = { ...offset }
  }
  return added
}

/** Takes off what addBoneOffsets put on. */
export const removeBoneOffsets = (bones: Record<string, Object3D>, added: BoneOffsets): void => {
  for (const [name, offset] of Object.entries(added)) {
    const bone = boneFor(bones, name)
    if (!bone) continue
    bone.rotation.x -= offset.x
    bone.rotation.y -= offset.y
    bone.rotation.z -= offset.z
  }
}
