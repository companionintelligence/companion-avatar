import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { VRM_HUMAN_BONES, resolveBones, type NodeLike } from '@ci-avatar/engine'
import { VRMHumanoid, type VRMCore, type VRMHumanBones } from '@pixiv/three-vrm'
import { VRMAnimationLoaderPlugin, createVRMAnimationClip, type VRMAnimation } from '@pixiv/three-vrm-animation'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'

import { AvatarOptions } from './AvatarOptions'
import { bindAnimationClipToModel } from './animationTrackBinding'
import { addBoneOffsets, removeBoneOffsets, type BoneOffsets } from './boneOffsets'
import { bindTracksToRawBones, captureBoneRests } from './vrmaRetarget'
import { getAvatarCatalog, getIdleClip } from '../../../services/animation/config/animationClips'
import { AvatarDynamicsEngine, type ConversationState } from '../../../services/emote/avatarDynamics'

// How every shipped avatar stands at idle, read from the files: its idle clip bound and posed as
// AvatarModel does it, with the dynamics engine's offsets on top. Those offsets are about each bone's own
// axes, which rigs do not agree on: on the arms, the same numbers put one avatar's hands behind its back
// and held another's out to its sides.
const ASSETS = fileURLToPath(new URL('../../../../../../assets/', import.meta.url))
const AVATARS = [...new Set<string>(Object.values(AvatarOptions))]
const ARM_SLOTS = ['leftArm', 'leftForeArm', 'leftHand', 'rightArm', 'rightForeArm', 'rightHand']

interface Gltf {
  nodes: Array<{
    name?: string
    children?: number[]
    matrix?: number[]
    translation?: number[]
    rotation?: number[]
    scale?: number[]
  }>
  scene?: number
  scenes: Array<{ nodes: number[] }>
  skins?: Array<{ joints: number[] }>
  extensions?: {
    VRM?: { humanoid: { humanBones: Array<{ bone: string; node: number }> } }
    VRMC_vrm?: { humanoid: { humanBones: Record<string, { node: number }> } }
  }
}

// VRM 0.x names two thumb bones differently from VRM 1.0, and three-vrm renames them as it loads
const THUMBS: Record<string, string> = {
  leftThumbProximal: 'leftThumbMetacarpal',
  leftThumbIntermediate: 'leftThumbProximal',
  rightThumbProximal: 'rightThumbMetacarpal',
  rightThumbIntermediate: 'rightThumbProximal'
}

/** A model's node tree as GLTFLoader builds it (skin joints become bones), without its meshes and textures. */
const loadSkeleton = (url: string) => {
  const bytes = readFileSync(`${ASSETS}${url.slice('/assets/'.length)}`)
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as Gltf
  const joints = new Set((gltf.skins ?? []).flatMap((skin) => skin.joints))
  const nodes = gltf.nodes.map((definition, index) => {
    const node = joints.has(index) ? new THREE.Bone() : new THREE.Object3D()
    node.name = THREE.PropertyBinding.sanitizeNodeName(definition.name ?? '')
    if (definition.matrix) {
      new THREE.Matrix4().fromArray(definition.matrix).decompose(node.position, node.quaternion, node.scale)
    } else {
      if (definition.translation) node.position.fromArray(definition.translation)
      if (definition.rotation) node.quaternion.fromArray(definition.rotation)
      if (definition.scale) node.scale.fromArray(definition.scale)
    }
    return node
  })
  gltf.nodes.forEach((definition, index) => definition.children?.forEach((child) => nodes[index].add(nodes[child])))
  const scene = new THREE.Group()
  for (const index of gltf.scenes[gltf.scene ?? 0].nodes) scene.add(nodes[index])
  scene.updateMatrixWorld(true)
  return { gltf, scene, nodes }
}

const parse = (path: string) => {
  const bytes = readFileSync(`${ASSETS}${path.slice('/assets/'.length)}`)
  const loader = new GLTFLoader()
  if (path.endsWith('.vrma')) loader.register((parser) => new VRMAnimationLoaderPlugin(parser))
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '')
}

