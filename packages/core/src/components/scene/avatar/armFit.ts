import * as THREE from 'three'

import { restFrame, restLocal } from '../../../services/emote/modules/faceFrame'

type Joints = ReadonlyMap<string, THREE.Object3D | null>

const UP = new THREE.Vector3(0, 1, 0)
const DOWN = new THREE.Vector3(0, -1, 0)

/** How far from straight down the arms of an avatar can be modelled, and how straight its elbows, for its clips to be fitted. */
const ARMS_DOWN = THREE.MathUtils.degToRad(50)
const ELBOW_BENT = THREE.MathUtils.degToRad(10)

/** How far above its lowest an arm still counts as hanging. */
const HANGING = THREE.MathUtils.degToRad(3)

/** The roll about its own line, +y, that a joint's rotation holds next to a change of direction. */
export const rollOf = ({ y, w }: THREE.Quaternion): number => 2 * Math.atan2(y, w)

const rollBy = (angle: number) => new THREE.Quaternion().setFromAxisAngle(UP, angle)

/** The sideways part of where a joint's rotation points its bone, seen along the bone before it. */
const lean = (rotation: THREE.Quaternion) => {
  const { x, z } = UP.clone().applyQuaternion(rotation)
  return new THREE.Vector2(x, z)
}

const trackOf = (clip: THREE.AnimationClip, joint: THREE.Object3D | null | undefined) =>
  clip.tracks.find((track) => track.name === `${joint?.name}.quaternion`)

/** Rewrites every rotation of a track, in place, as `before` · rotation · `after`. */
const turnKeys = ({ values }: THREE.KeyframeTrack, before: THREE.Quaternion, after = new THREE.Quaternion()): void => {
  const rotation = new THREE.Quaternion()
  for (let i = 0; i < values.length; i += 4) {
    rotation.fromArray(values, i).premultiply(before).multiply(after).normalize().toArray(values, i)
  }
}

/** Reads a rotation track at any time. */
const reader = ({ times, values }: THREE.KeyframeTrack) => {
  const track = new THREE.QuaternionLinearInterpolant(times, values, 4, new Float32Array(4))
  return (time: number, into: THREE.Quaternion) => into.fromArray(track.evaluate(time) as ArrayLike<number> as number[])
}

/**
 * The roll that lays the avatar's knuckles along the line the clip's lie on, from the first finger to the last. Hands
 * without fingers have nothing to tell it by.
 */
const palmRoll = (side: string, joints: Joints, clipJoints: Joints): number => {
  const [avatar, clip] = [joints, clipJoints].map((rig) => {
    const [first, last] = ['handindex1', 'handpinky1'].map((name) => rig.get(side + name)?.position)
    return first && last && last.clone().sub(first)
  })
  return avatar && clip ? Math.atan2(avatar.z, avatar.x) - Math.atan2(clip.z, clip.x) : 0
}

/** Puts the collar bone where the avatar's rests while the arm hangs, and leaves the arm pointing where it did. */
const restCollarBone = (
  collarBone: THREE.Object3D,
  collarTrack: THREE.KeyframeTrack,
  armTrack: THREE.KeyframeTrack,
  chest: THREE.Quaternion
): void => {
  const collarAt = reader(collarTrack)
  const armAt = reader(armTrack)
  const [collar, arm] = [new THREE.Quaternion(), new THREE.Quaternion()]
  const times = [...new Set([...collarTrack.times, ...armTrack.times])].sort((a, b) => a - b)

  const down = DOWN.clone().applyQuaternion(chest.clone().invert())
  const raised = times.map((time) =>
    UP.clone().applyQuaternion(collarAt(time, collar).multiply(armAt(time, arm))).angleTo(down)
  )
  const lowest = Math.min(...raised)

  // Where the clip rests it: its mean over the moments at which the arm hangs
  const sum = new THREE.Vector4(0, 0, 0, 0)
  times.forEach((time, i) => {
    if (raised[i] > lowest + HANGING) return
    const { x, y, z, w } = collarAt(time, collar)
    const key = new THREE.Vector4(x, y, z, w)
    sum.addScaledVector(key, key.dot(sum) < 0 ? -1 : 1)
  })
  const clipRest = new THREE.Quaternion(sum.x, sum.y, sum.z, sum.w).normalize()
  const turn = restLocal(collarBone, new THREE.Quaternion()).multiply(clipRest.invert())
  const back = turn.clone().invert()

  const values = new Float32Array(4 * times.length)
  times.forEach((time, i) => {
    collarAt(time, collar)
    armAt(time, arm).premultiply(collar).premultiply(back).premultiply(collar.invert()).normalize().toArray(values, 4 * i)
  })
  armTrack.times = new Float32Array(times)
  armTrack.values = values
  turnKeys(collarTrack, turn)
}

