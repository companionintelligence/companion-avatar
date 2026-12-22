import { Matrix4, Quaternion, Vector3, type AnimationClip, type Object3D } from 'three'
import { isArm, isFinger, isLeg, readRig, type Joint, type MotionRig } from './joints'
import {
  Retarget,
  emptyPose,
  handOf,
  readTake,
  takeOf,
  type BodyPose,
  type Root,
  type Take
} from './retarget'

/** What the body is doing this frame, as the director tells it. */
export interface BodyStep {
  /** Metres a second over the floor, whichever way. */
  speed: number
  /** Metres walked since the scene began. It falls while stepping back. */
  travelled: number
  /** Radians turned on the spot since the scene began. */
  turned: number
  posture: 'stand' | 'sitting' | 'seated' | 'rising'
  /** How far through sitting down or standing up, 0 to 1. */
  progress: number
  /** Top of the seat in use above the floor, metres. */
  seat: number
  /** The avatar's size: 1 is life size. */
  size: number
  /** How much a gesture or a talking clip needs the arms, 0 to 1. */
  gesture: number
  /** What the open hand is held out to, in the avatar's own frame and at its own size. */
  point?: Vector3
}

interface Stride {
  take: Take
  /** Ground covered by one loop, metres on the source's legs. */
  length: number
  drift: number
  /** When the left heel lands, as a share of the loop. */
  contact: number
}

interface Turn {
  take: Take
  /** Heading at even steps through the clip, always growing, radians. */
  heading: Float32Array
  end: Root
}

interface Span {
  take: Take
  from: number
  to: number
  /** How far off its feet the clip leaves the hips. */
  end: number
}

/** The walking, turning and chair clips of one Rocketbox set, measured once. */
export interface BodyClips {
  rig: MotionRig
  stroll: Stride
  walk: Stride
  left: Turn
  right: Turn
  sit: Span
  seated: Take
  rise: Span
}

const FRONT = new Vector3(0, 0, 1)
const sides = ['left', 'right'] as const
type Side = (typeof sides)[number]
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const smooth = (value: number) => {
  const t = clamp(value, 0, 1)
  return t * t * (3 - 2 * t)
}
const wrap = (value: number, size: number) => ((value % size) + size) % size

/** The Rocketbox chair, and how far behind the feet its hips land, metres. */
const chair = 0.48
const depth = 0.454

/** Where a joint is in the avatar's frame, given every rotation above it. */
function placeOf(
  rig: MotionRig,
  world: BodyPose['turns'],
  hips: Vector3,
  joint: Joint,
  out: Vector3
): Vector3 {
  const { parent, at } = rig.joints[joint]!
  if (!parent) return out.copy(hips)
  const above = rig.joints[parent]!
  const offset = at
    .clone()
    .sub(above.at)
    .applyQuaternion(above.world.clone().invert())
    .applyQuaternion(world[parent]!)
  return placeOf(rig, world, hips, parent, out).add(offset)
}

