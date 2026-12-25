import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'

import { bindAnimationClipToModel, bipedBodyTracks, isBipedBodyJoint, normalizeAnimationNodeName } from './animationTrackBinding'

const ASSETS = fileURLToPath(new URL('../../../../../../assets/', import.meta.url))

/** Sets a rig to a clip's pose at one time, as a mixer does. */
const pose = (rig: THREE.Object3D, clip: THREE.AnimationClip, time: number): void => {
  const mixer = new THREE.AnimationMixer(rig)
  mixer.clipAction(clip).play().time = time
  mixer.update(0)
  rig.updateMatrixWorld(true)
}

/** A joint by its normalized name, so `mixamorigHips` and `Hips` are the same joint. */
const joint = (rig: THREE.Object3D, key: string): THREE.Object3D => {
  let found: THREE.Object3D | undefined
  rig.traverse((node) => {
    if (!found && normalizeAnimationNodeName(node.name) === key) found = node
  })
  if (!found) throw new Error(`no ${key} joint`)
  return found
}

const at = (rig: THREE.Object3D, key: string) => joint(rig, key).getWorldPosition(new THREE.Vector3())
const facing = (rig: THREE.Object3D, key: string) => joint(rig, key).getWorldQuaternion(new THREE.Quaternion())

describe('bindAnimationClipToModel: a centimetre clip on a metre rig', () => {
  const chain = (hips: THREE.Object3D, spine: THREE.Object3D, armature: THREE.Object3D): THREE.Group => {
    const scene = new THREE.Group()
    armature.name = 'Armature'
    scene.add(armature.add(hips.add(spine)))
    scene.updateMatrixWorld(true)
    return scene
  }

  // The clip's rig is Z-up and in centimetres: its Armature turns it upright and scales it by 0.01
  const armature = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))
  const clipRig = () => {
    const root = new THREE.Object3D()
    root.quaternion.copy(armature)
    root.scale.setScalar(0.01)
    const hips = new THREE.Object3D()
    hips.name = 'mixamorigHips'
    const spine = new THREE.Object3D()
    spine.name = 'mixamorigSpine'
    return chain(hips, spine, root)
  }

  const metreRig = () => {
    const hips = new THREE.Bone()
    hips.name = 'Hips'
    hips.position.set(0, 1, 0)
    const spine = new THREE.Bone()
    spine.name = 'Spine'
    spine.position.set(0, 0.1, 0)
    return chain(hips, spine, new THREE.Object3D())
  }

  // Standing, then turned 30 degrees, stepped 0.2 m forward and sunk 6 cm, with the spine bent
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 6)
  const upright = armature.clone().invert()
  const bend = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.3)
  const still = new THREE.Quaternion()
  const twice = (values: number[]) => [...values, ...values]
  const clip = new THREE.AnimationClip('idle', 1, [
    new THREE.VectorKeyframeTrack('mixamorigHips.position', [0, 1], [0, 0, -104, 0, 20, -98]),
    new THREE.QuaternionKeyframeTrack(
      'mixamorigHips.quaternion',
      [0, 1],
      [...upright.toArray(), ...upright.clone().multiply(turn).toArray()]
    ),
    new THREE.VectorKeyframeTrack('mixamorigHips.scale', [0, 1], twice([1, 1, 1])),
    new THREE.VectorKeyframeTrack('mixamorigSpine.position', [0, 1], twice([0, 10, 0])),
    new THREE.QuaternionKeyframeTrack('mixamorigSpine.quaternion', [0, 1], [...still.toArray(), ...bend.toArray()]),
    new THREE.QuaternionKeyframeTrack('Armature.quaternion', [0, 1], twice(armature.toArray())),
    new THREE.VectorKeyframeTrack('Armature.scale', [0, 1], twice([0.01, 0.01, 0.01]))
  ])

  const expectVector = (actual: THREE.Vector3, x: number, y: number, z: number) => {
    expect(actual.x).toBeCloseTo(x, 5)
    expect(actual.y).toBeCloseTo(y, 5)
    expect(actual.z).toBeCloseTo(z, 5)
  }
  const expectRotation = (actual: THREE.Quaternion, expected: THREE.Quaternion) =>
    expect(Math.abs(actual.dot(expected))).toBeCloseTo(1, 5)

  it('moves the hips in metres, Y-up, and keeps the target bone offsets', () => {
    const rig = metreRig()
    const bound = bindAnimationClipToModel(clip, rig, 'idle', { sourceRoot: clipRig() })

    pose(rig, bound, 0)
    expectVector(at(rig, 'hips'), 0, 1.04, 0)
    expectRotation(facing(rig, 'hips'), still)
    expectVector(at(rig, 'spine'), 0, 1.14, 0)

    pose(rig, bound, 1)
    expectVector(at(rig, 'hips'), 0, 0.98, 0.2)
    expectRotation(facing(rig, 'hips'), turn)
    expectRotation(facing(rig, 'spine'), turn.clone().multiply(bend))
    expectVector(at(rig, 'spine'), 0, 1.08, 0.2)
    expect(joint(rig, 'armature').scale.x).toBe(1)
  })

  it('carries the hips of a figure half the size half as high and half as far', () => {
    const rig = metreRig()
    const bound = bindAnimationClipToModel(clip, rig, 'idle', { sourceRoot: clipRig(), grown: 0.5 })
    pose(rig, bound, 1)
    expectVector(at(rig, 'hips'), 0, 0.49, 0.1)
    expectRotation(facing(rig, 'hips'), turn)
  })

  it('binds the hips and the joint rotations, and leaves the source clip alone', () => {
    const bound = bindAnimationClipToModel(clip, metreRig(), 'idle', { sourceRoot: clipRig() })

    expect(bound.tracks.map((track) => track.name)).toEqual(['Hips.position', 'Hips.quaternion', 'Spine.quaternion'])
    expect(clip.tracks).toHaveLength(7)
    expect(clip.tracks[0].values[2]).toBe(-104)
  })
})