/** An avatar with its idle clip bound to it as AvatarModel binds it, and the bones the app would find. */
const loadAtIdle = async (url: string) => {
  const { gltf, scene, nodes } = loadSkeleton(url)
  const isVRM = url.endsWith('.vrm')
  const idle = getIdleClip(getAvatarCatalog(isVRM, /female|woman/i.test(url)))
  const source = await parse(idle.path)

  let clip: THREE.AnimationClip
  let humanoid: VRMHumanoid | undefined
  if (isVRM) {
    const { VRM, VRMC_vrm } = gltf.extensions!
    const humanBones: Record<string, { node: THREE.Object3D }> = {}
    for (const { bone, node } of VRM?.humanoid.humanBones ?? []) {
      if (node >= 0) humanBones[THUMBS[bone] ?? bone] = { node: nodes[node] }
    }
    for (const [bone, { node }] of Object.entries(VRMC_vrm?.humanoid.humanBones ?? {})) {
      humanBones[bone] = { node: nodes[node] }
    }
    humanoid = new VRMHumanoid(humanBones as unknown as VRMHumanBones)
    scene.add(humanoid.normalizedHumanBonesRoot)
    const rests = captureBoneRests({ scene, humanoid })
    clip = createVRMAnimationClip((source.userData as { vrmAnimations: VRMAnimation[] }).vrmAnimations[0], {
      humanoid,
      meta: { metaVersion: VRM ? '0' : '1' }
    } as unknown as VRMCore)
    clip.tracks = bindTracksToRawBones(clip.tracks, rests).filter((track) => !/neck|head/i.test(track.name))
    // VRMUtils.rotateVRM0
    if (VRM) scene.rotation.y = Math.PI
  } else {
    clip = bindAnimationClipToModel(source.animations[0], scene, idle.name, {
      sourceRoot: source.scene,
      dropHeadAndNeck: true
    })
  }

  const all: THREE.Object3D[] = []
  scene.traverse((node) => all.push(node))
  const bones = resolveBones(all as unknown as NodeLike[], {
    humanoid: humanoid
      ? (slot) => {
          const name = VRM_HUMAN_BONES[slot]
          return name ? (humanoid.getRawBoneNode(name as never) as unknown as NodeLike | null) : null
        }
      : undefined
  }) as unknown as Record<string, THREE.Object3D>

  const mixer = new THREE.AnimationMixer(scene)
  const action = mixer.clipAction(clip)
  action.play()
  let added: BoneOffsets = {}
  /**
   * Poses the clip a fraction of the way through. The last offsets come off first, as in the app: the mixer
   * only rewrites a bone whose value changed.
   */
  const pose = (fraction: number) => {
    removeBoneOffsets(bones, added)
    added = {}
    action.time = fraction * clip.duration
    mixer.update(0)
    scene.updateMatrixWorld(true)
  }
  /** Puts the procedural offsets on top of the pose. */
  const offset = (offsets: BoneOffsets) => {
    added = addBoneOffsets(bones, offsets)
    scene.updateMatrixWorld(true)
  }
  return { bones, pose, offset }
}

const STATES: ConversationState[] = ['idle', 'listening', 'thinking', 'speaking']

/** What the app adds to the pose at some moments of an idle session. */
const offsetsAt = (elapsedTime: number, conversationState: ConversationState) =>
  new AvatarDynamicsEngine().update({ elapsedTime, delta: 1 / 60, pointerX: 0.4, pointerY: -0.3, conversationState })
    .boneRotations

/**
 * Where the arms are, in the avatar's own frame: left runs from the right shoulder to the left one, and
 * forward is left × up.
 */
const armsOf = (bones: Record<string, THREE.Object3D>) => {
  const at = (slot: string) => bones[slot].getWorldPosition(new THREE.Vector3())
  const up = new THREE.Vector3(0, 1, 0)
  const left = at('leftArm').sub(at('rightArm')).normalize()
  const forward = left.clone().cross(up).normalize()
  /** Degrees from hanging straight down, towards `axis`. */
  const lean = (v: THREE.Vector3, axis: THREE.Vector3) => THREE.MathUtils.radToDeg(Math.atan2(v.dot(axis), -v.dot(up)))

  return (['left', 'right'] as const).map((side) => {
    const outward = side === 'left' ? left : left.clone().negate()
    const shoulder = at(`${side}Arm`)
    const elbow = at(`${side}ForeArm`)
    const hand = at(`${side}Hand`)
    return {
      side,
      upperArmOut: lean(elbow.clone().sub(shoulder), outward),
      forearmForward: lean(hand.clone().sub(elbow), forward),
      handAheadOfHips: hand.clone().sub(at('hips')).dot(forward)
    }
  })
}

describe('every shipped avatar at idle', () => {
  it.each(AVATARS)('%s: the procedural layer leaves the arms where the clip put them', async (url) => {
    const { bones, pose, offset } = await loadAtIdle(url)
    for (const slot of ARM_SLOTS) expect(bones[slot], slot).toBeDefined()

    for (const [i, state] of STATES.entries()) {
      pose(i / STATES.length)
      const posed = ARM_SLOTS.map((slot) => bones[slot].quaternion.clone())
      offset(offsetsAt(1.7 + i * 2.3, state))
      ARM_SLOTS.forEach((slot, k) => {
        expect(
          THREE.MathUtils.radToDeg(bones[slot].quaternion.angleTo(posed[k])),
          `${slot} while ${state}`
        ).toBeLessThan(0.1)
      })
    }
  })

  // Read with the offsets on, as it is drawn. The hips joint sits in the middle of the pelvis, so a hand
  // that hangs beside the thigh reads within a few centimetres of it.
  it.each(AVATARS)('%s: the arms hang by its sides', async (url) => {
    const { bones, pose, offset } = await loadAtIdle(url)

    for (const fraction of [0.15, 0.45, 0.75]) {
      pose(fraction)
      offset(offsetsAt(fraction * 10, 'idle'))
      for (const { side, upperArmOut, forearmForward, handAheadOfHips } of armsOf(bones)) {
        expect(handAheadOfHips, `${side} hand is behind the back`).toBeGreaterThan(-0.08)
        expect(forearmForward, `${side} forearm angles back`).toBeGreaterThan(0)
        expect(upperArmOut, `${side} upper arm is pulled in behind the body`).toBeGreaterThan(0)
        expect(upperArmOut, `${side} arm is held out`).toBeLessThan(25)
      }
    }
  })
})