/**
 * Fits the arms of a clip, in place, to an avatar modelled with its arms down and its elbows bent, as the Ready Player
 * Me avatars are.
 *
 * Every rig here lays its bones along +y, so a clip points an avatar's limbs the right way as it is. How a limb is
 * rolled about that line is each rig's own choice, though, and so is where the collar bones rest. The clips were made
 * on three rigs that chose otherwise than the avatars': on the men the upper arms came out rolled 13 degrees too far
 * and the collar bones 15 too low, which wrung and slumped their shoulders, and on the women 30 too far and 5 too high,
 * which squared them.
 *
 * The bodies themselves tell the difference. An elbow bends one way only, so the upper arm is rolled until the clip's
 * elbow bends the way the avatar's was built to, the forearm goes with it, and the hand is rolled until its knuckles
 * lie as the clip's do. A collar bone rests where the avatar's does while the arm hangs, and moves from there as
 * recorded. Nothing of this changes where the arms and the fingers point.
 *
 * An avatar modelled with straight arms has no elbow to tell by. It keeps the clip's own rotations.
 */
export const fitArms = (
  clip: THREE.AnimationClip,
  root: THREE.Object3D,
  joints: Joints,
  clipJoints: Joints
): void => {
  for (const side of ['left', 'right']) {
    const [collarBone, arm, forearm, hand] = ['shoulder', 'arm', 'forearm', 'hand'].map((name) => joints.get(side + name))
    const [collarTrack, armTrack, forearmTrack] = [collarBone, arm, forearm].map((joint) => trackOf(clip, joint))
    if (!collarBone?.parent || !arm || !forearm || !collarTrack || !armTrack || !forearmTrack) continue

    const elbow = restLocal(forearm, new THREE.Quaternion())
    const built = lean(elbow)
    if (built.length() < Math.sin(ELBOW_BENT)) continue
    if (UP.clone().applyQuaternion(restFrame(arm, root)).angleTo(DOWN) > ARMS_DOWN) continue

    const bends = new THREE.Vector2()
    const key = new THREE.Quaternion()
    for (let i = 0; i < forearmTrack.values.length; i += 4) bends.add(lean(key.fromArray(forearmTrack.values, i)))
    const armRoll = built.angle() - bends.angle()
    const forearmRoll = armRoll + rollOf(elbow)
    turnKeys(armTrack, new THREE.Quaternion(), rollBy(armRoll))
    turnKeys(forearmTrack, rollBy(-armRoll), rollBy(forearmRoll))

    const handRoll = palmRoll(side, joints, clipJoints)
    const handTrack = trackOf(clip, hand)
    if (handTrack) turnKeys(handTrack, rollBy(-forearmRoll), rollBy(handRoll))
    for (const [name, finger] of joints) {
      const fingerTrack = name.startsWith(`${side}hand`) && finger !== hand && trackOf(clip, finger)
      if (fingerTrack) turnKeys(fingerTrack, rollBy(-handRoll), rollBy(handRoll))
    }

    restCollarBone(collarBone, collarTrack, armTrack, restFrame(collarBone.parent, root))
  }
}
