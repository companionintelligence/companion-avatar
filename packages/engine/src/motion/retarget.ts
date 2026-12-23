import {
  AnimationClip,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
  type Interpolant,
  type KeyframeTrack
} from 'three'
import {
  Figure,
  armOf,
  emptyPose,
  handOf,
  hingeOf,
  legOf,
  lowerBody,
  placeOf,
  sides,
  smooth,
  thighOf,
  type BodyPose,
  type Side
} from './figure'
import { SEGMENT, isArm, isFinger, isHead, jointOf, type Joint, type MotionRig } from './joints'

/** A clip and the skeleton it was recorded on, ready to be read at any moment. */
export interface Take {
  name: string
  duration: number
  rig: MotionRig
  turns: Partial<Record<Joint, Interpolant>>
  hips?: Interpolant
}

/** A hand and its own thigh. */
export interface Lap {
  /** Its place in the thigh's own axes: along it as a share of its length, and out from it in metres. */
  at: Vector3
  /** How the hand is turned against the thigh. */
  turn: Quaternion
  /** How sure it is that it rests there, 0 to 1. */
  near: number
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
  // Bones that run the same way can still be rolled about their length, and then knees and elbows fold aside.
  if (
    sides.some((side) =>
      [armOf(side), legOf(side)].some((limb) => hingeOf(a, limb).dot(hingeOf(b, limb)) < 0.97)
    )
  )
    return false
  return (Object.entries(SEGMENT) as [Joint, Joint][]).every(([joint, next]) => {
    const [first, second] = [along(a, joint, next), along(b, joint, next)]
    return !!first && !!second && first.dot(second) > 0.97
  })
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
  /** From a source joint's rotation to the target's. */
  private readonly carry: Partial<Record<Joint, Quaternion>> = {}
  /** Whether both skeletons agree on every joint's axes, so that a clip's keys mean the same on each. */
  readonly alike: boolean
  /** The joints that then take the clip's own keys. */
  private readonly copied: ReadonlySet<Joint>
  private readonly from: BodyPose
  private readonly to: Partial<Record<Joint, Quaternion>> = {}
  /** What says where a hand is: its knuckles, or its wrist when one of the skeletons has no fingers. */
  readonly part: 'Middle1' | 'Hand'

  readonly source: MotionRig
  readonly target: MotionRig

