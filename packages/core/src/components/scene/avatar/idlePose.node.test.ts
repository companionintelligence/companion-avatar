import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  BodyMotion,
  Shape,
  VRM_HUMAN_BONES,
  measureClips,
  resolveBones,
  type BodyStep,
  type NodeLike
} from '@ci-avatar/engine'
import { VRMHumanoid, type VRM, type VRMCore, type VRMHumanBones } from '@pixiv/three-vrm'
import { VRMAnimationLoaderPlugin, createVRMAnimationClip, type VRMAnimation } from '@pixiv/three-vrm-animation'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { describe, expect, it } from 'vitest'

import { AvatarOptions, isFeminineAvatar, isRocketboxAvatar } from './AvatarOptions'
import { bipedBodyTracks } from './animationTrackBinding'
import { addBoneOffsets, removeBoneOffsets, type AddedOffsets, type BoneOffsets } from './boneOffsets'
import { turnToFront } from './headLocate'
import { bindClip, rigOf } from './motionLibrary'
import { bindTracksToRawBones, captureBoneRests } from './vrmaRetarget'
import { getAvatarCatalog, getIdleClip } from '../../../services/animation/config/animationClips'
import { AvatarDynamicsEngine, type ConversationState } from '../../../services/emote/avatarDynamics'
import { speechNodOffset } from '../../../services/emote/modules/speechNods'

// How every shipped avatar stands at idle and turns on top of it, read from the files: its idle clip bound
// and posed as AvatarModel does it, with the dynamics engine's offsets on top. Rigs do not agree on their
// bone axes: turned about those, the same numbers put one avatar's hands behind its back and held
// another's out to its sides, and tipped a VRM 0.x head down for a pointer above it.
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
  loader.setMeshoptDecoder(MeshoptDecoder)
  if (path.endsWith('.vrma')) loader.register((parser) => new VRMAnimationLoaderPlugin(parser))
  return loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer, '')
}