/** An avatar's node tree as GLTFLoader builds it (skin joints become bones), without its meshes and textures. */
const loadSkeleton = (file: string): THREE.Object3D => {
  const bytes = readFileSync(`${ASSETS}avatars/${file}`)
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12))) as {
    nodes: Array<{ name?: string; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }>
    scenes: Array<{ nodes: number[] }>
    skins: Array<{ joints: number[] }>
  }
  const joints = new Set(gltf.skins.flatMap((skin) => skin.joints))
  const nodes = gltf.nodes.map((definition, index) => {
    const node = joints.has(index) ? new THREE.Bone() : new THREE.Object3D()
    node.name = THREE.PropertyBinding.sanitizeNodeName(definition.name ?? '')
    if (definition.translation) node.position.fromArray(definition.translation)
    if (definition.rotation) node.quaternion.fromArray(definition.rotation)
    if (definition.scale) node.scale.fromArray(definition.scale)
    return node
  })
  gltf.nodes.forEach((definition, index) => definition.children?.forEach((child) => nodes[index].add(nodes[child])))
  const scene = new THREE.Group()
  gltf.scenes[0].nodes.forEach((index) => scene.add(nodes[index]))
  scene.updateMatrixWorld(true)
  return scene
}

const loadClip = async (name: string) => {
  const bytes = readFileSync(`${ASSETS}animations/${name}.glb`)
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const gltf = await new GLTFLoader().parseAsync(buffer, '')
  return { scene: gltf.scene, clip: gltf.animations[0] }
}

const LIMBS = [
  ['hips', 'spine2'],
  ['leftarm', 'leftforearm'],
  ['leftforearm', 'lefthand'],
  ['rightarm', 'rightforearm'],
  ['rightforearm', 'righthand'],
  ['leftupleg', 'leftleg'],
  ['leftleg', 'leftfoot'],
  ['rightupleg', 'rightleg'],
  ['rightleg', 'rightfoot']
]

