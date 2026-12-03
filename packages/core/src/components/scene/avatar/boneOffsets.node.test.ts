import { Bone, Euler, Object3D, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { addBoneOffsets, removeBoneOffsets, type BoneOffsets } from './boneOffsets'

// The turns on skeletons whose bone axes have nothing to do with the avatar's, facing any way. The shipped
// avatars are checked in idlePose.node.test.ts.

// Where the joints sit in the avatar's own frame: +x its left, +y up, +z the way it faces
const JOINTS: ReadonlyArray<readonly [name: string, parent: string | null, at: readonly [number, number, number]]> = [
  ['hips', null, [0, 1, 0]],
  ['Spine2', 'hips', [0, 1.3, 0]],
  ['LeftShoulder', 'Spine2', [0.04, 1.4, 0]],
  ['leftArm', 'LeftShoulder', [0.17, 1.4, -0.01]],
  ['RightShoulder', 'Spine2', [-0.04, 1.4, 0]],
  ['rightArm', 'RightShoulder', [-0.17, 1.4, -0.01]],
  ['Neck', 'Spine2', [0, 1.45, 0.01]],
  ['Head', 'Neck', [0, 1.55, 0.02]],
  ['leftEye', 'Head', [0.03, 1.6, 0.1]],
  ['rightEye', 'Head', [-0.03, 1.6, 0.1]]
]

const OFFSETS: BoneOffsets = {
  Spine2: { x: 0.1, y: -0.2, z: 0.05 },
  LeftShoulder: { x: 0, y: 0, z: 0.1 },
  RightShoulder: { x: 0, y: 0, z: -0.1 },
  Neck: { x: -0.15, y: 0.1, z: 0 },
  Head: { x: 0.2, y: 0.3, z: -0.1 }
}

/** A repeatable stream of numbers in [-1, 1]. */
const stream = (seed: number) => () => {
  seed = (seed * 48271) % 2147483647
  return (seed / 2147483647) * 2 - 1
}

/**
 * An avatar facing `facing` radians from +z in its root's frame, with every bone's own axes turned some
 * arbitrary way, under a root turned `rootTurn` in the world (as a VRM 0.x root is turned 180 degrees).
 */
const buildRig = ({ facing = 0, rootTurn = 0, seed = 1 } = {}) => {
  const random = stream(seed)
  const up = new Vector3(0, 1, 0)
  const root = new Object3D()
  root.rotation.y = rootTurn
  const bones: Record<string, Bone> = {}
  const rest = new Map<string, { position: Vector3; turn: Quaternion }>()
  for (const [name, parent, at] of JOINTS) {
    const bone = new Bone()
    bone.name = name
    // The bone's place and axes in the root's frame
    const position = new Vector3(...at).applyAxisAngle(up, facing)
    const turn = new Quaternion(random(), random(), random(), random()).normalize()
    const from = parent ? rest.get(parent)! : { position: new Vector3(), turn: new Quaternion() }
    bone.position.copy(position).sub(from.position).applyQuaternion(from.turn.clone().invert())
    bone.quaternion.copy(from.turn.clone().invert().multiply(turn))
    ;(parent ? bones[parent] : root).add(bone)
    rest.set(name, { position, turn })
    bones[name] = bone
  }
  for (const bone of Object.values(bones)) bone.userData.initialRotation = bone.rotation.clone()
  root.updateMatrixWorld(true)

  /** The avatar's own frame in the world. */
  const frame = new Quaternion().setFromAxisAngle(up, rootTurn + facing)
  const worldOf = (bone: Object3D) => bone.getWorldQuaternion(new Quaternion())
  return { root, bones, frame, worldOf }
}

const removeEyes = (bones: Record<string, Bone>) => {
  for (const name of ['leftEye', 'rightEye']) {
    bones[name].removeFromParent()
    delete bones[name]
  }
}

/** The turn an offset stands for, in the world: the avatar's frame, then the offset, then back. */
const inTheWorld = (frame: Quaternion, { x, y, z }: BoneOffsets[string]) =>
  frame
    .clone()
    .multiply(new Quaternion().setFromEuler(new Euler(x, y, z, 'XYZ')))
    .multiply(frame.clone().invert())

const degreesBetween = (a: Quaternion, b: Quaternion) => (a.angleTo(b) * 180) / Math.PI

const RIGS = [
  { facing: 0, rootTurn: 0, seed: 3 },
  { facing: Math.PI, rootTurn: Math.PI, seed: 5 },
  { facing: Math.PI / 2, rootTurn: 0.4, seed: 7 },
  { facing: -2.1, rootTurn: -1, seed: 11 }
]

describe('addBoneOffsets', () => {
  it.each(RIGS)('turns each bone in the avatar frame, facing $facing under a root turned $rootTurn', (options) => {
    for (const name of Object.keys(OFFSETS)) {
      const { root, bones, frame, worldOf } = buildRig(options)
      const before = worldOf(bones[name])
      addBoneOffsets(root, bones, { [name]: OFFSETS[name] })
      root.updateMatrixWorld(true)

      expect(degreesBetween(worldOf(bones[name]), inTheWorld(frame, OFFSETS[name]).multiply(before)), name).toBeLessThan(
        1e-4
      )
    }
  })

  it('turns in the avatar frame as the bone carries it once the clip has posed it', () => {
    const { root, bones, frame, worldOf } = buildRig({ facing: Math.PI, rootTurn: Math.PI, seed: 13 })
    const rested = worldOf(bones.Head)
    // The clip turns the whole body, head with it
    bones.hips.quaternion.premultiply(new Quaternion().setFromEuler(new Euler(0.3, 1.2, -0.2)))
    root.updateMatrixWorld(true)
    const posed = worldOf(bones.Head)
    const carried = posed.clone().multiply(rested.clone().invert()).multiply(frame)

    addBoneOffsets(root, bones, { Head: OFFSETS.Head })
    root.updateMatrixWorld(true)

    expect(degreesBetween(worldOf(bones.Head), inTheWorld(carried, OFFSETS.Head).multiply(posed))).toBeLessThan(1e-4)
  })

  // What the facing can be read from, one source at a time. A bone left out of the map is one the rig did
  // not resolve; eyes are also found by name under the head, so a rig without them has none at all.
  it.each([
    { source: 'the arms', unmapped: ['LeftShoulder', 'RightShoulder'], eyes: false },
    { source: 'the shoulders', unmapped: ['leftArm', 'rightArm'], eyes: false },
    { source: 'the eyes', unmapped: ['leftArm', 'rightArm', 'LeftShoulder', 'RightShoulder'], eyes: true }
  ])('reads the facing from $source alone', ({ unmapped, eyes }) => {
    const { root, bones, frame, worldOf } = buildRig({ facing: 2, seed: 17 })
    for (const name of unmapped) delete bones[name]
    if (!eyes) removeEyes(bones)
    const before = worldOf(bones.Head)
    addBoneOffsets(root, bones, { Head: OFFSETS.Head })
    root.updateMatrixWorld(true)

    expect(degreesBetween(worldOf(bones.Head), inTheWorld(frame, OFFSETS.Head).multiply(before))).toBeLessThan(1e-4)
  })

  it('turns about the bone itself when nothing says which way the rig faces', () => {
    const { root, bones } = buildRig({ seed: 23 })
    for (const name of ['leftArm', 'rightArm', 'LeftShoulder', 'RightShoulder']) delete bones[name]
    removeEyes(bones)
    const before = bones.Head.quaternion.clone()
    addBoneOffsets(root, bones, { Head: OFFSETS.Head })

    const { x, y, z } = OFFSETS.Head
    const expected = before.multiply(new Quaternion().setFromEuler(new Euler(x, y, z, 'XYZ')))
    expect(degreesBetween(bones.Head.quaternion, expected)).toBeLessThan(1e-4)
  })

  it('skips channels the rig has no bone for', () => {
    const { root, bones } = buildRig()
    const added = addBoneOffsets(root, bones, { Spine1: { x: 0.1, y: 0, z: 0 }, Tail: { x: 0.1, y: 0, z: 0 } })
    expect(added).toHaveLength(0)
  })
})

describe('removeBoneOffsets', () => {
  it('leaves the rig as it was, also where two channels turn one bone', () => {
    const { root, bones } = buildRig({ facing: 1, seed: 29 })
    // As on a rig with one chest bone, which answers to both names
    const rig: Record<string, Bone> = { ...bones, Spine1: bones.Spine2 }
    const posed = Object.values(bones).map((bone) => bone.quaternion.clone())

    for (let frame = 0; frame < 3; frame++) {
      removeBoneOffsets(addBoneOffsets(root, rig, { ...OFFSETS, Spine1: { x: 0.4, y: 0.3, z: 0.2 } }))
    }

    Object.values(bones).forEach((bone, i) => {
      expect(degreesBetween(bone.quaternion, posed[i]), bone.name).toBeLessThan(1e-4)
    })
  })
})