export function measureClips(animations: readonly AnimationClip[], root: Object3D): BodyClips | undefined {
  const rig = readRig(root)
  if (!rig) return undefined
  const find = (name: string) => {
    const clip = animations.find((animation) => animation.name === name)
    return clip && takeOf(clip, rig)
  }
  const pose = emptyPose(rig.order)
  const hipsAt = (take: Take, time: number) => readTake(take, time, pose).hips.clone()

  const stride = (take: Take): Stride => {
    const [a, b] = [hipsAt(take, 0), hipsAt(take, take.duration)]
    const foot = new Vector3()
    let ahead = -Infinity
    let contact = 0
    for (let i = 0; i < 90; i++) {
      readTake(take, (i / 90) * take.duration, pose)
      const reach = placeOf(rig, pose.turns, pose.hips, 'leftFoot', foot).z - pose.hips.z
      if (reach > ahead) [ahead, contact] = [reach, i / 90]
    }
    return { take, length: b.z - a.z, drift: b.x - a.x, contact }
  }
  const turn = (take: Take): Turn => {
    const steps = 120
    const heading = new Float32Array(steps + 1)
    const start = readTake(take, 0, pose).turns.hips!.clone().invert()
    const from = pose.hips.clone()
    const front = new Vector3()
    for (let i = 1; i <= steps; i++) {
      front.set(0, 0, 1).applyQuaternion(
        readTake(take, (i / steps) * take.duration, pose)
          .turns.hips!.clone()
          .multiply(start)
      )
      heading[i] = Math.max(heading[i - 1], Math.abs(Math.atan2(front.x, front.z)))
    }
    return {
      take,
      heading,
      end: { x: pose.hips.x - from.x, z: pose.hips.z - from.z, yaw: Math.atan2(front.x, front.z) }
    }
  }
  /** The part of a clip where the hips are on the move, without the waiting at either end. */
  const span = (take: Take): Span => {
    const steps = 160
    const [a, b] = [hipsAt(take, 0), hipsAt(take, take.duration)]
    const at = (i: number) => (i / steps) * take.duration
    let from = 0
    while (from < steps && hipsAt(take, at(from)).distanceTo(a) < 0.012) from++
    let to = steps
    while (to > from && hipsAt(take, at(to)).distanceTo(b) < 0.012) to--
    return {
      take,
      from: Math.max(0, at(from) - 0.18),
      to: Math.min(take.duration, at(to) + 0.3),
      end: b.z - a.z
    }
  }

  const [stroll, walk, left, right] = [
    find('stroll'),
    find('walk'),
    find('turn_left_90'),
    find('turn_right_90')
  ]
  const [sit, seated, rise] = [find('sit_down_chair'), find('sit_chair_idle'), find('stand_up_chair')]
  if (!stroll || !walk || !left || !right || !sit || !seated || !rise) return undefined
  return {
    rig,
    stroll: stride(stroll),
    walk: stride(walk),
    left: turn(left),
    right: turn(right),
    sit: span(sit),
    seated,
    rise: span(rise)
  }
}

type Channel = 'walk' | 'left' | 'right' | 'sit' | 'seated' | 'rise'
const channels: readonly Channel[] = ['walk', 'left', 'right', 'sit', 'seated', 'rise']

/**
 * Walking, turning, sitting and pointing, laid over whatever clip the avatar is playing.
 *
 * It runs after the mixer has posed the skeleton. `restore` puts the mixer's own pose back before the
 * next frame, because a mixer only writes the values that changed and would otherwise blend with this.
 * The feet follow the ground covered, not the clock, so they hold still while the body passes over them.
 */
export class BodyMotion {
  private readonly retarget: Retarget
  private readonly nodes: [Joint, Object3D][]
  /** What the mixer wrote, in each node's own space. */
  private readonly saved = new Map<Object3D, Quaternion>()
  private readonly savedHips = new Vector3()
  private written = false
  private readonly pose: BodyPose
  private readonly sampled: BodyPose
  private readonly other: BodyPose
  private readonly world: BodyPose['turns'] = {}
  private readonly weight: Record<Channel, number> = {
    walk: 0,
    left: 0,
    right: 0,
    sit: 0,
    seated: 0,
    rise: 0
  }
  /** The legs, and everything between them and the hips: the Biped hangs its thighs from the spine. */
  private readonly lower: ReadonlySet<Joint>
  private readonly toHips: Matrix4
  private stride = 0
  private walked?: number
  private spun?: number
  private turnedBy = { left: 0, right: 0 }
  private clock = 0
  private pace = 1
  private pointing = 0
  private readonly aim = new Vector3()
  private hand: Side = 'right'

  readonly rig: MotionRig
  readonly clips: BodyClips

