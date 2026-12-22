import { AnimationMixer, Quaternion, Vector3, type AnimationClip, type Object3D } from 'three'
import { beforeAll, describe, expect, it } from 'vitest'

import { BodyMotion, measureClips, type BodyClips, type BodyStep } from './body'
import { jointOf, mixamoRig, vrmBoneOf, type Joint } from './joints'
import { Retarget, takeOf } from './retarget'
import { loadClips, loadSkeleton } from './testing'

// Read from the shipped files, because every fault here is one a made-up skeleton would not have: the
// Biped hangs its thighs from the spine and its collar bones from the neck, the Ready Player Me avatars
// rest with bent elbows, and a VRM 0.x model is authored facing the other way.
const AVATARS = [
  'avatars/rocketbox/Female_Adult_07.mid.glb',
  'avatars/rocketbox/Male_Adult_07.mid.glb',
  'avatars/25-1-3_CI_model_male_Greg.glb',
  'avatars/25-1-3_CI_model_female_Ash.glb',
  'avatars/rpm-mixamo-t-posed.glb',
  'avatars/vrm/workboy.vrm',
  'avatars/vrm/casualman.vrm',
  'avatars/vrm/kenji.vrm',
  'avatars/humgen-aria-02.vrm'
]
const feminine = (file: string) => /female|aria/i.test(file)
const FRAME = 1 / 60
const still: BodyStep = {
  speed: 0,
  travelled: 0,
  turned: 0,
  posture: 'stand',
  progress: 0,
  seat: 0.48,
  size: 1,
  gesture: 0
}

let female: BodyClips
let male: BodyClips
beforeAll(async () => {
  const [a, b] = await Promise.all([
    loadClips('animations/rocketbox/rocketbox-anims-female.glb'),
    loadClips('animations/rocketbox/rocketbox-anims-male.glb')
  ])
  female = measureClips(a.animations, a.scene)!
  male = measureClips(b.animations, b.scene)!
})

const stage = (file: string) => {
  const { root, rig } = loadSkeleton(file)
  const body = new BodyMotion(rig, feminine(file) ? female : male)
  const at = (joint: Joint) => rig.nodes[joint]!.getWorldPosition(new Vector3())
  const play = (steps: number, step: (i: number) => BodyStep, look?: (i: number) => void) => {
    for (let i = 0; i < steps; i++) {
      body.restore()
      body.update(FRAME, step(i))
      root.updateMatrixWorld(true)
      look?.(i)
    }
  }
  return { root, rig, body, at, play }
}

/** How fast the toes on the floor move over it, metres a second, and how much of the time they are on it. */
const slide = (file: string, step: (i: number) => BodyStep, place: (toe: Vector3, i: number) => Vector3) => {
  const { rig, at, play } = stage(file)
  const last: Partial<Record<Joint, Vector3>> = {}
  let moved = 0
  let held = 0
  let sunk = 0
  play(300, step, (i) => {
    for (const joint of ['leftToe', 'rightToe'] as const) {
      if (!rig.nodes[joint]) continue
      const height = at(joint).y - rig.joints[joint]!.at.y
      const toe = place(at(joint), i)
      sunk = Math.min(sunk, height)
      if (i > 60 && height < 0.012 && last[joint]) {
        moved += Math.hypot(toe.x - last[joint].x, toe.z - last[joint].z)
        held += FRAME
      }
      last[joint] = toe
    }
  })
  return { speed: moved / held, share: held / (240 * FRAME) / 2, sunk }
}