const MALE = '25-1-3_CI_model_male_Greg.hd.glb'
const FEMALE = '25-1-3_CI_model_female_Ash.hd.glb'

// The clip playing on the rig it was authored on is the reference for how the avatar should stand
describe('bindAnimationClipToModel: the clips and avatars that ship', () => {
  it.each([
    ['idle-stable', MALE], // centimetres, Z-up
    ['standing-idle-watch', MALE], // centimetres, Z-up
    ['walking', MALE], // centimetres, Z-up
    ['basic-idle', MALE],
    ['Waving', MALE],
    ['Talking', MALE],
    ['Talking', FEMALE],
    ['rpm/feminine/F_Standing_Idle_001', FEMALE]
  ])('%s poses %s as it poses its own rig', async (name, avatar) => {
    const source = await loadClip(name)
    const rig = loadSkeleton(avatar)
    const length = ([from, to]: string[]) => at(rig, from).distanceTo(at(rig, to))
    const restLengths = LIMBS.map(length)

    const bound = bindAnimationClipToModel(source.clip, rig, name, {
      sourceRoot: source.scene,
      dropHeadAndNeck: true
    })

    for (const fraction of [0, 0.25, 0.5, 0.75]) {
      pose(source.scene, source.clip, fraction * source.clip.duration)
      pose(rig, bound, fraction * source.clip.duration)

      expect(at(rig, 'hips').y).toBeGreaterThan(0.8)
      expect(at(rig, 'hips').y).toBeLessThan(1.2)
      expect(at(rig, 'head').y - at(rig, 'hips').y).toBeGreaterThan(0.4)
      LIMBS.forEach(([from, to], index) => {
        const wanted = at(source.scene, to).sub(at(source.scene, from))
        const got = at(rig, to).sub(at(rig, from))
        expect(THREE.MathUtils.radToDeg(got.angleTo(wanted)), `${from} at ${fraction}`).toBeLessThan(3)
        // The spine is not one bone, so its two ends move apart and together as it bends
        if (from !== 'hips') expect(length([from, to]), `length from ${from}`).toBeCloseTo(restLengths[index], 4)
      })
    }
  })
})

const degrees = THREE.MathUtils.radToDeg