  constructor(rig: MotionRig, clips: BodyClips) {
    this.rig = rig
    this.clips = clips
    this.retarget = new Retarget(clips.rig, rig)
    const joints = this.retarget.joints
    this.nodes = joints.map((joint) => [joint, rig.nodes[joint]!])
    for (const [, node] of this.nodes) this.saved.set(node, new Quaternion())
    this.pose = emptyPose(joints)
    this.sampled = emptyPose(joints)
    this.other = emptyPose(joints)
    for (const joint of rig.order) this.world[joint] = new Quaternion()
    const lower = new Set<Joint>(joints.filter(isLeg))
    for (const side of sides)
      for (let joint: Joint | undefined = `${side}UpLeg`; joint; joint = rig.joints[joint]?.parent)
        lower.add(joint)
    this.lower = lower
    this.toHips = rig.hipsParent.clone().invert()
  }

  /** Whether anything but the mixer's own pose is showing. */
  get active() {
    return this.pointing > 0.001 || channels.some((channel) => this.weight[channel] > 0.001)
  }

  /** How much of the body is walking or turning, 0 to 1: the eyes look ahead while it does. */
  get walking() {
    return Math.min(1, this.weight.walk + this.weight.left + this.weight.right)
  }

  /** Put the mixer's pose back. Call it before the mixer runs. */
  restore() {
    if (!this.written) return
    for (const [node, turn] of this.saved) node.quaternion.copy(turn)
    this.rig.nodes.hips!.position.copy(this.savedHips)
    this.written = false
  }

  private settle(channel: Channel, target: number, rise: number, fall: number, dt: number) {
    const now = this.weight[channel]
    this.weight[channel] =
      target > now ? Math.min(target, now + rise * dt) : Math.max(target, now - fall * dt)
  }

  /** Lay this frame's motion over the pose the mixer left in the nodes. */
  update(dt: number, step: BodyStep) {
    dt = clamp(dt, 0, 0.1)
    const { clips } = this
    const legs = this.retarget.scale * step.size

    // How far each foot has carried the body since the last frame. A jump is a new place, not a stride.
    const went = clamp(step.travelled - (this.walked ?? step.travelled), -0.2, 0.2)
    const spun = clamp(step.turned - (this.spun ?? step.turned), -0.4, 0.4)
    this.walked = step.travelled
    this.spun = step.turned

    const standing = step.posture === 'stand'
    const speed = Math.abs(step.speed) / legs
    const fast = clamp((speed - 0.93) / 0.28, 0, 1)
    this.pace += (fast - this.pace) * Math.min(1, dt * 6)
    const length = clips.stroll.length + (clips.walk.length - clips.stroll.length) * this.pace
    this.stride = wrap(this.stride + went / (length * legs), 1)
    this.settle('walk', smooth(speed / 0.32), 5, 4, dt)

    const turning = standing && speed < 0.08 && Math.abs(spun) > dt * 0.35
    for (const side of sides) {
      const mine = side === 'left' ? spun : -spun
      if (turning && mine > 0) this.turnedBy[side] = wrap(this.turnedBy[side] + mine, Math.PI / 2)
      this.settle(side, turning && mine > 0 ? 1 : 0, 7, 3.6, dt)
      if (this.weight[side] === 0) this.turnedBy[side] = 0
    }

    this.settle('sit', step.posture === 'sitting' ? 1 : 0, 4.5, 3, dt)
    this.settle('seated', step.posture === 'seated' ? 1 : 0, 3, 5, dt)
    this.settle('rise', step.posture === 'rising' ? 1 : 0, 5, 3.4, dt)
    this.clock += dt

    if (step.point && this.pointing < 0.01) this.hand = step.point.x >= 0 ? 'left' : 'right'
    if (step.point) this.aim.copy(step.point)
    this.pointing = clamp(this.pointing + dt * (step.point ? 2.6 : -2.2), 0, 1)

    if (!this.active) return
    this.read()
    this.blend(step)
    this.trace()
    this.plant(step)
    if (this.pointing > 0) this.present(smooth(this.pointing))
    this.write()
  }

