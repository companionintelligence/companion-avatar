import {
  AnimationClip,
  Matrix4,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
  type Interpolant,
  type KeyframeTrack
} from 'three'
import { SEGMENT, isFinger, isHead, jointOf, type Joint, type MotionRig } from './joints'

/** A clip and the skeleton it was recorded on, ready to be read at any moment. */
export interface Take {
  name: string
  duration: number
  rig: MotionRig
  turns: Partial<Record<Joint, Interpolant>>
  hips?: Interpolant
}

/** A pose: each joint's rotation in its own parent's space, and the hips' place in the avatar's frame. */
export interface BodyPose {
  turns: Partial<Record<Joint, Quaternion>>
  hips: Vector3
}

/** Where a clip has carried its body, to be taken out so the avatar can be moved instead. */
export interface Root {
  x: number
  z: number
  yaw: number
}

const UP = new Vector3(0, 1, 0)
const q = new Quaternion()
const p = new Quaternion()
const v = new Vector3()

export const emptyPose = (joints: readonly Joint[]): BodyPose => ({
  turns: Object.fromEntries(joints.map((joint) => [joint, new Quaternion()])),
  hips: new Vector3()
})

export function takeOf(clip: AnimationClip, rig: MotionRig): Take {
  const take: Take = { name: clip.name, duration: clip.duration, rig, turns: {} }
  // A VRM motion file says which node is which joint, and its nodes can be called anything.
  const named = new Map(rig.order.map((joint) => [rig.nodes[joint]?.name, joint]))
  for (const track of clip.tracks) {
    const dot = track.name.lastIndexOf('.')
    const node = track.name.slice(0, dot)
    const joint = named.get(node) ?? jointOf(node)
    if (!joint || !rig.joints[joint]) continue
    const property = track.name.slice(dot + 1)
    if (property === 'quaternion') take.turns[joint] = interpolantOf(track)
    else if (property === 'position' && joint === 'hips') take.hips = interpolantOf(track)
  }
  return take
}

// Set on each track by its interpolation mode, and missing from the published types.
const interpolantOf = (track: KeyframeTrack) =>
  (track as KeyframeTrack & { createInterpolant(): Interpolant }).createInterpolant()

/** Each joint's rotation in the clip's own avatar frame, and where its hips are, at a moment. */
export function readTake(take: Take, time: number, out: BodyPose, root?: Root): BodyPose {
  const { joints, order, hipsParent } = take.rig
  const t = Math.min(take.duration, Math.max(0, time))
  for (const joint of order) {
    const { parent, between, world } = joints[joint]!
    const turn = (out.turns[joint] ??= new Quaternion())
    const track = take.turns[joint]
    if (parent) turn.copy(out.turns[parent]!)
    else turn.identity()
    if (track) {
      // Quantised keys come out a little short of unit length.
      q.fromArray(track.evaluate(t) as unknown as number[]).normalize()
      turn.multiply(between).multiply(q)
    } else if (parent) turn.multiply(p.copy(joints[parent]!.world).invert()).multiply(world)
    else turn.copy(world)
    turn.normalize()
  }
  if (take.hips) out.hips.fromArray(take.hips.evaluate(t) as unknown as number[]).applyMatrix4(hipsParent)
  else out.hips.copy(joints.hips!.at)
  if (root) {
    q.setFromAxisAngle(UP, -root.yaw)
    out.hips.x -= root.x
    out.hips.z -= root.z
    out.hips.applyQuaternion(q)
    for (const joint of order) out.turns[joint]!.premultiply(q)
  }
  return out
}