// A clip's own rig rolls its limbs, and rests its collar bones, otherwise than the avatars do. Taken over as they were,
// its rotations slumped the men's shoulders, squared the women's, and wrung both.
describe('bindAnimationClipToModel: the arms of the avatars that were built with them hanging', () => {
  const PAIRS = [
    ['idle-stable', MALE],
    ['standing-idle-watch', MALE],
    ['basic-idle', MALE],
    ['Talking', MALE],
    ['Praying', MALE],
    ['basic-idle', FEMALE],
    ['Clapping', FEMALE],
    ['rpm/feminine/F_Standing_Idle_001', FEMALE],
    ['rpm/feminine/F_Talking_Variations_001', FEMALE]
  ]
  const MOMENTS = [0, 0.2, 0.4, 0.6, 0.8]
  const SIDES = ['left', 'right']

  /** The clip bound to the avatar, and what sets both the avatar and the clip's own rig to a moment of it. */
  const bind = async (name: string, avatar: string) => {
    const source = await loadClip(name)
    const rig = loadSkeleton(avatar)
    const built = loadSkeleton(avatar)
    const clip = bindAnimationClipToModel(source.clip, rig, name, { sourceRoot: source.scene, dropHeadAndNeck: true })
    const poseAt = (fraction: number) => {
      pose(source.scene, source.clip, fraction * source.clip.duration)
      pose(rig, clip, fraction * source.clip.duration)
    }
    return { rig, built, own: source.scene, clip, poseAt }
  }
  const line = (rig: THREE.Object3D, from: string, to: string) => at(rig, to).sub(at(rig, from))

  it.each(PAIRS)('%s on %s: a collar bone is where it was built while its arm hangs', async (name, avatar) => {
    const { rig, built, clip, poseAt } = await bind(name, avatar)
    const steps = Array.from({ length: Math.ceil(clip.duration * 10) }, (_, i) => i / Math.ceil(clip.duration * 10))
    for (const side of SIDES) {
      let lowest = Infinity
      let away = Infinity
      for (const fraction of steps) {
        poseAt(fraction)
        const chest = joint(rig, 'spine2').getWorldQuaternion(new THREE.Quaternion()).invert()
        const down = new THREE.Vector3(0, -1, 0).applyQuaternion(facing(built, 'spine2').invert())
        const raised = line(rig, `${side}arm`, `${side}forearm`).applyQuaternion(chest).angleTo(down)
        if (raised >= lowest) continue
        lowest = raised
        away = degrees(joint(rig, `${side}shoulder`).quaternion.angleTo(joint(built, `${side}shoulder`).quaternion))
      }
      expect(away, side).toBeLessThan(5)
    }
  })

  it.each(PAIRS)('%s on %s: the elbows bend the way they were built to', async (name, avatar) => {
    const { rig, built, poseAt } = await bind(name, avatar)
    const bend = (from: THREE.Object3D, side: string) => {
      const { x, z } = new THREE.Vector3(0, 1, 0).applyQuaternion(joint(from, `${side}forearm`).quaternion)
      return new THREE.Vector2(x, z)
    }
    for (const fraction of MOMENTS) {
      poseAt(fraction)
      for (const side of SIDES) {
        const now = bend(rig, side)
        // A straight elbow bends no way
        if (now.length() > 0.1) expect(degrees(now.angleTo(bend(built, side))), `${side} at ${fraction}`).toBeLessThan(6)
      }
    }
  })

  it.each(PAIRS)('%s on %s: the hands and the fingers are held as in the clip', async (name, avatar) => {
    const { rig, own, poseAt } = await bind(name, avatar)
    for (const fraction of MOMENTS) {
      poseAt(fraction)
      for (const side of SIDES) {
        const off = (from: string, to: string) => degrees(line(rig, side + from, side + to).angleTo(line(own, side + from, side + to)))
        expect(off('handindex1', 'handpinky1'), `${side} knuckles at ${fraction}`).toBeLessThan(6)
        expect(off('handindex1', 'handindex2'), `${side} first finger at ${fraction}`).toBeLessThan(2)
      }
    }
  })

  // Only the clip it stands with is fitted before the avatar moves. The others are fitted while it stands there, by the
  // rotations it was loaded with, which it keeps on its bones for that.
  it.each([
    ['Talking', MALE],
    ['Praying', MALE],
    ['rpm/feminine/F_Talking_Variations_001', FEMALE]
  ])('%s on %s: is fitted the same once the avatar has moved', async (name, avatar) => {
    const { clip: atOnce } = await bind(name, avatar)
    const [idle, source] = [await loadClip('idle-stable'), await loadClip(name)]
    const rig = loadSkeleton(avatar)
    const fit = ({ clip, scene }: typeof idle) =>
      bindAnimationClipToModel(clip, rig, name, { sourceRoot: scene, dropHeadAndNeck: true })
    const standing = fit(idle)
    rig.traverse((node) => {
      if ((node as THREE.Bone).isBone) node.userData.initialRotation = node.rotation.clone()
    })
    const built = joint(rig, 'leftarm').quaternion.clone()
    pose(rig, standing, 1)
    expect(degrees(joint(rig, 'leftarm').quaternion.angleTo(built))).toBeGreaterThan(5)

    const later = fit(source)
    expect(later.tracks.map((track) => track.name)).toEqual(atOnce.tracks.map((track) => track.name))
    const [now, then] = [new THREE.Quaternion(), new THREE.Quaternion()]
    let furthest = 0
    later.tracks.forEach((track, index) => {
      if (!track.name.endsWith('.quaternion')) return
      const { times, values } = atOnce.tracks[index]
      expect([...track.times]).toEqual([...times])
      for (let i = 0; i < values.length; i += 4) {
        furthest = Math.max(furthest, degrees(now.fromArray(track.values, i).angleTo(then.fromArray(values, i))))
      }
    })
    expect(furthest).toBeLessThan(0.1)
  })

  it('leaves the rotations of a clip alone on an avatar built with straight arms', () => {
    const rigOf = () => {
      const root = new THREE.Group()
      let parent: THREE.Object3D = root
      for (const name of ['Hips', 'Spine2', 'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand']) {
        const bone = new THREE.Bone()
        bone.name = name
        bone.position.y = 0.2
        if (name === 'LeftShoulder') bone.rotation.z = -Math.PI / 2
        parent.add(bone)
        parent = bone
      }
      return root
    }
    const keys = [0.3, 0, 0.1, 0.9, 0, 0.2, 0.4, 0.8]
    const clip = new THREE.AnimationClip(
      'wave',
      1,
      ['LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand'].map(
        (name) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, [0, 1], keys)
      )
    )
    const bound = bindAnimationClipToModel(clip, rigOf(), 'wave', { sourceRoot: rigOf() })
    expect(bound.tracks.map(({ values }) => [...values])).toEqual(clip.tracks.map(({ values }) => [...values]))
  })
})