  private read() {
    const { pose, rig, saved } = this
    for (const [joint, node] of this.nodes) {
      saved.get(node)!.copy(node.quaternion)
      pose.turns[joint]!.copy(node.quaternion)
    }
    const hips = rig.nodes.hips!
    this.savedHips.copy(hips.position)
    pose.hips.copy(hips.position).applyMatrix4(rig.hipsParent)
    this.written = true
  }

  private write() {
    for (const [joint, node] of this.nodes) node.quaternion.copy(this.pose.turns[joint]!)
    this.rig.nodes.hips!.position.copy(this.pose.hips).applyMatrix4(this.toHips)
  }

  /** The target's pose for one channel, at this moment. */
  private channel(channel: Channel, step: BodyStep): BodyPose {
    const { clips, retarget, sampled } = this
    if (channel === 'walk') {
      const at = ({ take, length, drift, contact }: Stride, out: BodyPose) => {
        const share = wrap(this.stride + contact, 1)
        return retarget.sample(take, share * take.duration, out, {
          x: drift * share,
          z: length * share,
          yaw: 0
        })
      }
      at(clips.stroll, sampled)
      if (this.pace > 0.01) mix(sampled, at(clips.walk, this.other), this.pace)
      return sampled
    }
    if (channel === 'left' || channel === 'right') {
      const { take, heading, end } = clips[channel]
      const last = heading.length - 1
      const wanted = (this.turnedBy[channel] / (Math.PI / 2)) * heading[last]
      let i = 0
      while (i < last - 1 && heading[i + 1] < wanted) i++
      const share =
        (i + clamp((wanted - heading[i]) / Math.max(1e-6, heading[i + 1] - heading[i]), 0, 1)) / last
      const yaw = Math.sign(end.yaw) * wanted
      return retarget.sample(take, share * take.duration, sampled, {
        x: end.x * share,
        z: end.z * share,
        yaw
      })
    }
    if (channel === 'seated') {
      retarget.sample(clips.seated, this.clock % clips.seated.duration, sampled)
      sampled.hips.z -= depth * retarget.scale
      return sampled
    }
    const span = clips[channel]
    const share = step.posture === (channel === 'sit' ? 'sitting' : 'rising') ? step.progress : 1
    retarget.sample(span.take, span.from + (span.to - span.from) * share, sampled)
    // Standing up begins on the seat and must end over the feet, wherever the clip itself drifts to.
    if (channel === 'rise') sampled.hips.z -= (depth + (span.end - depth) * share) * retarget.scale
    return sampled
  }

  private blend(step: BodyStep) {
    const { pose, weight } = this
    const live = channels
      .map((channel) => ({ channel, part: smooth(weight[channel]) }))
      .filter(({ part }) => part > 0.0005)
    // Every channel eases in and out on its own, so together they may ask for more than the whole body.
    const sum = live.reduce((total, { part }) => total + part, 0)
    const share = Math.min(1, 1 / sum)
    const arms = 1 - 0.9 * clamp(step.gesture, 0, 1)
    const back = 1 - 0.55 * clamp(step.gesture, 0, 1)
    // Folding one channel in after another: each takes its part of what has been gathered so far.
    const gathered = { lower: 1 - sum * share, arms: 1 - sum * share * arms, back: 1 - sum * share * back }
    for (const { channel, part } of live) {
      const next = this.channel(channel, step)
      const of = (group: 'lower' | 'arms' | 'back', mask: number) => {
        const w = part * share * mask
        gathered[group] += w
        return gathered[group] > 0 ? clamp(w / gathered[group], 0, 1) : 0
      }
      const lower = of('lower', 1)
      const arm = of('arms', arms)
      const spine = of('back', back)
      for (const [joint] of this.nodes) {
        if (isFinger(joint)) continue
        const w = this.lower.has(joint) ? lower : isArm(joint) ? arm : spine
        pose.turns[joint]!.slerp(next.turns[joint]!, w)
      }
      pose.hips.lerp(next.hips, lower)
    }
  }