/** An avatar with its idle clip bound to it as AvatarModel binds it, and the bones the app would find. */
const loadAtIdle = async (url: string) => {
  const { gltf, scene, nodes } = loadSkeleton(url)
  const isVRM = url.endsWith('.vrm')
  const idle = getIdleClip(getAvatarCatalog(isVRM, isFeminineAvatar(url), isRocketboxAvatar(url)))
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
    const animation = idle.fileAnimation
      ? source.animations.find((candidate) => candidate.name === idle.fileAnimation)
      : source.animations[0]
    if (!animation) throw new Error(`${idle.path} has no ${idle.fileAnimation}`)
    turnToFront(scene)
    clip = bindClip(animation, source.scene, scene, idle.name)
    if (idle.fileAnimation) clip.tracks = bipedBodyTracks(clip.tracks)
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

  // As AvatarModel does before any animation runs: the offsets read each bone's rest from it
  for (const node of [...all, ...Object.values(bones)]) {
    if ((node as THREE.Bone).isBone) node.userData.initialRotation ??= node.rotation.clone()
  }
  scene.updateMatrixWorld(true)
  const worldOf = (slot: string) => bones[slot].getWorldQuaternion(new THREE.Quaternion())
  const restOf = new Map(['head', 'leftShoulder', 'rightShoulder'].map((slot) => [slot, worldOf(slot)]))
  /**
   * Where a bone now points the direction that was `axis` in the world at rest. Every avatar faces +z once
   * it has loaded, so at rest +z is the way it faces, +x its left and +y up.
   */
  const pointing = (slot: string, axis: 'x' | '-x' | 'z') =>
    new THREE.Vector3(axis === 'x' ? 1 : axis === '-x' ? -1 : 0, 0, axis === 'z' ? 1 : 0)
      .applyQuaternion(restOf.get(slot)!.clone().invert())
      .applyQuaternion(worldOf(slot))

  const mixer = new THREE.AnimationMixer(scene)
  const action = mixer.clipAction(clip)
  action.play()
  let added: AddedOffsets = []
  /**
   * Poses the clip a fraction of the way through. The last offsets come off first, as in the app: the mixer
   * only rewrites a bone whose value changed.
   */
  const pose = (fraction: number) => {
    removeBoneOffsets(added)
    added = []
    action.time = fraction * clip.duration
    mixer.update(0)
    scene.updateMatrixWorld(true)
  }
  /** Puts the procedural offsets on top of the pose. */
  const offset = (offsets: BoneOffsets) => {
    added = addBoneOffsets(scene, bones, offsets)
    scene.updateMatrixWorld(true)
  }
  /**
   * Where the head is turned, in degrees: how far its face looks up, how far it is turned to the avatar's
   * left, and how far its top is tipped to the avatar's right (its left ear is then the higher one).
   */
  const head = () => {
    const face = pointing('head', 'z')
    return {
      up: THREE.MathUtils.radToDeg(Math.asin(face.y)),
      toLeft: THREE.MathUtils.radToDeg(Math.atan2(face.x, face.z)),
      tipRight: THREE.MathUtils.radToDeg(Math.asin(pointing('head', 'x').y))
    }
  }
  return { scene, humanoid, mixer, bones, pose, offset, head, pointing }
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

describe('every shipped avatar told what to do', async () => {
  const [female, male] = await Promise.all(
    ['female', 'male'].map(async (set) => {
      const { animations, scene } = await parse(`/assets/animations/rocketbox/rocketbox-anims-${set}.glb`)
      return measureClips(animations, scene)!
    })
  )
  const still: BodyStep = {
    place: { x: 0, z: 0, yaw: 0 },
    posture: 'stand',
    progress: 0,
    seat: 0.48,
    size: 1,
    gesture: 0
  }
  const setsOff: Record<string, (seconds: number) => BodyStep> = {
    // As the walker gets up to its usual pace.
    'to walk': (seconds) => {
      const z = seconds < 0.4 ? 1.3 * seconds ** 2 : 0.208 + 1.05 * (seconds - 0.4)
      return { ...still, place: { x: 0, z, yaw: 0 } }
    },
    'to turn left': (seconds) => ({ ...still, place: { x: 0, z: 0, yaw: 2 * seconds } }),
    'to turn right': (seconds) => ({ ...still, place: { x: 0, z: 0, yaw: -2 * seconds } })
  }

  const loadBody = async (url: string) => {
    const loaded = await loadAtIdle(url)
    const { scene, humanoid, pose } = loaded
    const rig = rigOf(scene, humanoid && ({ humanoid } as VRM))!
    const body = new BodyMotion(rig, isFeminineAvatar(url) ? female : male, new Shape(rig, scene))
    pose(0)
    return { ...loaded, body }
  }

  // Beside it, a face would be off the middle of a phone. The clips rest on one leg, up to 7 cm from between the feet.
  it.each(AVATARS)('%s: has its head over its own spot', async (url) => {
    const { scene, mixer, bones, body } = await loadBody(url)
    const seconds = 20
    let across = 0
    for (let i = 0; i < seconds * 10; i++) {
      body.restore()
      mixer.update(1 / 10)
      body.update(1 / 10, still)
      scene.updateMatrixWorld(true)
      across += bones.head.getWorldPosition(new THREE.Vector3()).x / (seconds * 10)
    }
    expect(Math.abs(across)).toBeLessThan(0.02)
  })

  // The walk comes in over the idle within a few frames. If the two had an arm rolled about its length differently,
  // it would swing out and back on the way from one to the other.
  it.each(AVATARS)('%s: sets off with its hands by its sides', async (url) => {
    const { scene, mixer, bones, body } = await loadBody(url)
    for (const [way, step] of Object.entries(setsOff)) {
      const last: Record<string, THREE.Vector3> = {}
      let fastest = 0
      for (let i = -30; i < 45; i++) {
        body.restore()
        mixer.update(1 / 60)
        body.update(1 / 60, step(Math.max(0, i) / 60))
        scene.updateMatrixWorld(true)
        for (const slot of ['leftHand', 'rightHand']) {
          const at = bones[slot].getWorldPosition(new THREE.Vector3())
          if (i > 0) fastest = Math.max(fastest, at.distanceTo(last[slot]) * 60)
          last[slot] = at
        }
      }
      expect(fastest, way).toBeLessThan(2.3)
    }
  })

  it.each(AVATARS)('%s: puts up either hand, points with it and lays it on a thing', async (url) => {
    const { scene, bones, pose, body } = await loadBody(url)
    const at = (slot: string) => bones[slot].getWorldPosition(new THREE.Vector3())
    const hold = (step: Partial<BodyStep>) => {
      for (let i = 0; i < 25; i++) {
        body.restore()
        pose(0)
        body.update(1 / 15, { ...still, ...step })
      }
      scene.updateMatrixWorld(true)
    }
    for (const side of ['left', 'right'] as const) {
      const out = side === 'left' ? 1 : -1
      hold({ palm: { way: 'up', hand: side } })
      const arm = at(`${side}Arm`).distanceTo(at(`${side}ForeArm`)) + at(`${side}ForeArm`).distanceTo(at(`${side}Hand`))
      expect((at(`${side}Hand`).y - at(`${side}Arm`).y) / arm, `${side} hand up`).toBeGreaterThan(0.9)

      const point = new THREE.Vector3(out * 1.2, 1.1, 1.6)
      hold({ point })
      const [way, aim] = [at(`${side}Hand`), point.clone()].map((to) => to.sub(at(`${side}Arm`)))
      expect(way.angleTo(aim), `${side} hand pointing`).toBeLessThan(0.3)

      const touch = new THREE.Vector3(out * 0.25, 0.95, 0.42)
      hold({ touch })
      expect(body.palm(side).distanceTo(touch), `${side} hand on a thing`).toBeLessThan(0.11)
    }
  })
})

/** The offsets once the head has settled on the pointer in a state: after a whole number of breaths, in any of them. */
const settled = (pointerX: number, pointerY: number, conversationState: ConversationState = 'idle') =>
  new AvatarDynamicsEngine().update({
    elapsedTime: 1.7,
    delta: 40 * Math.PI,
    pointerX,
    pointerY,
    conversationState
  }).boneRotations

describe('every shipped avatar turns the same way', () => {
  const TURN = 0.2
  const ON = THREE.MathUtils.radToDeg(TURN)

  it.each(AVATARS)('%s: x tips its face down, y turns it to its left, z tips its top to its right', async (url) => {
    const { bones, pose, offset, head } = await loadAtIdle(url)
    // Erik and Maya have no upper chest bone, so their Spine2 channel moves nothing
    const turned = ['Head', 'Neck', 'Spine2'].filter((slot) => bones[slot.toLowerCase()])
    expect(turned).toContain('Head')
    expect(turned).toContain('Neck')

    for (const slot of turned) {
      const read = (turn: Partial<{ x: number; y: number; z: number }>) => {
        pose(0.3)
        const before = head()
        offset({ [slot]: { x: 0, y: 0, z: 0, ...turn } })
        const after = head()
        return {
          up: after.up - before.up,
          toLeft: after.toLeft - before.toLeft,
          tipRight: after.tipRight - before.tipRight
        }
      }
      // The clip leans the chain a little, so a turn is near the full angle and not exactly it
      expect(read({ x: TURN }).up, `${slot} x`).toBeLessThan(-0.8 * ON)
      expect(read({ y: TURN }).toLeft, `${slot} y`).toBeGreaterThan(0.8 * ON)
      expect(read({ z: TURN }).tipRight, `${slot} z`).toBeGreaterThan(0.8 * ON)
    }
  })

  // At rest, before the clip is posed: Maya's file maps a shoulder blade as the upper arm, so the bone it
  // calls a shoulder is an arm, which hangs down in the idle clip
  it.each(AVATARS)('%s: the breathing shoulders rise together', async (url) => {
    const { offset, pointing } = await loadAtIdle(url)
    // The heights of the points out to each side of the shoulder joints
    const ends = () => [pointing('leftShoulder', 'x').y, pointing('rightShoulder', '-x').y]
    const before = ends()
    offset({ LeftShoulder: { x: 0, y: 0, z: TURN }, RightShoulder: { x: 0, y: 0, z: -TURN } })

    const [left, right] = ends().map((y, i) => y - before[i])
    expect(left, 'left').toBeGreaterThan(0.8 * TURN)
    expect(right, 'right').toBeGreaterThan(0.8 * TURN)
  })

  it.each(AVATARS)('%s: follows the pointer, looks down to listen and up to think', async (url) => {
    const { pose, offset, head } = await loadAtIdle(url)
    const at = (offsets: BoneOffsets) => {
      pose(0.3)
      offset(offsets)
      return head()
    }
    const idle = at(settled(0, 0))
    const listening = at(settled(0, 0, 'listening'))
    const thinking = at(settled(0, 0, 'thinking'))

    // pointerY and pointerX are +1 at the top and right of the screen; the avatar's left is the right
    expect(at(settled(0, 1)).up - at(settled(0, -1)).up, 'pointer above and below').toBeGreaterThan(18)
    expect(at(settled(1, 0)).toLeft - at(settled(-1, 0)).toLeft, 'pointer right and left').toBeGreaterThan(30)
    expect(listening.up - idle.up, 'listening').toBeLessThan(-2)
    expect(thinking.up - idle.up, 'thinking').toBeGreaterThan(2)
    // Listening also tips the head, to the avatar's left
    expect(listening.tipRight - idle.tipRight, 'listening tilt').toBeLessThan(-0.8)
  })

  it.each(AVATARS)('%s: a speech nod dips the face', async (url) => {
    const { pose, offset, head } = await loadAtIdle(url)
    const nod = speechNodOffset({ tMs: 1175, speakingSinceMs: 0, phraseEndsMs: [1000] })
    expect(nod.pitchRad).toBeGreaterThan(0.02)

    pose(0.3)
    const before = head().up
    offset({ Head: { x: nod.pitchRad, y: 0, z: 0 } })
    expect(head().up - before).toBeLessThan(-0.8 * THREE.MathUtils.radToDeg(nod.pitchRad))
  })
})