describe('bipedBodyTracks', () => {
  const track = (name: string, values: number[]) => new THREE.QuaternionKeyframeTrack(name, [0], values)

  it('keeps the body joints of a Biped clip and leaves out the head, the neck and the face', () => {
    const kept = bipedBodyTracks([
      track('Bip01_L_UpperArm.quaternion', [0, 0, 0, 1]),
      track('Bip01_Spine1.quaternion', [0, 0, 0, 1]),
      track('Bip01_L_Finger01.quaternion', [0, 0, 0, 1]),
      track('Bip01_Head.quaternion', [0, 0, 0, 1]),
      track('Bip01_Neck.quaternion', [0, 0, 0, 1]),
      track('Bip01_LEye.quaternion', [0, 0, 0, 1]),
      track('Bip01_MJaw.quaternion', [0, 0, 0, 1])
    ]).map((t) => t.name)
    expect(kept).toEqual(['Bip01_L_UpperArm.quaternion', 'Bip01_Spine1.quaternion', 'Bip01_L_Finger01.quaternion'])
  })

  it('reads a track name by its joint and its property', () => {
    expect(isBipedBodyJoint('Bip01_Pelvis.position')).toBe(true)
    expect(isBipedBodyJoint('Bip01_R_Toe0.quaternion')).toBe(true)
    expect(isBipedBodyJoint('Bip01.quaternion')).toBe(false)
    expect(isBipedBodyJoint('Bip01_REyeBlinkTop.quaternion')).toBe(false)
  })

  it('normalises the rotation keys it keeps', () => {
    const [body] = bipedBodyTracks([track('Bip01_L_Hand.quaternion', [0, 0, 0, 0.99])])
    expect(Math.hypot(...Array.from(body.values as ArrayLike<number>))).toBeCloseTo(1, 10)
  })
})


describe('Biped weight shifts', () => {
  it('keeps the authored pelvis path without translating the spine or changing the cached clip', () => {
    const root = new THREE.Group()
    const pelvis = new THREE.Bone()
    pelvis.name = 'Bip01_Pelvis'
    const spine = new THREE.Bone()
    spine.name = 'Bip01_Spine'
    root.add(pelvis.add(spine))
    const translation = (name: string) =>
      new THREE.VectorKeyframeTrack(name + '.position', [0, 1], [0, 0.9, 0, 0.04, 0.88, 0])
    const source = new THREE.AnimationClip('wave', 1, [translation(pelvis.name), translation(spine.name)])
    const bound = bindAnimationClipToModel(source, root, 'wave', { sourceRoot: root.clone() })
    expect(bound.tracks.map((track) => track.name)).toEqual(['Bip01_Pelvis.position'])
    pose(root, bound, 0.5)
    expect(pelvis.position.x).toBeCloseTo(0.02)
    expect(pelvis.position.y).toBeCloseTo(0.89)
    expect(source.tracks).toHaveLength(2)
  })
})
