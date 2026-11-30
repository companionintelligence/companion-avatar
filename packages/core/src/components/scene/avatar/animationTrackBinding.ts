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
 * targets with `mixamorig:` while RPM/CI models use unprefixed names. Missing targets are
 * discarded so one clip cannot leave unresolved PropertyBinding warnings on every frame.
 */
export const bindAnimationClipToModel = (
  source: THREE.AnimationClip,
  root: THREE.Object3D,
  name: string,
  options: { dropHeadAndNeck?: boolean } = {}
): THREE.AnimationClip => {
  const bones = new Map<string, THREE.Bone | null>()
  root.traverse((node) => {
    if (!(node as THREE.Bone).isBone) return
    const key = normalizeAnimationNodeName(node.name)
    if (!key) return
    bones.set(key, bones.has(key) ? null : (node as THREE.Bone))
  })

  const clip = source.clone()
  clip.name = name
  const boundTracks: THREE.KeyframeTrack[] = []

  for (const sourceTrack of clip.tracks) {
    const separator = sourceTrack.name.lastIndexOf('.')
    if (separator <= 0 || separator === sourceTrack.name.length - 1) continue

    const targetName = sourceTrack.name.slice(0, separator)
    const propertyPath = sourceTrack.name.slice(separator)
    if (options.dropHeadAndNeck && isHeadOrNeck(targetName)) continue

    const matchingBone = bones.get(normalizeAnimationNodeName(targetName))
    const exactNode = matchingBone ?? root.getObjectByName(targetName)
    if (!exactNode) continue

    const track = sourceTrack.clone()
    track.name = `${exactNode.name}${propertyPath}`
    boundTracks.push(track)
  }

  clip.tracks = boundTracks
  return clip
}