  /** Every joint's rotation in the avatar's frame. */
  private trace() {
    const { rig, world, pose } = this
    for (const joint of rig.order) {
      const { parent, between, world: rest } = rig.joints[joint]!
      const turn = world[joint]!
      if (parent) turn.copy(world[parent]!)
      else turn.identity()
      if (pose.turns[joint]) turn.multiply(between).multiply(pose.turns[joint])
      else if (parent) turn.multiply(rig.joints[parent]!.world.clone().invert()).multiply(rest)
      turn.normalize()
    }
  }

  private at(joint: Joint, out = new Vector3()) {
    return placeOf(this.rig, this.world, this.pose.hips, joint, out)
  }

  /** Give a joint a new rotation in the avatar's frame, and everything it carries. */
  private set(joint: Joint, turn: Quaternion) {
    const { parent, between } = this.rig.joints[joint]!
    this.world[joint]!.copy(turn).normalize()
    const outer = parent ? this.world[parent]!.clone().multiply(between) : between.clone()
    this.pose.turns[joint]?.copy(outer.invert().multiply(turn)).normalize()
  }

  /** Keep the soles on the floor, and the hips on a seat that is not the clip's own chair. */
  private plant(step: BodyStep) {
    const { rig, pose, weight, retarget } = this
    const own = Math.min(
      1,
      channels.reduce((total, channel) => total + weight[channel], 0)
    )
    let low = Infinity
    for (const side of sides)
      for (const joint of [`${side}Foot`, `${side}Toe`] as const)
        if (rig.joints[joint]) low = Math.min(low, this.at(joint).y - rig.joints[joint].at.y)
    const sunk = Number.isFinite(low) ? clamp(low, -0.12, 0.12) * own : 0

    const sat = Math.min(1, weight.sit + weight.seated + weight.rise)
    const tall = rig.joints.hips!.at.y
    const down = clamp((tall - pose.hips.y) / (tall * 0.33), 0, 1) * sat
    // Standing, the whole body moves to meet the floor. Seated, the seat holds the hips and the legs bend.
    pose.hips.y -= sunk * (1 - down)
    if (down < 0.001) return
    const feet = sides.map((side) => this.at(`${side}Foot`))
    for (const foot of feet) foot.y -= sunk * down
    pose.hips.y += clamp(step.seat / step.size - chair * retarget.scale, -0.3, 0.3) * down
    pose.hips.z -= clamp(0.45 / step.size - depth * retarget.scale, -0.2, 0.2) * down
    sides.forEach((side, i) => this.reach(side, feet[i]))
  }

  /** Bend one leg so its ankle comes to a point, without turning the foot or moving the knee aside. */
  private reach(side: Side, goal: Vector3) {
    const [thigh, calf, foot] = [`${side}UpLeg`, `${side}Leg`, `${side}Foot`] as const
    const [hip, knee, ankle] = [this.at(thigh), this.at(calf), this.at(foot)]
    const sole = this.world[foot]!.clone()
    const upper = knee.clone().sub(hip)
    const lower = ankle.clone().sub(knee)
    const [a, b] = [upper.length(), lower.length()]
    const span = clamp(goal.distanceTo(hip), Math.abs(a - b) + 0.01, a + b - 0.001)
    const hinge = upper.clone().cross(lower)
    if (hinge.lengthSq() < 1e-8) hinge.set(1, 0, 0)
    hinge.normalize()
    const now = Math.acos(clamp(upper.dot(lower) / (a * b), -1, 1))
    const wanted = Math.PI - Math.acos(clamp((a * a + b * b - span * span) / (2 * a * b), -1, 1))
    const bend = new Quaternion().setFromAxisAngle(hinge, wanted - now)
    ankle.copy(knee).add(lower.applyQuaternion(bend))
    const swing = new Quaternion().setFromUnitVectors(
      ankle.sub(hip).normalize(),
      goal.clone().sub(hip).normalize()
    )
    const shin = swing.clone().multiply(bend).multiply(this.world[calf]!)
    this.set(thigh, swing.multiply(this.world[thigh]!))
    this.set(calf, shin)
    this.set(foot, sole)
  }