describe('joint names', () => {
  it('reads the three spellings of the same joint', () => {
    for (const name of [
      'Bip01_L_UpperArm',
      'Bip01 L UpperArm',
      'mixamorigLeftArm',
      'mixamorig:LeftArm',
      'LeftArm'
    ])
      expect(jointOf(name)).toBe('leftArm')
    expect(jointOf('Bip01_Pelvis')).toBe('hips')
    expect(jointOf('Bip01_R_Finger12')).toBe('rightIndex3')
    expect(jointOf('Bip01_L_Finger0')).toBe('leftThumb1')
    expect(jointOf('LeftHandPinky2')).toBe('leftPinky2')
    expect(jointOf('LeftToeBase')).toBe('leftToe')
  })

  it('leaves everything else alone', () => {
    for (const name of [
      'Bip01',
      'Bip01_LEye',
      'Bip01_MJaw',
      'LeftEye',
      'HeadTop_End',
      'LeftToe_End',
      'Wolf3D_Head',
      'Armature'
    ])
      expect(jointOf(name)).toBeUndefined()
  })

  it('knows the VRM names', () => {
    expect(vrmBoneOf('leftArm')).toBe('leftUpperArm')
    expect(vrmBoneOf('leftForeArm')).toBe('leftLowerArm')
    expect(vrmBoneOf('rightUpLeg')).toBe('rightUpperLeg')
    expect(vrmBoneOf('rightLeg')).toBe('rightLowerLeg')
    expect(vrmBoneOf('spine1')).toBe('chest')
    expect(vrmBoneOf('leftPinky1')).toBe('leftLittleProximal')
    expect(vrmBoneOf('leftThumb1')).toBe('leftThumbMetacarpal')
    expect(vrmBoneOf('leftToe')).toBe('leftToes')
  })
})

describe.each(AVATARS)('%s', (file) => {
  it('is read facing the visitor, its left on +X', () => {
    const { rig } = stage(file)
    expect(rig.order.length).toBeGreaterThan(18)
    expect(rig.joints.leftArm!.at.x).toBeGreaterThan(0.08)
    expect(rig.joints.rightArm!.at.x).toBeLessThan(-0.08)
    if (rig.joints.leftToe) expect(rig.joints.leftToe.at.z).toBeGreaterThan(rig.joints.leftFoot!.at.z + 0.05)
    expect(rig.joints.hips!.at.y).toBeGreaterThan(0.8)
  })

  it('walks without its feet sliding or going through the floor', () => {
    const pace = 1.05
    const run = slide(
      file,
      (i) => ({ ...still, speed: pace, travelled: i * pace * FRAME }),
      (toe, i) => toe.add(new Vector3(0, 0, i * pace * FRAME))
    )
    expect(run.speed).toBeLessThan(0.2)
    expect(run.share).toBeGreaterThan(0.35)
    expect(run.sunk).toBeGreaterThan(-0.03)
  })

  it('steps back the same way', () => {
    const pace = 0.55
    const run = slide(
      file,
      (i) => ({ ...still, speed: pace, travelled: -i * pace * FRAME }),
      (toe, i) => toe.sub(new Vector3(0, 0, i * pace * FRAME))
    )
    expect(run.speed).toBeLessThan(0.2)
  })

  it('steps round when it turns on the spot, instead of spinning on its heels', () => {
    const rate = 1.8
    const { rig, at, play } = stage(file)
    let lifted = 0
    play(
      100,
      (i) => ({ ...still, turned: i * rate * FRAME }),
      () => {
        for (const joint of ['leftFoot', 'rightFoot'] as const)
          lifted = Math.max(lifted, at(joint).y - rig.joints[joint]!.at.y)
      }
    )
    expect(lifted).toBeGreaterThan(0.02)
  })

  it('sits with its hips on the seat and its feet on the floor', () => {
    for (const seat of [0.42, 0.52]) {
      const { rig, at, play } = stage(file)
      play(150, (i) => ({ ...still, posture: 'sitting', progress: Math.min(1, i / 140), seat }))
      play(120, () => ({ ...still, posture: 'seated', seat }))
      const hips = at('hips')
      // The clip's own hips are 13 cm above its chair, which is what a body has under its hip joints.
      expect(hips.y - seat).toBeGreaterThan(0.09)
      expect(hips.y - seat).toBeLessThan(0.19)
      expect(hips.z).toBeGreaterThan(-0.56)
      expect(hips.z).toBeLessThan(-0.34)
      for (const joint of ['leftFoot', 'rightFoot'] as const) {
        expect(Math.abs(at(joint).y - rig.joints[joint]!.at.y)).toBeLessThan(0.05)
        expect(at(joint).z).toBeGreaterThan(hips.z + 0.12)
      }
      expect(at('leftLeg').z).toBeGreaterThan(hips.z + 0.25)
    }
  })

  it('gets up again and ends over its feet', () => {
    const { rig, at, play } = stage(file)
    play(60, () => ({ ...still, posture: 'seated' }))
    play(130, (i) => ({ ...still, posture: 'rising', progress: Math.min(1, i / 128) }))
    expect(at('hips').y).toBeGreaterThan(rig.joints.hips!.at.y * 0.93)
    expect(Math.abs(at('hips').z)).toBeLessThan(0.12)
  })

  it('holds a hand out to what it shows, with the nearer arm', () => {
    for (const goal of [new Vector3(1.6, 1.1, 1), new Vector3(-1.4, 0.7, 0.8), new Vector3(0.4, 1.9, 2)]) {
      const { rig, at, play } = stage(file)
      play(70, () => ({ ...still, point: goal }))
      const side = goal.x > 0 ? 'left' : 'right'
      const shoulder = at(`${side}Arm`)
      const reach = at(`${side}Hand`).sub(shoulder).normalize()
      expect(reach.angleTo(goal.clone().sub(shoulder).normalize())).toBeLessThan(0.4)
      const other = side === 'left' ? 'rightHand' : 'leftHand'
      expect(at(other).distanceTo(rig.joints[other]!.at)).toBeLessThan(0.01)
    }
  })

  it('hands the pose back exactly as the mixer left it', () => {
    const { rig, body, play } = stage(file)
    const read = () =>
      Object.values(rig.nodes).map((node) => [node.quaternion.toArray(), node.position.toArray()])
    const before = read()
    play(30, (i) => ({ ...still, speed: 1, travelled: i / 60, point: new Vector3(1, 1, 1) }))
    expect(read()).not.toEqual(before)
    body.restore()
    expect(read()).toEqual(before)
  })
})