/** Whether two skeletons agree on every joint's axes, so a rotation means the same thing on both. */
function sameAxes(a: MotionRig, b: MotionRig): boolean {
  if (/^Bip01/.test(a.nodes.hips!.name) !== /^Bip01/.test(b.nodes.hips!.name)) return false
  const along = (rig: MotionRig, joint: Joint, next: Joint) =>
    rig.joints[joint] && rig.joints[next]
      ? rig.joints[next].at
          .clone()
          .sub(rig.joints[joint].at)
          .normalize()
          .applyQuaternion(rig.joints[joint].world.clone().invert())
      : undefined
  // Across the shoulders in the chest's own axes, which a limb's length alone would not settle.
  const across = (rig: MotionRig) =>
    rig.joints
      .leftArm!.at.clone()
      .sub(rig.joints.rightArm!.at)
      .normalize()
      .applyQuaternion(
        (rig.joints.spine2 ?? rig.joints.spine1 ?? rig.joints.spine ?? rig.joints.hips)!.world
          .clone()
          .invert()
      )
  if (across(a).dot(across(b)) < 0.97) return false
  return (Object.entries(SEGMENT) as [Joint, Joint][]).every(([joint, next]) => {
    const [first, second] = [along(a, joint, next), along(b, joint, next)]
    return !!first && !!second && first.dot(second) > 0.97
  })
}

/** How a hand lies at rest in the avatar's frame: its fingers along X, the back of the left hand or the palm of the right along Y. */
export function handOf(rig: MotionRig, side: 'left' | 'right'): Quaternion | undefined {
  const hand = rig.joints[`${side}Hand`]
  const index = rig.joints[`${side}Index1`]
  const pinky = rig.joints[`${side}Pinky1`] ?? rig.joints[`${side}Ring1`]
  if (!hand || !index || !pinky) return undefined
  const along = index.at.clone().add(pinky.at).multiplyScalar(0.5).sub(hand.at).normalize()
  const face = index.at.clone().sub(pinky.at).cross(along).normalize()
  const basis = new Matrix4().makeBasis(along, face, along.clone().cross(face))
  return new Quaternion().setFromRotationMatrix(basis)
}

/**
 * Carries motion from the skeleton it was recorded on to another.
 *
 * The rigs differ in three ways that matter: which way each joint's axes run, how the arms hang when
 * nothing moves them (level in a T-pose, 45 degrees down in the others), and how long the legs are. A
 * joint's turn away from rest means the same on both once the limbs are made to point the same way first.
 */
export class Retarget {
  /** Leg length of the target against the source's, which every hip movement and stride is scaled by. */
  readonly scale: number
  /** The target's joints that a clip can move: all but the head and neck, which the gaze owns. */
  readonly joints: readonly Joint[]
  /** From a source joint's rotation to the target's. Empty when the axes already agree. */
  private readonly carry: Partial<Record<Joint, Quaternion>> = {}
  private readonly direct: boolean
  private readonly from: BodyPose
  private readonly to: Partial<Record<Joint, Quaternion>> = {}

  readonly source: MotionRig
  readonly target: MotionRig

  constructor(source: MotionRig, target: MotionRig) {
    this.source = source
    this.target = target
    this.joints = target.order.filter((joint) => !isHead(joint))
    this.scale = target.joints.hips!.at.y / source.joints.hips!.at.y
    this.direct = sameAxes(source, target)
    this.from = emptyPose(source.order)
    for (const joint of target.order) this.to[joint] = new Quaternion()
    for (const joint of target.order) {
      const [a, b] = [source.joints[joint], target.joints[joint]]
      if (!a || !b) continue
      this.carry[joint] = a.world.clone().invert().multiply(this.align(joint)).multiply(b.world).normalize()
    }
  }

  /** The turn that makes the target's limb point where the source's does while both rest. */
  private align(joint: Joint): Quaternion {
    const side = joint.startsWith('left') ? 'left' : 'right'
    if (/Hand$/.test(joint) || isFinger(joint)) {
      const [a, b] = [handOf(this.source, side), handOf(this.target, side)]
      return a && b ? a.multiply(b.invert()) : this.align(`${side}ForeArm`)
    }
    const next = SEGMENT[joint]
    if (!next) return new Quaternion()
    // An elbow or a knee starts from the limb above it, so what is left to turn is only the bend.
    const turn = /ForeArm$/.test(joint)
      ? this.align(`${side}Arm`)
      : /(?:left|right)Leg$/.test(joint)
        ? this.align(`${side}UpLeg`)
        : new Quaternion()
    const along = (rig: MotionRig) => {
      const [here, there] = [rig.joints[joint], rig.joints[next]]
      return here && there ? there.at.clone().sub(here.at).normalize() : undefined
    }
    const [a, b] = [along(this.source), along(this.target)]
    return a && b ? new Quaternion().setFromUnitVectors(b.applyQuaternion(turn), a).multiply(turn) : turn
  }

