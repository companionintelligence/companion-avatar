import {
  AnimationClip,
  AnimationMixer,
  Euler,
  Line3,
  MathUtils,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  type Object3D,
  type SkinnedMesh
} from 'three'
import { beforeAll, describe, expect, it } from 'vitest'

import { BodyMotion, measureClips, type BodyClips, type BodyStep } from './body'
import { Figure, emptyPose, sides, type Side } from './figure'
import { isHead, jointOf, mixamoRig, readRig, vrmBoneOf, type Joint } from './joints'
import { Retarget, takeOf } from './retarget'
import { Shape, spotOf, type Spot } from './shape'
import type { Place } from './stance'
import { loadBody, loadClips } from './testing'

// Read from the shipped files, because every fault here is one a made-up skeleton would not have: the
// Biped hangs its thighs from the spine and its collar bones from the neck, the Ready Player Me avatars
// rest with bent elbows, a VRM 0.x model is authored facing the other way, Mira has hips twice as broad as
// her shoulders, and the Companion has Mixamo's joints with axes of its own.
const AVATARS = [
  'avatars/rocketbox/Female_Adult_07.hd.glb',
  'avatars/rocketbox/Male_Adult_07.hd.glb',
  'avatars/25-1-3_CI_model_male_Greg.hd.glb',
  'avatars/25-1-3_CI_model_female_Ash.hd.glb',
  'avatars/rpm-mixamo-t-posed.hd.glb',
  'avatars/vrm/workboy.vrm',
  'avatars/vrm/casualman.vrm',
  'avatars/vrm/kenji.vrm',
  'avatars/vrm/maya.vrm',
  'avatars/humgen-aria-03.vrm',
  'avatars/ci-companion-teal-01.glb'
]
const feminine = (file: string) => /female|aria|maya/i.test(file)
const FRAME = 1 / 60
const UP = new Vector3(0, 1, 0)
const still: BodyStep = {
  place: { x: 0, z: 0, yaw: 0 },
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

const loaded = new Map<string, ReturnType<typeof loadBody>>()
let last: BodyMotion | undefined
const stage = async (file: string) => {
  last?.restore()
  if (!loaded.has(file)) loaded.set(file, loadBody(file))
  const { root, rig } = await loaded.get(file)!
  const shape = new Shape(rig, root)
  const body = (last = new BodyMotion(rig, feminine(file) ? female : male, shape))
  const at = (joint: Joint) => rig.nodes[joint]!.getWorldPosition(new Vector3())
  /** The body as it now stands, read back from its nodes. */
  const read = () => {
    const figure = new Figure(rig)
    for (const joint of rig.order) figure.pose.turns[joint]!.copy(rig.nodes[joint]!.quaternion)
    figure.pose.hips.copy(rig.nodes.hips!.position).applyMatrix4(rig.hipsParent)
    figure.trace()
    return figure
  }
  const play = (steps: number, step: (i: number) => BodyStep, look?: (i: number) => void) => {
    for (let i = 0; i < steps; i++) {
      body.restore()
      body.update(FRAME, step(i))
      root.updateMatrixWorld(true)
      look?.(i)
    }
  }
  return { root, rig, body, shape, at, read, play }
}

/** Somebody who sets off after half a second, keeps a pace, and stops after three: how far they are, metres. */
const trip = (pace: number, brake = 4) => {
  const gone = [0]
  for (let i = 1, speed = 0; i < 240; i++) {
    if (i > 30) speed = i < 180 ? Math.min(pace, speed + 2.6 * FRAME) : Math.max(0, speed - brake * FRAME)
    gone.push(gone[i - 1] + speed * FRAME)
  }
  return (i: number) => gone[i]
}

/** Walks and turns, by where they have the body in each frame. */
const WAYS: Record<string, (i: number) => Place> = (() => {
  const [walk, back, aside, round, turn] = [1.05, 0.55, 0.72, 1.05, 1.8].map((pace) => trip(pace))
  // After a visitor who is far ahead, and slower toward the end of the way, as the walker is.
  const hurry = trip(1.6, 1.5)
  return {
    walking: (i) => ({ x: 0, z: walk(i), yaw: 0 }),
    hurrying: (i) => ({ x: 0, z: hurry(i), yaw: 0 }),
    'stepping back': (i) => ({ x: 0, z: -back(i), yaw: 0 }),
    'stepping aside': (i) => ({ x: aside(i), z: 0, yaw: 0 }),
    'walking round a bend': (i) => {
      const [radius, yaw] = [1.2, round(i) / 1.2]
      return { x: radius * (1 - Math.cos(yaw)), z: radius * Math.sin(yaw), yaw }
    },
    'turning on the spot': (i) => ({ x: 0, z: 0, yaw: turn(i) })
  }
})()

/**
 * What the feet do in the room on the way somewhere: how far the farthest foot slid from where it was set down, how
 * high the lower one was and how deep, metres, how far one turned out, degrees, and how many steps they took.
 */
const treads = async (file: string, way: (i: number) => Place) => {
  const { rig, shape, read, play } = await stage(file)
  const most = { slid: 0, off: 0, sunk: 0, out: 0, steps: 0 }
  const feet = { left: { slid: 0, up: false }, right: { slid: 0, up: false } }
  const last: Partial<Record<Side, { lowest: Spot; at: Vector3; high: number }>> = {}
  play(
    240,
    (i) => ({ ...still, place: way(i) }),
    (i) => {
      const figure = read()
      const { x, z, yaw } = way(i)
      const place = (spot: Spot) => spotOf(figure, spot).applyAxisAngle(UP, yaw).add(new Vector3(x, 0, z))
      const highs = sides.map((side) => {
        const lowest = shape.lowest(figure, side)
        const { high } = lowest
        const before = last[side]
        // The spot that was on the floor a frame ago, if it still is.
        const now = before && place(before.lowest)
        const foot = feet[side]
        if (now && before.high < 0.003 && now.y < 0.003) {
          foot.slid += Math.hypot(now.x - before.at.x, now.z - before.at.z)
          most.slid = Math.max(most.slid, foot.slid)
        } else foot.slid = 0
        if (high > 0.02 && !foot.up) most.steps++
        foot.up = high > 0.02 || (foot.up && high > 0.003)
        last[side] = { lowest, at: place(lowest), high }

        const front = new Vector3(0, 0, 1)
          .applyQuaternion(rig.joints[`${side}Foot`]!.world.clone().invert())
          .applyQuaternion(figure.world[`${side}Foot`]!)
        const heading = MathUtils.radToDeg(Math.atan2(front.x, front.z))
        if (high < 0.003) most.out = Math.max(most.out, side === 'left' ? heading : -heading)
        return high
      })
      most.off = Math.max(most.off, Math.min(...highs))
      most.sunk = Math.max(most.sunk, -Math.min(...highs))
    }
  )
  return most
}

/** Watches the hands, or other joints: how fast they go, and how much that changes in one frame, metres a second. */
const watch = (at: (joint: Joint) => Vector3, joints: readonly Joint[] = ['leftHand', 'rightHand']) => {
  const seen = { speed: 0, jump: 0 }
  const last: Partial<Record<Joint, { place: Vector3; went?: Vector3 }>> = {}
  const look = () => {
    for (const joint of joints) {
      const place = at(joint)
      const before = last[joint]
      const went = before && place.clone().sub(before.place).divideScalar(FRAME)
      if (went) seen.speed = Math.max(seen.speed, went.length())
      if (went && before.went) seen.jump = Math.max(seen.jump, went.distanceTo(before.went))
      last[joint] = { place, went }
    }
  }
  return { seen, look }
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

describe.each(AVATARS)('%s', { timeout: 30_000 }, (file) => {
  it('is read facing the visitor, its left on +X', async () => {
    const { rig } = await stage(file)
    expect(rig.order.length).toBeGreaterThan(18)
    expect(rig.joints.leftArm!.at.x).toBeGreaterThan(0.05)
    expect(rig.joints.rightArm!.at.x).toBeLessThan(-0.05)
    if (rig.joints.leftToe) expect(rig.joints.leftToe.at.z).toBeGreaterThan(rig.joints.leftFoot!.at.z + 0.05)
    expect(rig.joints.hips!.at.y).toBeGreaterThan(0.8)
  })

  it('stands over its own spot, wherever its clip was recorded', async () => {
    const { rig, body, at, play } = await stage(file)
    const hips = rig.nodes.hips!
    const rest = hips.position.clone()
    const beside = rig.joints.hips!.at.clone().add(new Vector3(0.2, 0, -0.1))
    hips.position.copy(beside.applyMatrix4(rig.hipsParent.clone().invert()))
    play(2, () => still)
    const off = at('hips').sub(rig.joints.hips!.at)
    body.restore()
    hips.position.copy(rest)
    expect(Math.hypot(off.x, off.z)).toBeLessThan(0.02)
  })

  it.each(Object.entries(WAYS))('%s, each foot stands where it was put down', async (_, way) => {
    const feet = await treads(file, way)
    expect(feet.slid).toBeLessThan(0.01)
    expect(feet.off).toBeLessThan(0.008)
    expect(feet.sunk).toBeLessThan(0.005)
    expect(feet.out).toBeLessThan(62)
    expect(feet.steps).toBeGreaterThan(4)
  })

  it('goes from one quarter turn into the next with a foot on the floor and no jump', async () => {
    // As fast as the walker turns on the spot.
    for (const rate of [2.15, -2.15]) {
      const { shape, at, read, play } = await stage(file)
      const watched = {
        hands: watch(at),
        knees: watch(at, ['leftLeg', 'rightLeg']),
        hips: watch(at, ['hips'])
      }
      let off = 0
      play(
        300,
        (i) => ({ ...still, place: { x: 0, z: 0, yaw: i * rate * FRAME } }),
        (i) => {
          if (i < 60) return
          for (const { look } of Object.values(watched)) look()
          const figure = read()
          off = Math.max(off, Math.min(...sides.map((side) => shape.sole(figure, side))))
        }
      )
      expect(watched.hands.seen.jump).toBeLessThan(1)
      expect(watched.knees.seen.jump).toBeLessThan(1.8)
      expect(watched.hips.seen.jump).toBeLessThan(0.7)
      expect(off).toBeLessThan(0.008)
    }
  })

  it('swings its arms past its own hips', async () => {
    const { at, play } = await stage(file)
    const { seen, look } = watch(at)
    play(
      240,
      (i) => ({ ...still, place: { x: 0, z: i * 1.05 * FRAME, yaw: 0 } }),
      (i) => i > 60 && look()
    )
    expect(seen.speed).toBeLessThan(3)
    expect(seen.jump).toBeLessThan(1)
  })

  it('does not twitch as a hanging hand comes to its hip and leaves it again', async () => {
    const { root, rig, body, shape, at, read, play } = await stage(file)
    /** A turn about one of the avatar's own axes, for a joint that hangs as it does at rest. */
    const turn = (joint: Joint, axis: Vector3, angle: number) => {
      const own = axis.clone().applyQuaternion(rig.joints[joint]!.world.clone().invert())
      return new Quaternion().setFromAxisAngle(own, angle)
    }
    const arms = sides.map((side) => {
      const [upper, fore] = [rig.nodes[`${side}Arm`]!, rig.nodes[`${side}ForeArm`]!]
      const rest = [upper.quaternion.clone(), fore.quaternion.clone()]
      // The elbow a little past straight, as many a recording has it.
      const bent = rest[1].clone().multiply(turn(`${side}ForeArm`, new Vector3(1, 0, 0), 0.08))
      const hang = (inward: number) => {
        const angle = side === 'left' ? -inward : inward
        upper.quaternion.copy(rest[0]).multiply(turn(`${side}Arm`, new Vector3(0, 0, 1), angle))
        fore.quaternion.copy(bent)
      }
      const touches = (inward: number) => {
        hang(inward)
        root.updateMatrixWorld(true)
        const figure = read()
        shape.follow(figure)
        return shape.push(figure, figure.at(`${side}Hand`), 0.03, side)
      }
      const along = rig.joints[`${side}ForeArm`]!.at.clone().sub(rig.joints[`${side}Arm`]!.at)
      let inward = Math.atan2(Math.abs(along.x), -along.y) - 0.6
      while (inward < 2 && !touches(inward)) inward += 0.005
      const back = () => [upper, fore].forEach((node, i) => node.quaternion.copy(rest[i]))
      return { hang, inward, back }
    })
    const { seen, look } = watch(at, ['leftForeArm', 'rightForeArm'])
    play(
      480,
      (i) => {
        for (const { hang, inward } of arms) hang(inward + 0.03 * Math.sin((i / 240) * 2 * Math.PI))
        return still
      },
      (i) => i > 30 && look()
    )
    body.restore()
    for (const { back } of arms) back()
    expect(seen.jump).toBeLessThan(0.12)
  })

  it('lays its hands on its thighs as it sits down', async () => {
    const { rig, at, play } = await stage(file)
    const { seen, look } = watch(at)
    play(30, () => ({ ...still, posture: 'sitting' }))
    play(140, (i) => ({ ...still, posture: 'sitting', progress: i / 140 }), look)
    play(200, () => ({ ...still, posture: 'seated' }), look)
    expect(seen.speed).toBeLessThan(1.8)
    for (const side of sides) {
      const palm = at(rig.nodes[`${side}Middle1`] ? `${side}Middle1` : `${side}Hand`)
      const thigh = new Line3(at(`${side}UpLeg`), at(`${side}Leg`))
      const off = thigh.closestPointToPoint(palm, true, new Vector3()).distanceTo(palm)
      expect(off).toBeGreaterThan(0.08)
      expect(off).toBeLessThan(0.18)
    }
  })

  it('sits with its hips on the seat and its feet on the floor', async () => {
    for (const seat of [0.42, 0.52]) {
      const { shape, at, read, play } = await stage(file)
      play(150, (i) => ({ ...still, posture: 'sitting', progress: Math.min(1, i / 140), seat }))
      play(120, () => ({ ...still, posture: 'seated', seat }))
      const hips = at('hips')
      // The clip's own hips are 13 cm above its chair, which is what a body has under its hip joints.
      expect(hips.y - seat).toBeGreaterThan(0.09)
      expect(hips.y - seat).toBeLessThan(0.19)
      expect(hips.z).toBeGreaterThan(-0.56)
      expect(hips.z).toBeLessThan(-0.34)
      const figure = read()
      for (const side of sides) {
        expect(Math.abs(shape.sole(figure, side))).toBeLessThan(0.015)
        expect(at(`${side}Foot`).z).toBeGreaterThan(hips.z + 0.12)
      }
      expect(at('leftLeg').z).toBeGreaterThan(hips.z + 0.25)
    }
  })

  it('gets up again and ends over its feet', async () => {
    const { rig, at, play } = await stage(file)
    play(60, () => ({ ...still, posture: 'seated' }))
    play(130, (i) => ({ ...still, posture: 'rising', progress: Math.min(1, i / 128) }))
    expect(at('hips').y).toBeGreaterThan(rig.joints.hips!.at.y * 0.93)
    expect(Math.abs(at('hips').z)).toBeLessThan(0.12)
  })

  it('holds a hand out to what it shows, with the nearer arm', async () => {
    for (const goal of [new Vector3(1.6, 1.1, 1), new Vector3(-1.4, 0.7, 0.8), new Vector3(0.4, 1.9, 2)]) {
      const { rig, at, play } = await stage(file)
      play(70, () => ({ ...still, point: goal }))
      const side = goal.x > 0 ? 'left' : 'right'
      const shoulder = at(`${side}Arm`)
      const reach = at(`${side}Hand`).sub(shoulder).normalize()
      expect(reach.angleTo(goal.clone().sub(shoulder).normalize())).toBeLessThan(0.4)
      const other = side === 'left' ? 'rightHand' : 'leftHand'
      const hanging = rig.joints[other]!.at.clone().sub(rig.joints.hips!.at)
      expect(at(other).sub(at('hips')).distanceTo(hanging)).toBeLessThan(0.01)
    }
  })

  it('puts the nearer hand on what it starts or stops, and takes it back', async () => {
    const things = { knob: [0, 0.95, 0.45], drawer: [0.14, 0.6, 0.35], shelf: [-0.15, 1.6, 0.35] }
    for (const [thing, place] of Object.entries(things)) {
      const { rig, shape, at, read, play } = await stage(file)
      const goal = new Vector3().fromArray(place)
      const side = goal.x > 0.06 ? 'left' : 'right'
      const palm = () => at(rig.nodes[`${side}Middle1`] ? `${side}Middle1` : `${side}Hand`)
      play(1, () => still)
      const before = at(`${side}Hand`)
      play(60, () => ({ ...still, touch: goal }))
      expect(palm().distanceTo(goal), thing).toBeLessThan(0.11)
      const figure = read()
      for (const foot of sides) expect(Math.abs(shape.sole(figure, foot))).toBeLessThan(0.015)
      play(70, () => still)
      expect(at(`${side}Hand`).distanceTo(before), thing).toBeLessThan(0.02)
    }
  })

  it('stretches toward what is out of reach', async () => {
    const { at, play } = await stage(file)
    const goal = new Vector3(0, 0.9, 1.6)
    play(60, () => ({ ...still, touch: goal }))
    const [shoulder, elbow, hand] = [at('rightArm'), at('rightForeArm'), at('rightHand')]
    const arm = shoulder.distanceTo(elbow) + elbow.distanceTo(hand)
    expect(shoulder.distanceTo(hand) / arm).toBeGreaterThan(0.97)
    expect(hand.clone().sub(shoulder).angleTo(goal.clone().sub(shoulder))).toBeLessThan(0.3)
  })

  it('puts its hands up and lets them down again without a jump or a knock', async () => {
    const { rig, shape, at, read, play } = await stage(file)
    const hand = (side: 'left' | 'right') => at(`${side}Hand`)
    play(1, () => still)
    const before = { left: hand('left'), right: hand('right') }
    const last = { left: before.left, right: before.right }
    let fastest = 0
    let deepest = 0
    const judge = () => {
      const figure = read()
      shape.follow(figure)
      for (const side of sides) {
        const now = hand(side)
        fastest = Math.max(fastest, now.distanceTo(last[side]) / FRAME)
        last[side] = now
        const point = now.clone()
        shape.push(figure, point, 0, side)
        deepest = Math.max(deepest, point.distanceTo(now))
      }
    }
    play(70, () => ({ ...still, palm: { way: 'up', hand: 'both' } }), judge)
    const top = (rig.nodes.head ? at('head').y : at('neck').y) + 0.1
    for (const side of sides) expect(hand(side).y).toBeGreaterThan(top)
    expect(hand('left').x).toBeGreaterThan(0.05)
    expect(hand('right').x).toBeLessThan(-0.05)
    play(70, () => still, judge)
    for (const side of sides) expect(hand(side).distanceTo(before[side])).toBeLessThan(0.02)
    // A brisk arm moves its hand about six metres a second.
    expect(fastest).toBeLessThan(6.5)
    expect(deepest).toBeLessThan(0.02)
  })

  it('holds a hand where the visitor can meet it, and says where that is', async () => {
    const { rig, body, at, play } = await stage(file)
    const shoulder = () => at('rightArm')
    const arm = rig.joints.rightArm!.at.distanceTo(rig.joints.rightForeArm!.at) * 2
    play(60, () => ({ ...still, palm: { way: 'five', hand: 'right' } }))
    const five = body.palm('right')
    expect(five.distanceTo(at('rightHand'))).toBeLessThan(0.11)
    expect(five.z - shoulder().z).toBeGreaterThan(arm * 0.4)
    expect(five.y - shoulder().y).toBeGreaterThan(arm * 0.2)
    // The clap goes toward the visitor.
    play(12, (i) => ({ ...still, palm: { way: 'five', hand: 'right', beat: i * FRAME } }))
    expect(body.palm('right').z).toBeGreaterThan(five.z + 0.03)

    // It is lower for somebody who sits, and as far out. Once up, it does not sink with them as they lean over.
    play(60, () => still)
    const eyes = shoulder().y - arm * 0.4
    play(60, () => ({ ...still, palm: { way: 'five', hand: 'right', eyes } }))
    const seated = body.palm('right')
    expect(seated.y).toBeGreaterThan(eyes)
    expect(seated.y).toBeLessThan(eyes + 0.16)
    expect(seated.z - shoulder().z).toBeGreaterThan(arm * 0.4)
    play(20, () => ({ ...still, palm: { way: 'five', hand: 'right', eyes: eyes - 0.3 } }))
    expect(body.palm('right').distanceTo(seated)).toBeLessThan(0.02)

    play(90, () => ({ ...still, palm: { way: 'shake', hand: 'right' } }))
    const shake = body.palm('right')
    expect(shake.z - shoulder().z).toBeGreaterThan(arm * 0.5)
    expect(shake.y).toBeLessThan(shoulder().y - arm * 0.2)
    let [low, high] = [Infinity, -Infinity]
    play(
      80,
      (i) => ({ ...still, palm: { way: 'shake', hand: 'right', beat: i * FRAME } }),
      () => {
        const { y } = body.palm('right')
        low = Math.min(low, y)
        high = Math.max(high, y)
      }
    )
    expect(high - low).toBeGreaterThan(0.04)
    expect(high - low).toBeLessThan(0.16)
  })

  it('keeps its hands out of its own body, walking and sitting', async () => {
    const { rig, shape, read, play } = await stage(file)
    let deepest = 0
    const judge = (i: number) => {
      if (i % 4 || i < 30) return
      const figure = read()
      shape.follow(figure)
      for (const side of sides)
        for (const part of ['Hand', 'Middle1', 'Middle3'] as const) {
          if (!rig.joints[`${side}${part}`]) continue
          const point = figure.at(`${side}${part}`)
          const was = point.clone()
          shape.push(figure, point, 0, side)
          deepest = Math.max(deepest, point.distanceTo(was))
        }
    }
    play(150, (i) => ({ ...still, place: WAYS.walking(i) }), judge)
    play(150, (i) => ({ ...still, posture: 'sitting', progress: Math.min(1, i / 140) }), judge)
    play(150, () => ({ ...still, posture: 'seated' }), judge)
    expect(deepest).toBeLessThan(0.015)
  })

  it('hands the pose back exactly as the mixer left it', async () => {
    const { rig, body, play } = await stage(file)
    const pose = () =>
      Object.values(rig.nodes).map((node) => [node.quaternion.toArray(), node.position.toArray()])
    const before = pose()
    play(30, (i) => ({ ...still, place: { x: 0, z: i / 60, yaw: 0 }, point: new Vector3(1, 1, 1) }))
    expect(pose()).not.toEqual(before)
    body.restore()
    expect(pose()).toEqual(before)
  })
})

describe('a skeleton with a limb missing', () => {
  it.each(['leftHand', 'rightForeArm', 'leftFoot', 'hips'] as const)('is left alone: %s', async (joint) => {
    const { root, rig } = await loadBody('avatars/ci-companion-teal-01.glb')
    expect(readRig(root)).toBeDefined()
    rig.nodes[joint]!.name = 'something else'
    expect(readRig(root)).toBeUndefined()
  })
})

describe('a gesture coming in', { timeout: 30_000 }, () => {
  it('brings an arm round the way it set out, even once the other way is shorter', async () => {
    const { rig, at, play } = await stage('avatars/25-1-3_CI_model_male_Greg.hd.glb')
    const { quaternion: hanging, name } = rig.nodes.leftArm!
    const along = rig.joints.leftForeArm!.from.clone().normalize()
    const rolled = (angle: number) =>
      hanging.clone().multiply(new Quaternion().setFromAxisAngle(along, angle)).toArray()
    const track = new QuaternionKeyframeTrack(`${name}.quaternion`, [0, 1], [...rolled(2.9), ...rolled(3.4)])
    const act = { take: takeOf(new AnimationClip('roll', 1, [track]), rig), time: 0, share: 0 }
    const { seen, look } = watch(at)
    play(60, (i) => ({ ...still, acts: [Object.assign(act, { time: i / 60, share: i / 60 })] }), look)
    expect(seen.speed).toBeGreaterThan(0.1)
    expect(seen.speed).toBeLessThan(1)
  })
})

describe('a hand that is all at once inside the body', { timeout: 30_000 }, () => {
  it('comes out quickly, and without a leap', async () => {
    const { shape, at, play } = await stage('avatars/25-1-3_CI_model_male_Greg.hd.glb')
    // As at a chin, which a finger can be just under in one frame and well inside in the next.
    let skin = -Infinity
    shape.push = (_figure, point) => {
      if (point.z >= skin) return false
      point.z = skin
      return true
    }
    play(10, () => still)
    const before = at('leftHand').z
    skin = before + 0.08
    const { seen, look } = watch(at)
    look()
    play(9, () => still, look)
    expect(at('leftHand').z - before).toBeGreaterThan(0.06)
    expect(seen.speed).toBeLessThan(1.5)
  })
})

describe('a leg that comes out of straight', { timeout: 30_000 }, () => {
  it('bends its knee little by little', async () => {
    const { rig } = await loadBody('avatars/25-1-3_CI_model_male_Greg.hd.glb')
    // The feet come up a millimetre at a time, from out of reach to well within it.
    const knees = Array.from({ length: 60 }, (_, i) => {
      const figure = new Figure(rig)
      for (const joint of rig.order) figure.set(joint, rig.joints[joint]!.world)
      figure.pose.hips.copy(rig.joints.hips!.at)
      figure.trace()
      const up = new Vector3(0, (i - 30) / 1000, 0)
      figure.plant({ left: figure.at('leftFoot').add(up), right: figure.at('rightFoot').add(up) })
      figure.trace()
      return figure.at('leftLeg').sub(figure.at('leftFoot'))
    })
    const steps = knees.slice(1).map((knee, i) => knee.distanceTo(knees[i]))
    expect(knees.at(-1)!.distanceTo(knees[0])).toBeGreaterThan(0.06)
    expect(Math.max(...steps)).toBeLessThan(0.005)
  })
})

describe('Shape', { timeout: 30_000 }, () => {
  it('lets a hand out of the body at the front, on its own side', async () => {
    const { root, rig } = await loadBody('avatars/rocketbox/Female_Adult_07.hd.glb')
    const shape = new Shape(rig, root)
    const figure = new Figure(rig)
    for (const joint of rig.order) figure.set(joint, rig.joints[joint]!.world)
    figure.pose.hips.copy(rig.joints.hips!.at)
    figure.trace()
    shape.follow(figure)
    const { at: chest } = rig.joints.spine2!
    for (const side of sides)
      for (const x of [-0.02, 0, 0.02]) {
        const hand = chest.clone().setX(x)
        expect(shape.push(figure, hand, 0.02, side)).toBe(true)
        expect(side === 'left' ? hand.x : -hand.x).toBeGreaterThan(0.05)
        expect(hand.z).toBeGreaterThan(chest.z)
      }
  })

  it.each(['avatars/ci-companion-teal-01.glb', 'avatars/vrm/kenji.vrm'])(
    'finds the lowest point of a shoe, however it is tipped: %s',
    async (file) => {
      const { root, rig } = await loadBody(file)
      const shape = new Shape(rig, root)
      const figure = new Figure(rig)
      const node = rig.nodes.leftFoot!
      const at = new Vector3()
      for (const [x, z] of [
        [0, 0],
        [0.4, 0],
        [-0.4, 0],
        [0, 0.3],
        [0.2, -0.2]
      ]) {
        for (const joint of rig.order) figure.set(joint, rig.joints[joint]!.world)
        figure.pose.hips.copy(rig.joints.hips!.at)
        const tip = new Quaternion().setFromEuler(new Euler(x, 0, z))
        figure.set('leftFoot', tip.multiply(rig.joints.leftFoot!.world))
        figure.trace()
        node.quaternion.copy(figure.pose.turns.leftFoot!)
        root.updateMatrixWorld(true)
        let low = Infinity
        root.traverse((child) => {
          const mesh = child as SkinnedMesh
          if (!mesh.isSkinnedMesh) return
          for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
            mesh.getVertexPosition(i, at).applyMatrix4(mesh.matrixWorld)
            if (at.x > 0) low = Math.min(low, at.y)
          }
        })
        expect(Math.abs(shape.sole(figure, 'left') - low), `tipped by ${x} and ${z}`).toBeLessThan(0.006)
      }
    }
  )
})

describe('gestures from another skeleton', { timeout: 30_000 }, () => {
  const play = (root: Object3D, clip: AnimationClip, share: number) => {
    const mixer = new AnimationMixer(root)
    mixer.clipAction(clip).play()
    mixer.setTime(clip.duration * share)
    root.updateMatrixWorld(true)
  }

  it.each(AVATARS)('salutes on %s', async (file) => {
    const source = await loadClips('animations/Salute.glb')
    const { root, rig } = await loadBody(file)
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

  // Without some joints a clip is made over as a gesture is, and that also moves the elbows a little.
  it.each([
    ['a skeleton with axes of its own', [], 0.002],
    ['one without collarbones or a middle to its back', ['Spine1', 'LeftShoulder', 'RightShoulder'], 0.04]
  ])('turns the keys of a clip for %s', async (_, missing, within) => {
    const source = await loadClips('animations/idle-stable.glb')
    const { root } = await loadBody('avatars/ci-companion-teal-01.glb')
    for (const name of missing) root.getObjectByName(name)!.name = 'Part'
    const rig = readRig(root)!
    const from = mixamoRig(source.scene)!
    const retarget = new Retarget(from, rig)
    expect(retarget.alike).toBe(false)
    const [clip] = source.animations
    const take = takeOf(clip, from)
    const pose = emptyPose(rig.order)
    for (const share of [0, 0.3, 0.7]) {
      play(root, retarget.rekey(clip, 'idle'), share)
      retarget.sample(take, clip.duration * share, pose)
      const figure = new Figure(rig, pose)
      figure.trace()
      for (const joint of rig.order.filter((joint) => !isHead(joint))) {
        const off = rig.nodes[joint]!.getWorldPosition(new Vector3()).distanceTo(figure.at(joint))
        expect(off, joint).toBeLessThan(within)
      }
    }
  })

  it('leaves a clip as it is on the skeleton it was made for', async () => {
    const source = await loadClips('animations/rocketbox/rocketbox-anims-female.glb')
    const { rig } = await loadBody('avatars/rocketbox/Female_Adult_02.hd.glb')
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