describe('gestures from another skeleton', () => {
  const play = (root: Object3D, clip: AnimationClip, share: number) => {
    const mixer = new AnimationMixer(root)
    mixer.clipAction(clip).play()
    mixer.setTime(clip.duration * share)
    root.updateMatrixWorld(true)
  }

  it.each(AVATARS)('salutes on %s', async (file) => {
    const source = await loadClips('animations/Salute.glb')
    const { root, rig } = loadSkeleton(file)
    const from = mixamoRig(source.scene)!
    const clip = new Retarget(from, rig).clip(takeOf(source.animations[0], from), 'salute')
    play(root, clip, 0.5)
    const at = (joint: Joint) => rig.nodes[joint]!.getWorldPosition(new Vector3())
    // The hand is beside the brow, not behind the head or through it.
    expect(at('rightHand').y).toBeGreaterThan(at('rightArm').y + 0.04)
    expect(at('rightHand').distanceTo(at('head'))).toBeLessThan(0.34)
    expect(at('rightHand').z).toBeGreaterThan(at('head').z - 0.06)
    expect(at('leftHand').y).toBeLessThan(at('leftForeArm').y)
  })

  it('leaves a clip as it is on the skeleton it was made for', async () => {
    const source = await loadClips('animations/rocketbox/rocketbox-anims-female.glb')
    const { rig } = loadSkeleton('avatars/rocketbox/Female_Adult_02.mid.glb')
    const animation = source.animations.find(({ name }) => name === 'wave')!
    const take = takeOf(animation, female.rig)
    const clip = new Retarget(female.rig, rig).clip(take, 'wave')
    const track = (name: string, tracks: typeof animation.tracks) => tracks.find((t) => t.name === name)!
    for (const name of ['Bip01_R_UpperArm', 'Bip01_R_Forearm', 'Bip01_R_Finger11']) {
      const made = track(`${name}.quaternion`, clip.tracks)
      const own = track(`${name}.quaternion`, animation.tracks) as typeof made & {
        createInterpolant(): { evaluate(t: number): ArrayLike<number> }
      }
      const reader = own.createInterpolant()
      for (let i = 0; i < made.times.length; i += 7) {
        const a = new Quaternion().fromArray(made.values, i * 4)
        const b = new Quaternion()
          .fromArray(reader.evaluate(made.times[i]) as unknown as number[])
          .normalize()
        expect(a.angleTo(b)).toBeLessThan(0.01)
      }
    }
  })
})