  /** The target's pose at a moment of a clip. */
  sample(take: Take, time: number, out: BodyPose, root?: Root): BodyPose {
    const { from, to, target } = this
    readTake(take, time, from, root)
    for (const joint of target.order) {
      const { parent, between, world } = target.joints[joint]!
      const turn = to[joint]!
      const outer = parent ? p.copy(to[parent]!).multiply(between) : p.copy(between)
      const source = from.turns[joint]
      const carry = this.carry[joint]
      // The clip's own neck is never played, so what hangs from it is worked out with the neck at rest.
      if (this.direct && take.turns[joint] && joint !== 'hips' && !isHead(joint)) {
        const key = take.turns[joint].evaluate(Math.min(take.duration, Math.max(0, time)))
        turn.copy(outer).multiply(q.fromArray(key as unknown as number[]).normalize())
      } else if (source && carry && !isHead(joint)) turn.copy(source).multiply(carry)
      else if (parent)
        turn.copy(to[parent]!).multiply(q.copy(target.joints[parent]!.world).invert()).multiply(world)
      else turn.copy(world)
      turn.normalize()
      if (out.turns[joint]) out.turns[joint].copy(outer.invert().multiply(turn)).normalize()
    }
    const [a, b] = [this.source.joints.hips!.at, target.joints.hips!.at]
    out.hips.copy(from.hips).sub(a).multiplyScalar(this.scale).add(b)
    return out
  }

  /**
   * The clip made over for the target, as tracks on its own nodes, so an ordinary mixer can play it.
   * The hips move only when `travel` is set: a gesture recorded on longer legs would sink otherwise.
   */
  clip(
    take: Take,
    name: string,
    { fps = 30, from = 0, to = take.duration, travel = true, only = () => true }: ClipOptions = {}
  ): AnimationClip {
    const frames = Math.max(2, Math.round((to - from) * fps) + 1)
    const times = Float32Array.from({ length: frames }, (_, i) => ((to - from) * i) / (frames - 1))
    const joints = this.joints.filter(
      (joint) => only(joint) && (take.turns[joint] || !this.source.joints[joint])
    )
    const values = new Map(joints.map((joint) => [joint, new Float32Array(frames * 4)]))
    const hips = new Float32Array(frames * 3)
    const pose = emptyPose(joints)
    const back = this.target.hipsParent.clone().invert()
    for (let i = 0; i < frames; i++) {
      this.sample(take, from + times[i], pose)
      for (const joint of joints) {
        const turn = pose.turns[joint]!
        const row = values.get(joint)!
        // Keep neighbouring keys on the same side of the sphere, so a mixer does not go the long way round.
        if (i && p.fromArray(row, (i - 1) * 4).dot(turn) < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w)
        turn.toArray(row, i * 4)
      }
      v.copy(pose.hips)
        .applyMatrix4(back)
        .toArray(hips, i * 3)
    }
    const nodeOf = (joint: Joint) => this.target.nodes[joint]!.name
    const tracks: KeyframeTrack[] = joints.map(
      (joint) => new QuaternionKeyframeTrack(`${nodeOf(joint)}.quaternion`, times, values.get(joint)!)
    )
    if (travel && only('hips'))
      tracks.push(new VectorKeyframeTrack(`${nodeOf('hips')}.position`, times, hips))
    return new AnimationClip(name, to - from, tracks)
  }
}

export interface ClipOptions {
  fps?: number
  from?: number
  to?: number
  travel?: boolean
  only?: (joint: Joint) => boolean
}
