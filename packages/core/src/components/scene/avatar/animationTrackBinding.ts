import * as THREE from 'three'

/** Remove common Mixamo namespace spellings so animation joints can bind to a model's own bone names. */
export const normalizeAnimationNodeName = (name: string): string =>
  name
    .replace(/^Normalized_/i, '')
    .replace(/^mixamorig:?/i, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()

const isHeadOrNeck = (name: string): boolean => {
  const normalized = normalizeAnimationNodeName(name)
  return normalized.startsWith('head') || normalized.startsWith('neck')
}

/**
 * Clone and bind a GLB clip to the active avatar's hierarchy. Mixamo exports often prefix
 * targets with `mixamorig:` while RPM/CI models use unprefixed names. Absolute position and
 * scale tracks describe the source rig's bind pose; applying them to another avatar of the
 * same bone names can stretch or displace the skeleton. Preserve target bone rests and retarget
 * rotation tracks only. Missing targets are discarded so a clip cannot leave unresolved
 * PropertyBinding warnings on every frame.
 */
export const bindAnimationClipToModel = (
  source: THREE.AnimationClip,
  root: THREE.Object3D,
  name: string,
  options: { dropHeadAndNeck?: boolean; sourceRoot?: THREE.Object3D } = {}
): THREE.AnimationClip => {
  const bones = new Map<string, THREE.Bone | null>()
  const sourceRestRotations = new Map<string, THREE.Quaternion | null>()
  root.traverse((node) => {
    if (!(node as THREE.Bone).isBone) return
    const key = normalizeAnimationNodeName(node.name)
    if (!key) return
    bones.set(key, bones.has(key) ? null : (node as THREE.Bone))
  })
  options.sourceRoot?.traverse((node) => {
    if (!(node as THREE.Bone).isBone) return
    const key = normalizeAnimationNodeName(node.name)
    if (!key) return
    sourceRestRotations.set(key, sourceRestRotations.has(key) ? null : node.quaternion.clone())
  })

  const clip = source.clone()
  clip.name = name
  const boundTracks: THREE.KeyframeTrack[] = []

  for (const sourceTrack of clip.tracks) {
    const separator = sourceTrack.name.lastIndexOf('.')
    if (separator <= 0 || separator === sourceTrack.name.length - 1) continue

    const targetName = sourceTrack.name.slice(0, separator)
    const propertyPath = sourceTrack.name.slice(separator)
    if (propertyPath === '.position' || propertyPath === '.scale') continue
    if (options.dropHeadAndNeck && isHeadOrNeck(targetName)) continue

    const matchingBone = bones.get(normalizeAnimationNodeName(targetName))
    const exactNode = matchingBone ?? root.getObjectByName(targetName)
    if (!exactNode) continue

    const track = sourceTrack.clone()
    track.name = `${exactNode.name}${propertyPath}`
    if (propertyPath === '.quaternion' && track instanceof THREE.QuaternionKeyframeTrack) {
      const sourceRest = sourceRestRotations.get(normalizeAnimationNodeName(targetName))
      const targetRest = matchingBone?.quaternion
      if (sourceRest && targetRest) {
        const values = track.values
        const sourceInverse = sourceRest.clone().invert()
        for (let offset = 0; offset + 3 < values.length; offset += 4) {
          const animated = new THREE.Quaternion(values[offset], values[offset + 1], values[offset + 2], values[offset + 3])
          const delta = sourceInverse.clone().multiply(animated)
          const retargeted = targetRest.clone().multiply(delta).normalize()
          values[offset] = retargeted.x
          values[offset + 1] = retargeted.y
          values[offset + 2] = retargeted.z
          values[offset + 3] = retargeted.w
        }
      }
    }
    boundTracks.push(track)
  }

  clip.tracks = boundTracks
  return clip
}