  /** Hold an open hand out toward the thing being shown. */
  private present(weight: number) {
    const side = this.hand
    const out = side === 'left' ? 1 : -1
    const shoulder = this.at(`${side}Arm`)
    const toward = this.aim.clone().sub(shoulder).normalize()
    // Never behind the back, across the chest or up past the brow.
    toward
      .set(out * Math.max(out * toward.x, -0.15), clamp(toward.y, -0.75, 0.42), Math.max(toward.z, 0.05))
      .normalize()
    const upper = toward
      .clone()
      .add(new Vector3(out * 0.12, -0.62, -0.08))
      .normalize()
    const lower = toward
      .clone()
      .add(new Vector3(0, 0.12, 0.04))
      .normalize()
    // The palm turns up and to the room.
    const palm = new Vector3(0, 0.8, 0.6)
    this.arm(side, upper, lower, palm, weight)
  }

  /**
   * Pose an arm by where its two halves point and which way the palm faces, all in the avatar's frame.
   * The bend is kept in the elbow's own hinge, and half of the wrist's roll goes into the forearm.
   */
  private arm(side: Side, upper: Vector3, lower: Vector3, palm: Vector3, weight: number) {
    const { rig, world } = this
    const [arm, fore, hand] = [`${side}Arm`, `${side}ForeArm`, `${side}Hand`] as const
    const rest = (joint: Joint) => rig.joints[joint]!
    if (!rig.joints[fore] || !rig.joints[hand]) return
    const armRest = rest(fore).at.clone().sub(rest(arm).at).normalize()
    const foreRest = rest(hand).at.clone().sub(rest(fore).at).normalize()
    const hinge = armRest.clone().cross(foreRest)
    // A straight elbow does not say which way it bends, but every elbow bends forward.
    if (hinge.length() < 0.09) hinge.copy(armRest).cross(FRONT)
    hinge.normalize()
    const bend = upper.clone().cross(lower).normalize()
    const turnOf = (along: Vector3, axis: Vector3, joint: Joint, from: Vector3) =>
      basis(along, axis).multiply(basis(from, hinge).invert()).multiply(rest(joint).world)

    const armTurn = turnOf(upper, bend, arm, armRest)
    let foreTurn = turnOf(lower, bend, fore, foreRest)
    const flat = handOf(rig, side)
    let handTurn = foreTurn.clone().multiply(rest(fore).world.clone().invert()).multiply(rest(hand).world)
    if (flat) {
      const face = side === 'left' ? palm.clone().negate() : palm
      const wanted = basis(lower, face).multiply(flat.invert()).multiply(rest(hand).world)
      const roll = twist(wanted.clone().multiply(handTurn.clone().invert()), lower)
      foreTurn = new Quaternion().setFromAxisAngle(lower, roll / 2).multiply(foreTurn)
      handTurn = wanted
    }
    this.set(arm, world[arm]!.clone().slerp(armTurn, weight))
    this.set(fore, world[fore]!.clone().slerp(foreTurn, weight))
    this.set(hand, world[hand]!.clone().slerp(handTurn, weight))
  }
}

/** A frame with X along one direction and Y as near as it can be to another. */
function basis(along: Vector3, near: Vector3): Quaternion {
  const x = along.clone().normalize()
  const y = near.clone().addScaledVector(x, -near.dot(x)).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)))
}

/** How far a turn rolls about an axis, radians from -PI to PI. */
function twist(turn: Quaternion, axis: Vector3): number {
  const along = turn.x * axis.x + turn.y * axis.y + turn.z * axis.z
  const roll = 2 * Math.atan2(along, turn.w)
  return Math.atan2(Math.sin(roll), Math.cos(roll))
}

function mix(pose: BodyPose, other: BodyPose, weight: number): BodyPose {
  for (const joint of Object.keys(pose.turns) as Joint[])
    pose.turns[joint]!.slerp(other.turns[joint]!, weight)
  pose.hips.lerp(other.hips, weight)
  return pose
}
