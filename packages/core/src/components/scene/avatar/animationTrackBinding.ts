import * as THREE from 'three'

import { fitArms } from './armFit'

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

const BIPED_BODY_JOINT = /^Bip01_(Pelvis|Spine\d?|[LR]_(Clavicle|UpperArm|Forearm|Hand|Finger\d+|Thigh|Calf|Foot|Toe0))$/

/**
 * Whether a track drives a body joint of a Biped skeleton (the Rocketbox avatars): the spine, the arms
 * and the legs, with their fingers and toes. The head, the neck and the face are left out, because the
 * gaze and face services own them. Track names read `Bip01_L_UpperArm.quaternion` once GLTFLoader has
 * replaced the spaces.
 */
export const isBipedBodyJoint = (trackName: string): boolean => {
  const dot = trackName.lastIndexOf('.')
  return dot > 0 && BIPED_BODY_JOINT.test(trackName.slice(0, dot))
}

/**
 * Unit quaternions for a rotation track. The Rocketbox clips are quantised, and some of their rotation keys
 * come out a little short of unit length, which makes a pose compare as a turn of about a degree. A glTF
 * rotation key is a unit quaternion, so each one is normalised here.
 */
const normalizeRotationKeys = (track: THREE.KeyframeTrack): THREE.KeyframeTrack => {
  if (!track.name.endsWith('.quaternion')) return track
  const { values } = track
  const rotation = new THREE.Quaternion()
  for (let i = 0; i < values.length; i += 4) rotation.fromArray(values, i).normalize().toArray(values, i)
  return track
}

/** The tracks of a Biped clip that drive the body, with their rotation keys normalised (see isBipedBodyJoint). */
export const bipedBodyTracks = (tracks: THREE.KeyframeTrack[]): THREE.KeyframeTrack[] =>
  tracks.filter((track) => isBipedBodyJoint(track.name)).map(normalizeRotationKeys)

/** The transform from a node's parent space into `root`'s space: everything between the two. */
const parentTransform = (node: THREE.Object3D, root: THREE.Object3D): THREE.Matrix4 => {
  const transform = new THREE.Matrix4()
  const local = new THREE.Matrix4()
  for (let parent = node.parent; parent && parent !== root; parent = parent.parent) {
    transform.premultiply(local.compose(parent.position, parent.quaternion, parent.scale))
  }
  return transform
}

/** Rewrites a position or rotation track, in place, from one parent space into another. */
const reframeTrack = (track: THREE.KeyframeTrack, property: string, frame: THREE.Matrix4): void => {
  const { values } = track
  if (property === '.position') {
    const position = new THREE.Vector3()
    for (let i = 0; i < values.length; i += 3) position.fromArray(values, i).applyMatrix4(frame).toArray(values, i)
  } else if (property === '.quaternion') {
    const turn = new THREE.Quaternion()
    frame.decompose(new THREE.Vector3(), turn, new THREE.Vector3())
    const rotation = new THREE.Quaternion()
    for (let i = 0; i < values.length; i += 4) rotation.fromArray(values, i).premultiply(turn).toArray(values, i)
  }
}

/**
 * Clone and bind a GLB clip to the active avatar's hierarchy. Mixamo exports often prefix
 * targets with `mixamorig:` while RPM/CI models use unprefixed names. Missing targets are
 * discarded so one clip cannot leave unresolved PropertyBinding warnings on every frame.
 *
 * Only the motion carries over: the rotation of each joint and the path of the hips. Bone
 * offsets and scales describe the rig the clip was made on, so the avatar keeps its own.
 * A joint's rotation is relative to the joint above it, and the rigs agree on those axes
 * along the spine and the legs; the arms are fitted (see fitArms).
 * The hips are different: they sit in whatever space the clip's file hangs them in, which
 * for some clips is a Z-up `Armature` in centimetres, so their tracks are converted from
 * `sourceRoot` (the clip file's scene) into the avatar's space. `grown` is how tall the avatar's
 * hips stand against the clip's own: without it a small figure hangs in the air.
 */
export const bindAnimationClipToModel = (
  source: THREE.AnimationClip,
  root: THREE.Object3D,
  name: string,
  options: { sourceRoot: THREE.Object3D; dropHeadAndNeck?: boolean; grown?: number }
): THREE.AnimationClip => {
  const bones = new Map<string, THREE.Bone | null>()
  root.traverse((node) => {
    if (!(node as THREE.Bone).isBone) return
    const key = normalizeAnimationNodeName(node.name)
    if (!key) return
    bones.set(key, bones.has(key) ? null : (node as THREE.Bone))
  })

  const { grown = 1 } = options
  // A clip file has no skin, so GLTFLoader gives its joints as plain objects rather than bones
  const sourceJoints = new Map<string, THREE.Object3D>()
  options.sourceRoot.traverse((node) => {
    const key = normalizeAnimationNodeName(node.name)
    if (!sourceJoints.has(key)) sourceJoints.set(key, node)
  })
  const sourceHips = sourceJoints.get('hips')
  const targetHips = bones.get('hips')
  const hipsFrame =
    sourceHips && targetHips
      ? parentTransform(targetHips, root)
          .invert()
          .multiply(new THREE.Matrix4().makeScale(grown, grown, grown))
          .multiply(parentTransform(sourceHips, options.sourceRoot))
      : undefined

  // Whatever is above the clip's hips only places them, and `hipsFrame` has taken that in
  const aboveHips = new Set<string>()
  for (let node = sourceHips?.parent; node && node !== options.sourceRoot; node = node.parent) aboveHips.add(node.name)

  const clip = source.clone()
  clip.name = name
  const boundTracks: THREE.KeyframeTrack[] = []

  for (const sourceTrack of clip.tracks) {
    const separator = sourceTrack.name.lastIndexOf('.')
    if (separator <= 0 || separator === sourceTrack.name.length - 1) continue

    const targetName = sourceTrack.name.slice(0, separator)
    const propertyPath = sourceTrack.name.slice(separator)
    const isHips = normalizeAnimationNodeName(targetName) === 'hips'
    // The Biped parent is already in metres. Its pelvis keys are absolute, though,
    // so a shorter skeleton still needs the path scaled to its own hip height.
    const isPelvis = targetName === 'Bip01_Pelvis'
    if (aboveHips.has(targetName)) continue
    if (propertyPath === '.scale' || (propertyPath === '.position' && !isHips && !isPelvis)) continue
    if (options.dropHeadAndNeck && isHeadOrNeck(targetName)) continue

    const matchingBone = bones.get(normalizeAnimationNodeName(targetName))
    const exactNode = matchingBone ?? root.getObjectByName(targetName)
    if (!exactNode) continue

    const track = sourceTrack.clone()
    track.name = `${exactNode.name}${propertyPath}`
    if (isHips && hipsFrame) reframeTrack(track, propertyPath, hipsFrame)
    if (isPelvis && propertyPath === '.position' && grown !== 1) {
      for (let i = 0; i < track.values.length; i++) track.values[i] *= grown
    }
    boundTracks.push(track)
  }

  clip.tracks = boundTracks
  fitArms(clip, root, bones, sourceJoints)
  return clip
}
