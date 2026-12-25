import { Euler, Quaternion, Vector3 } from 'three'
import type { Object3D } from 'three'

import { namedEyeNodes, restFrame, restLocal } from '../../../services/emote/modules/faceFrame'

/**
 * The procedural layer's offsets (see avatarDynamics.ts), added on top of the pose the mixer wrote.
 *
 * Each is a turn in the avatar's own frame, in radians, composed in three.js's XYZ Euler order: x tips the
 * part forward (a positive head x looks down), y turns it to the avatar's left, and z tips its top to the
 * avatar's right. Rigs do not agree on their bone axes (on a VRM 0.x head, x points to the avatar's right
 * and z behind it), so each turn is carried into the bone's own frame by the bone's orientation at rest,
 * read from the rig. No limb is moved here: where an arm ends up is the clip's to say.
 */
export type BoneOffsets = Record<string, { x: number; y: number; z: number }>

/** The turns addBoneOffsets made, in the order it made them, so that removeBoneOffsets can take them back. */
export type AddedOffsets = ReadonlyArray<{ bone: Object3D; turn: Quaternion }>

/** The rig's bone for a channel: by its name, by the lower-case alias, or by the name whatever its case. */
const boneFor = (bones: Record<string, Object3D>, name: string): Object3D | undefined =>
  bones[name] ??
  bones[name.toLowerCase()] ??
  Object.entries(bones).find(([key]) => key.toLowerCase() === name.toLowerCase())?.[1]

const UP = new Vector3(0, 1, 0)

// The pairs of bones whose line crosses the body, left first
const ACROSS = [
  ['leftArm', 'rightArm'],
  ['leftShoulder', 'rightShoulder']
] as const

const scratchRest = new Quaternion()

/** Where a node sits in the avatar root's frame with every rotation at rest. */
const restPosition = (node: Object3D, root: Object3D): Vector3 => {
  const position = new Vector3()
  for (let n: Object3D | null = node; n && n !== root; n = n.parent) {
    position.multiply(n.scale).applyQuaternion(restLocal(n, scratchRest)).add(n.position)
  }
  return position
}

/** `front` flattened to level and normalised, or null when nothing of it is level. */
const level = (front: Vector3): Vector3 | null => {
  front.y = 0
  return front.lengthSq() > 1e-8 ? front.normalize() : null
}

/**
 * The way the avatar faces, level, in its root's frame: its left crossed with up, where its left runs from
 * the right arm to the left one (or shoulder to shoulder), and for a rig with neither, from its head to its
 * eyes. Read at rest, so it does not depend on the clip or on how the root is turned. Null when none tells.
 */
const readFront = (root: Object3D, bones: Record<string, Object3D>): Vector3 | null => {
  for (const [leftName, rightName] of ACROSS) {
    const left = boneFor(bones, leftName)
    const right = boneFor(bones, rightName)
    if (!left || !right) continue
    const front = level(restPosition(left, root).sub(restPosition(right, root)).cross(UP))
    if (front) return front
  }

  const head = boneFor(bones, 'Head')
  if (!head) return null
  const named = [boneFor(bones, 'leftEye'), boneFor(bones, 'rightEye')].filter((eye): eye is Object3D => !!eye)
  const eyes = named.length > 0 ? named : namedEyeNodes(head)
  if (eyes.length === 0) return null
  const middle = new Vector3()
  for (const eye of eyes) middle.add(restPosition(eye, root))
  return level(middle.divideScalar(eyes.length).sub(restPosition(head, root)))
}

// Read once per rig, keyed by the bones the avatar registered, which are replaced with it
const fronts = new WeakMap<object, Vector3 | null>()

const frontFor = (root: Object3D, bones: Record<string, Object3D>): Vector3 | null => {
  let front = fronts.get(bones)
  if (front === undefined) {
    front = readFront(root, bones)
    fronts.set(bones, front)
  }
  return front
}

const scratchEuler = new Euler()
const scratchAxes = new Quaternion()
const scratchInverse = new Quaternion()

/**
 * Adds the offsets to the rig and returns what it turned, so it can be taken off again. A bone the rig does
 * not have is skipped. A rig whose facing cannot be read keeps the offsets about its bones' own axes.
 */
export const addBoneOffsets = (root: Object3D, bones: Record<string, Object3D>, offsets: BoneOffsets): AddedOffsets => {
  const added: Array<{ bone: Object3D; turn: Quaternion }> = []
  for (const [name, { x, y, z }] of Object.entries(offsets)) {
    const bone = boneFor(bones, name)
    if (!bone) continue

    const turn = new Quaternion().setFromEuler(scratchEuler.set(x, y, z, 'XYZ'))
    const front = frontFor(root, bones)
    if (front) {
      // From the avatar's axes (+z its front) into the bone's own, as the bone sits at rest
      scratchAxes
        .setFromAxisAngle(UP, Math.atan2(front.x, front.z))
        .premultiply(scratchInverse.copy(restFrame(bone, root)).invert())
      turn.premultiply(scratchAxes).multiply(scratchInverse.copy(scratchAxes).invert())
    }
    bone.quaternion.multiply(turn)
    added.push({ bone, turn })
  }
  return added
}

/** Takes off what addBoneOffsets put on. */
export const removeBoneOffsets = (added: AddedOffsets): void => {
  // Last first: two channels can name one bone, and turns do not commute
  for (let i = added.length - 1; i >= 0; i--) {
    added[i].bone.quaternion.multiply(scratchInverse.copy(added[i].turn).invert())
  }
}