  constructor(source: MotionRig, target: MotionRig) {
    this.source = source
    this.target = target
    this.joints = target.order.filter((joint) => !isHead(joint))
    this.scale = target.joints.hips!.at.y / source.joints.hips!.at.y
    const palms = sides.every((side) => handOf(source, side) && handOf(target, side))
    // Arms that hang from a neck the clip turns are left out, since the gaze has the neck. So are feet and hands: two
    // soles can lie flat on the floor, and two palms on a table, with the bones above them turned differently.
    const apart = (joint: Joint) =>
      /hips|Foot|Toe/.test(joint) ||
      target.joints[joint]!.parent === 'neck' ||
      (palms && (/Hand$/.test(joint) || isFinger(joint)))
    this.alike = sameAxes(source, target)
    this.copied = new Set(this.alike ? this.joints.filter((joint) => !apart(joint)) : [])
    this.from = emptyPose(source.order)
    const has = (rig: MotionRig) => sides.every((side) => rig.joints[`${side}Middle1`])
    this.part = has(source) && has(target) ? 'Middle1' : 'Hand'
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
    if (/Hand$/.test(joint)) {
      const [a, b] = [handOf(this.source, side), handOf(this.target, side)]
      return a && b ? a.multiply(b.invert()) : this.align(`${side}ForeArm`)
    }
    let above: Joint | undefined
    let next = SEGMENT[joint]
    if (/ForeArm$/.test(joint)) above = `${side}Arm`
    else if (/(?:left|right)Leg$/.test(joint)) above = `${side}UpLeg`
    else if (isFinger(joint)) {
      const [finger, knuckle] = [joint.slice(0, -1), Number(joint.at(-1))]
      above = knuckle > 1 ? (`${finger}${knuckle - 1}` as Joint) : `${side}Hand`
      next = `${finger}${knuckle + 1}` as Joint
    }
    // An elbow, a knee or a knuckle starts from the limb above it, so what is left to turn is only the bend.
    const turn = above ? this.align(above) : new Quaternion()
    const along = (rig: MotionRig) => {
      const [here, there] = [rig.joints[joint], next && rig.joints[next]]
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
      const track = this.copied.has(joint) && take.turns[joint]
      if (track) {
        const key = track.evaluate(Math.min(take.duration, Math.max(0, time)))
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

  /** Put the target in the pose last sampled, and its hands by whatever they were by. */
  private pose(figure: Figure, { upper, head, both }: ClipOptions, hips: Vector3) {
    const { from, to, source, target } = this
    figure.pose.hips.copy(upper ? target.joints.hips!.at : hips)
    for (const joint of target.order) {
      const rest = target.joints[joint]!.world
      if (upper && figure.lower.has(joint)) figure.set(joint, rest)
      else if (isHead(joint) && head && from.turns[joint]) {
        const turn = from.turns[joint].clone().multiply(source.joints[joint]!.world.clone().invert())
        figure.set(joint, turn.multiply(rest))
      } else figure.set(joint, to[joint]!)
    }
    figure.trace()
    if (!head) {
      figure.face()
      figure.trace()
    }
    if (both) this.mirror(figure)
    else this.meet(figure)
  }

  /** Have the left arm do what the right one does, as they hold a book between them. */
  private mirror(figure: Figure) {
    const { target } = this
    for (const joint of target.order) {
      if (!isArm(joint) || !joint.startsWith('left')) continue
      const { x, y, z, w } = figure.turned(joint.replace('left', 'right') as Joint)
      figure.set(joint, new Quaternion(x, -y, -z, w).multiply(target.joints[joint]!.world))
    }
  }

  /**
   * A hand at the chin, on the far shoulder or against the other hand is there for a reason, and longer arms
   * or a broader chest would take it somewhere else. Put it where it was against the thing it was by.
   */
  private meet(figure: Figure) {
    const { source, target, from, part } = this
    const was = (joint: Joint) => placeOf(source, from.turns, from.hips, joint)
    const turned = (joint: Joint) =>
      from.turns[joint]!.clone().multiply(source.joints[joint]!.world.clone().invert())
    const hands = sides.map((side) => ({
      side,
      was: was(`${side}${part}`),
      at: figure.at(`${side}${part}`),
      turn: figure.world[`${side}Hand`]!.clone()
    }))
    const [left, right] = hands

    const apart = left.was.clone().sub(right.was)
    const joined = smooth(apart.length(), 0.26, 0.13)
    if (joined > 0) {
      const middle = left.at.clone().add(right.at).multiplyScalar(0.5)
      left.at.lerp(middle.clone().addScaledVector(apart, 0.5), joined)
      right.at.lerp(middle.addScaledVector(apart, -0.5), joined)
    }

    for (const { side, was: own, at, turn } of hands) {
      const far: Joint = side === 'left' ? 'rightArm' : 'leftArm'
      const by = (joint: Joint, chest: Joint, middle: Vector3, none: number, all: number) => {
        if (!source.joints[joint] || !target.joints[joint]) return
        const carried = turned(source.joints[chest] ? chest : 'spine')
        const off = own.clone().sub(was(joint)).applyQuaternion(carried.clone().invert())
        const share = smooth(off.distanceTo(middle), none, all)
        if (share === 0) return
        // Faces are alike from the eyes to the chin, but sit higher on one head joint than on another. A hand over
        // the mouth of the one would cover the eyes of the other.
        if (joint === 'head' && source.eyes && target.eyes) off.y += target.eyes - source.eyes
        const now = figure.turned(target.joints[chest] ? chest : (figure.back.at(-1) ?? 'hips'))
        at.lerp(off.applyQuaternion(now).add(figure.at(joint)), share)
        turn.slerp(now.multiply(carried.invert()).multiply(turn), share)
      }
      by(far, 'spine2', new Vector3(), 0.24, 0.13)
      by('head', 'head', new Vector3(0, 0.08, 0.03), 0.32, 0.19)
    }

    for (const { side, at, turn } of hands) figure.hold(side, part, at, turn)
  }

  /** Where the pose last sampled has a hand against its own thigh. */
  lap(side: Side): Lap {
    const { source, from, to, part } = this
    const [top, knee] = legOf(side)
    const place = (joint: Joint) => placeOf(source, from.turns, from.hips, joint)
    const thigh = thighOf(source, from.turns, from.hips, side).invert()
    const hip = place(top)
    const at = place(`${side}${part}`).sub(hip).applyQuaternion(thigh)
    at.x /= place(knee).distanceTo(hip)
    return { at, turn: thigh.multiply(to[`${side}Hand`]!), near: smooth(Math.hypot(at.y, at.z), 0.19, 0.14) }
  }

  /** The joint a foot stands on, on both skeletons. */
  private ball(side: Side): Joint {
    const toe: Joint = `${side}Toe`
    return this.source.joints[toe] && this.target.joints[toe] ? toe : `${side}Foot`
  }

  /** How far off a recorded foot, made as large as the target, the target's own foot is when both just stand. */
  private stance(): Record<Side, Vector3> {
    const { source, target, from, to, scale } = this
    const still: Take = { name: 'rest', duration: 0, rig: source, turns: {} }
    const { hips } = this.sample(still, 0, emptyPose(this.joints))
    const off = (side: Side) => {
      const ball = this.ball(side)
      return placeOf(target, to, hips, ball).addScaledVector(
        placeOf(source, from.turns, from.hips, ball),
        -scale
      )
    }
    return { left: off('left'), right: off('right') }
  }

  /** Where the pose last read has the ball of a foot, on the target's legs. */
  private footAt(side: Side, stance: Record<Side, Vector3>): Vector3 {
    const { source, from, scale } = this
    return placeOf(source, from.turns, from.hips, this.ball(side)).multiplyScalar(scale).add(stance[side])
  }

  /**
   * What to take off each frame of a recording so that it starts and stops on one spot, on the floor. Some were
   * made with the feet under it, and hardly any ends where it began.
   */
  private drift(take: Take, from: number, times: Float32Array, stance: Record<Side, Vector3>): Vector3[] {
    const { source, target, scale } = this
    const frames = Array.from(times, (time) => {
      const { hips } = readTake(take, from + time, this.from)
      return { hips: hips.clone(), left: this.footAt('left', stance), right: this.footAt('right', stance) }
    })
    // Most of the time a foot is on the floor, so the middle one of all the lower feet is one that stands.
    const heights = frames.map((feet) =>
      Math.min(...sides.map((side) => feet[side].y - target.joints[this.ball(side)]!.at.y))
    )
    const height = heights.sort((a, b) => a - b)[frames.length >> 1]
    const off = ({ hips }: (typeof frames)[number]) =>
      hips.clone().sub(source.joints.hips!.at).multiplyScalar(scale).setY(height)
    // The way back is made while both feet are on the move, where nobody sees it. A standing foot would slide.
    let way = 0
    const ways = frames.map((feet, i) => {
      if (!i) return 0
      const went = sides.map((side) =>
        v
          .copy(feet[side])
          .sub(frames[i - 1][side])
          .setY(0)
          .length()
      )
      return (way += Math.min(...went) + 0.02 * (times[i] - times[i - 1]))
    })
    const [first, last] = [off(frames[0]), off(frames[frames.length - 1])]
    return ways.map((here) => first.clone().lerp(last, here / way))
  }

  /** Put the feet where the recording has them. The same turns skate them about on legs of other proportions. */
  private tread(figure: Figure, stance: Record<Side, Vector3>, drift: Vector3) {
    const ankle = (side: Side) =>
      this.footAt(side, stance)
        .sub(drift)
        .sub(figure.at(this.ball(side)))
        .add(figure.at(`${side}Foot`))
    figure.plant({ left: ankle('left'), right: ankle('right') })
    figure.trace()
  }

  /**
   * A clip with each of its own keys turned for the target. It puts no hand or foot back in its place, as `clip` does,
   * but a whole catalogue of clips takes hardly any time.
   */
  rekey(recorded: AnimationClip, name: string): AnimationClip {
    const { source, target, scale, carry } = this
    // Where one of them lacks a joint, the next one makes its turns as well, and that takes more than turning keys.
    if (this.joints.some((joint) => source.joints[joint]?.parent !== target.joints[joint]!.parent))
      return this.clip(takeOf(recorded, source), name)
    const back = target.hipsParent.clone().invert()
    const tracks = recorded.tracks.flatMap((track) => {
      const [node, property] = track.name.split('.')
      const joint = jointOf(node)
      if (!joint || !carry[joint] || isHead(joint)) return []
      const [from, to] = [source.joints[joint]!, target.joints[joint]!]
      const turned = track.clone()
      turned.name = `${target.nodes[joint]!.name}.${property}`
      const { values } = turned
      if (property === 'quaternion') {
        const outer = to.between.clone().invert()
        if (to.parent) outer.multiply(p.copy(carry[to.parent]!).invert())
        outer.multiply(from.between)
        for (let i = 0; i < values.length; i += 4)
          q.fromArray(values, i).premultiply(outer).multiply(carry[joint]).toArray(values, i)
      } else if (property === 'position' && joint === 'hips')
        for (let i = 0; i < values.length; i += 3)
          v.fromArray(values, i)
            .applyMatrix4(source.hipsParent)
            .sub(from.at)
            .multiplyScalar(scale)
            .add(to.at)
            .applyMatrix4(back)
            .toArray(values, i)
      else return []
      return [turned]
    })
    return new AnimationClip(name, recorded.duration, tracks)
  }

  /** The clip made over for the target, as tracks on its own nodes, so an ordinary mixer can play it. */
  clip(take: Take, name: string, options: ClipOptions = {}): AnimationClip {
    const { fps = 30, from = 0, to = take.duration, upper = false, head = false, round = false } = options
    const { target } = this
    const frames = Math.max(2, Math.round((to - from) * fps) + 1)
    const times = Float32Array.from({ length: frames }, (_, i) => ((to - from) * i) / (frames - 1))
    const lower = lowerBody(target)
    const joints = target.order.filter(
      (joint) =>
        (isHead(joint) ? head : !(upper && lower.has(joint))) &&
        (take.turns[joint] || !this.source.joints[joint])
    )
    const values = new Map(joints.map((joint) => [joint, new Float32Array(frames * 4)]))
    const hips = new Float32Array(frames * 3)
    const sampled = emptyPose(this.joints)
    const figure = new Figure(target)
    const back = target.hipsParent.clone().invert()
    const stance = this.stance()
    const drift = upper ? undefined : this.drift(take, from, times, stance)
    for (let i = 0; i < frames; i++) {
      const at = round && i === frames - 1 ? 0 : i
      this.sample(take, from + times[at], sampled)
      if (drift) sampled.hips.sub(drift[at])
      this.pose(figure, options, sampled.hips)
      if (drift) this.tread(figure, stance, drift[at])
      for (const joint of joints) {
        const turn = figure.pose.turns[joint]!
        const row = values.get(joint)!
        // Keep neighbouring keys on the same side of the sphere, so a mixer does not go the long way round.
        if (i && p.fromArray(row, (i - 1) * 4).dot(turn) < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w)
        turn.toArray(row, i * 4)
      }
      v.copy(figure.pose.hips)
        .applyMatrix4(back)
        .toArray(hips, i * 3)
    }
    const nodeOf = (joint: Joint) => target.nodes[joint]!.name
    const tracks: KeyframeTrack[] = joints.map(
      (joint) => new QuaternionKeyframeTrack(`${nodeOf(joint)}.quaternion`, times, values.get(joint)!)
    )
    if (!upper) tracks.push(new VectorKeyframeTrack(`${nodeOf('hips')}.position`, times, hips))
    return new AnimationClip(name, to - from, tracks)
  }
}

export interface ClipOptions {
  fps?: number
  /** The part of the clip to make over, seconds. */
  from?: number
  to?: number
  /** Leave the legs and hips out, so the body goes on standing or sitting as it was. */
  upper?: boolean
  /** Bring the clip's own turns of the head. They are left to the gaze otherwise. */
  head?: boolean
  /** Have the left arm do what the right one does. */
  both?: boolean
  /** End in the pose it begins in, so that it can go round. Some recordings leave out the frame that closes them. */
  round?: boolean
}
