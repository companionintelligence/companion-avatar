import {
  Euler,
  Matrix4,
  Quaternion,
  Vector3,
  type AnimationClip,
  type Interpolant,
  type Object3D
} from 'three'
import {
  Figure,
  armOf,
  clamp,
  emptyPose,
  legOf,
  lengthOf,
  placeOf,
  sides,
  smooth,
  thighOf,
  type BodyPose,
  type Side
} from './figure'
import { isArm, isFinger, isHead, readRig, type Joint, type MotionRig } from './joints'
import { Retarget, readTake, takeOf, type Root, type Take } from './retarget'
import { Stance, type Place } from './stance'
import { spotOf, type Shape, type Spot } from './shape'

/** Extra turns of the head, the back and the arms, radians: x tips a part forward, y turns it to the avatar's left. */
export type Turns = Partial<Record<Joint, { x: number; y: number; z: number }>>

/** What the body is doing this frame, as the director tells it. */
export interface BodyStep {
  /** Where it stands in the room, metres, and which way it faces. Its feet hold on to the floor there. */
  place: Place
  posture: 'stand' | 'sitting' | 'seated' | 'rising'
  /** How far through sitting down or standing up, 0 to 1. */
  progress: number
  /** Top of the seat in use above the floor, metres. */
  seat: number
  /** The avatar's size: 1 is life size. */
  size: number
  /** How much a clip that the mixer plays needs the arms, 0 to 1. */
  gesture: number
  /** Gestures laid over that clip, the latest last. */
  acts?: readonly Act[]
  /** What the open hand is held out to, in the avatar's own frame and at its own size. */
  point?: Vector3
  /** What a hand goes to and rests on, in the same frame. */
  touch?: Vector3
  /**
   * Hands held up, or held out to somebody. `beat` counts seconds since theirs met it, and `eyes` is how high their
   * eyes are in the same frame.
   */
  palm?: { way: keyof typeof HELD; hand: Side | 'both'; beat?: number; eyes?: number }
  /** Which foot has the weight, from -1 the right to 1 the left, and how far the body leans in, radians. */
  weight?: number
  lean?: number
  /** Arms that go with speech: a moment of the talking clip, and how much of it shows. */
  talk?: { time: number; share: number }
  turns?: Turns
}

/** A gesture on the avatar's own joints: the moment it is at, seconds, and how much of it shows, 0 to 1. */
export interface Act {
  take: Take
  time: number
  share: number
}

/** How much of the body gestures have in hand, 0 to 1. */
interface Hold {
  arms: number
  legs: number
  head: number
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

/** Somebody talking with their hands, who drops them now and then. */
interface Speech {
  take: Take
  /** How far each hand is from hanging, 0 to 1, at even steps through the clip. */
  lifted: Record<Side, Float32Array>
  /** The stretches in which a hand is up, from and to, seconds. */
  phrases: { from: number; to: number }[]
}

/** The walking, turning, chair and talking clips of one Rocketbox set, measured once. */
export interface BodyClips {
  rig: MotionRig
  stroll: Stride
  walk: Stride
  left: Turn
  right: Turn
  sit: Span
  seated: Take
  rise: Span
  talk: Speech
}

const wrap = (value: number, size: number) => ((value % size) + size) % size

/** How fast the slower walking clip goes, metres a second on the source's legs. */
const strolling = 0.93
/** Shares of a loop since a foot's heel was farthest ahead: when it stands, lifts off, and the other goes by it. */
const lands = 0.1
const leaves = 0.62
const passing = 0.36

/** The Rocketbox chair, and how far behind the feet its hips land, metres. */
const chair = 0.48
const depth = 0.454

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
    // Between two steps the body waits for its feet, and a turn that does not wait would leap over that part of the
    // clip. So the heading is evened out over this many moments either way.
    const near = Math.round((0.15 / take.duration) * steps)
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
      heading: heading.map((_, i) => {
        const reach = Math.min(near, i, steps - i)
        const around = heading.subarray(i - reach, i + reach + 1)
        return around.reduce((sum, angle) => sum + angle, 0) / around.length
      }),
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

  const speech = (take: Take): Speech => {
    const steps = Math.ceil(take.duration * 20)
    const heights = { left: new Float32Array(steps + 1), right: new Float32Array(steps + 1) }
    const wrist = new Vector3()
    for (let i = 0; i <= steps; i++) {
      readTake(take, (i / steps) * take.duration, pose)
      for (const side of sides) heights[side][i] = placeOf(rig, pose.turns, pose.hips, `${side}Hand`, wrist).y
    }
    const lift = (row: Float32Array) => {
      const hanging = row.reduce((low, y) => Math.min(low, y), Infinity)
      return row.map((y) => smooth(y - hanging, 0.05, 0.2))
    }
    const lifted = { left: lift(heights.left), right: lift(heights.right) }
    const phrases: Speech['phrases'] = []
    let from = -1
    for (let i = 0; i <= steps; i++) {
      const up = i < steps && Math.max(lifted.left[i], lifted.right[i]) > 0.02
      if (up && from < 0) from = i
      if (up || from < 0) continue
      if (i - from > 12)
        phrases.push({ from: (from / steps) * take.duration, to: (i / steps) * take.duration })
      from = -1
    }
    return { take, lifted, phrases }
  }

  const [stroll, walk, left, right] = [
    find('stroll'),
    find('walk'),
    find('turn_left_90'),
    find('turn_right_90')
  ]
  const [sit, seated, rise] = [find('sit_down_chair'), find('sit_chair_idle'), find('stand_up_chair')]
  const talk = find('talk')
  if (!stroll || !walk || !left || !right || !sit || !seated || !rise || !talk) return undefined
  return {
    rig,
    stroll: stride(stroll),
    walk: stride(walk),
    left: turn(left),
    right: turn(right),
    sit: span(sit),
    seated,
    rise: span(rise),
    talk: speech(talk)
  }
}

type Channel = 'walk' | 'left' | 'right' | 'sit' | 'seated' | 'rise'
const channels: readonly Channel[] = ['walk', 'left', 'right', 'sit', 'seated', 'rise']

/** An arm on its way to something, and how far it has got, 0 to 1. */
interface Arm {
  goal: Vector3
  side: Side
  share: number
}

/**
 * How a hand is held up or held out: the way from the shoulder to the wrist, how much of the arm that takes, and how
 * the hand lies. X runs out to the hand's own side, Y up and Z to the front.
 */
const HELD = {
  five: { to: [0.14, 0.42, 0.9], span: 0.76, fingers: [0, 1, 0.1], palm: [0, 0, 1], shrug: 0.1 },
  shake: { to: [-0.14, -0.5, 0.85], span: 0.88, fingers: [-0.05, 0, 1], palm: [-1, 0, 0], shrug: 0 },
  up: { to: [0.2, 1, 0.06], span: 0.97, fingers: [0.05, 1, 0], palm: [0, 0, 1], shrug: 0.32 }
} as const
/** The wrist of a high five is no higher than this over the other's eyes, metres, or they cannot reach the palm. */
const overEyes = 0.02
/** How the arm hangs, and the way it swings up from there: round the front, and a little out. */
const HANGING = [0.14, -1, 0.08] as const
const SWUNG = [0.45, 0, 1] as const

/** What can sink into the body, and how much flesh there is round it, metres. */
const HAND = [
  ['Hand', 0.03],
  ['Middle1', 0.02],
  ['Index3', 0.012],
  ['Middle3', 0.012],
  ['Pinky3', 0.012],
  ['Thumb3', 0.012]
] as const

/** How fast a hand is taken out of the body, metres a second. It can be all at once deep inside: a chin has an edge. */
const outSpeed = 1.2

const UP = new Vector3(0, 1, 0)
const FRONT = new Vector3(0, 0, 1)
const turning = new Quaternion()
const undone = new Quaternion()
const placed = new Vector3()
/** What a track says at a moment. Quantised keys come out a little short of unit length. */
const turnAt = (track: Interpolant, time: number) =>
  turning.fromArray(track.evaluate(time) as unknown as number[]).normalize()
const AXES = { x: new Vector3(1, 0, 0), y: UP, z: FRONT }
/** A turn about one of the avatar's own axes. */
const about = (axis: keyof typeof AXES, angle: number) => new Quaternion().setFromAxisAngle(AXES[axis], angle)
/** The turn that takes a hanging arm away from the body. */
const outward = (side: Side, angle: number) => about('z', side === 'left' ? angle : -angle)

/**
 * Everything a body does on top of the clip it is playing: walking, turning, sitting, shifting its weight,
 * pointing, taking hold of things. It has the last word on the skeleton, so it is also what keeps feet on the
 * floor, hands out of the body and the face to the front, whatever the clip was recorded on.
 *
 * It runs after the mixer has posed the skeleton. `restore` puts the mixer's own pose back before the
 * next frame, because a mixer only writes the values that changed and would otherwise blend with this.
 * A foot holds on to its spot in the room while the body passes over it, and the walk keeps time with it.
 */
export class BodyMotion {
  private readonly retarget: Retarget
  private readonly figure: Figure
  private readonly stance = new Stance()
  private readonly nodes: [Joint, Object3D][]
  /** What the mixer wrote, in each node's own space. */
  private readonly saved = new Map<Object3D, Quaternion>()
  private readonly savedHips = new Vector3()
  private written = false
  /** How each joint last had to turn to get from the mixer's pose to a gesture's. */
  private readonly ways = new WeakMap<Act, BodyPose['turns']>()
  /** How far beside its spot the clip in the mixer has the body standing. */
  private readonly beside = new Vector3()
  private placed = false
  private readonly sampled: BodyPose
  private readonly other: BodyPose
  private readonly weight: Record<Channel, number> = {
    walk: 0,
    left: 0,
    right: 0,
    sit: 0,
    seated: 0,
    rise: 0
  }
  private readonly toHips: Matrix4
  /** How far through a loop the walk is, 0 to 1. The left heel is farthest ahead at 0, and the right one at half. */
  private stride = 0
  /** How fast the body goes ahead, metres a second, without the jolts. */
  private going = 0
  /** Where it stood a frame ago. */
  private stood?: Place
  /** How high the pose of the walk has the lower sole, metres, evened out. */
  private level = 0
  /** The spot each foot stood on a frame ago. */
  private readonly on: Partial<Record<Side, Spot>> = {}
  private turnedBy = { left: 0, right: 0 }
  private clock = 0
  private pace = 1
  private readonly pointing: Arm = { goal: new Vector3(), side: 'right', share: 0 }
  private readonly touching: Arm = { goal: new Vector3(), side: 'right', share: 0 }
  private readonly raised: Record<
    Side,
    { way: keyof typeof HELD; beat?: number; eyes?: number; share: number }
  > = {
    left: { way: 'up', share: 0 },
    right: { way: 'up', share: 0 }
  }
  /** Where the chair clips have each hand on its thigh, and how much of the pose says so. */
  private readonly laps = {
    left: { at: new Vector3(), turn: new Quaternion(), share: 0 },
    right: { at: new Vector3(), turn: new Quaternion(), share: 0 }
  }
  /**
   * How far out the arms are held, radians, so that they swing past hips broader than the ones the clips were
   * recorded on, and how much of each arm is swinging.
   */
  private wide = 0
  private readonly swung = { left: 0, right: 0 }
  /** How far each hand is being kept from where the pose would put it. */
  private readonly kept = { left: new Vector3(), right: new Vector3() }

  readonly rig: MotionRig
  readonly clips: BodyClips
  readonly shape: Shape

  constructor(rig: MotionRig, clips: BodyClips, shape: Shape) {
    this.rig = rig
    this.clips = clips
    this.shape = shape
    this.retarget = new Retarget(clips.rig, rig)
    this.figure = new Figure(rig)
    this.nodes = rig.order.map((joint) => [joint, rig.nodes[joint]!])
    for (const [, node] of this.nodes) this.saved.set(node, new Quaternion())
    this.sampled = emptyPose(this.retarget.joints)
    this.other = emptyPose(this.retarget.joints)
    this.toHips = rig.hipsParent.clone().invert()
    this.swung.left = this.swung.right = 1
    while (this.wide < 0.4 && this.overlap() > 0.002) this.wide += 0.05
  }

  /** How far the hands of this body are inside it while it walks and turns, on average, metres. */
  private overlap(): number {
    const { clips, figure, shape, retarget } = this
    const takes = [clips.stroll, clips.walk, clips.left, clips.right].map(({ take }) => take)
    const moments = 12
    const parts = sides.flatMap((side) => this.hand(side)).length
    let sum = 0
    for (const take of takes)
      for (let i = 0; i < moments; i++) {
        retarget.sample(take, (take.duration * i) / moments, figure.pose)
        figure.trace()
        this.spread()
        shape.follow(figure)
        for (const side of sides)
          for (const { point, thick } of this.hand(side)) {
            const from = point.clone()
            if (shape.push(figure, point, thick, side)) sum += from.distanceTo(point)
          }
      }
    return sum / (takes.length * moments * parts)
  }

  /** The spots of a hand that can sink into the body, and how much flesh there is round each. */
  private hand(side: Side) {
    return HAND.filter(([part]) => this.rig.joints[`${side}${part}`]).map(([part, thick]) => ({
      point: this.figure.at(`${side}${part}`),
      thick
    }))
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
    const went = this.move(step)
    this.follow(dt, step, went)

    const { figure } = this
    this.read()
    this.centre(dt)
    const hold = this.perform(step)
    this.blend(step, hold)
    if (step.talk) this.speak(step.talk, hold)
    figure.trace()
    this.spread()
    const gaze = 1 - hold.head
    const chest = figure.chest()
    if (step.turns) this.add(step.turns, gaze)
    const turned = figure.chest()
    this.stand(dt, step, went, 1 - hold.legs)
    this.rest()
    if (this.pointing.share > 0) this.present(this.pointing)
    if (this.touching.share > 0) this.take(this.touching)
    for (const side of sides) if (this.raised[side].share > 0) this.raise(side)
    // The gaze's own share of the chest is left in. Only what the clip did to it is not the head's business.
    figure.face(figure.chest().multiply(turned.invert()).multiply(chest), 0.7 * gaze)
    this.clear(dt)
    this.write()
  }

  /** How far the body has gone over the floor since the last frame, as it sees it: z is ahead, and x its left. */
  private move({ place, size }: BodyStep): Place {
    const last = this.stood ?? place
    this.stood = { ...place }
    const [x, z] = [(place.x - last.x) / size, (place.z - last.z) / size]
    const yaw = wrap(place.yaw - last.yaw + Math.PI, 2 * Math.PI) - Math.PI
    // A jump is a new place, and the feet come along.
    if (Math.hypot(x, z) > 0.2 || Math.abs(yaw) > 0.4) return { x: 0, z: 0, yaw: 0 }
    const [sin, cos] = [Math.sin(place.yaw), Math.cos(place.yaw)]
    return { x: x * cos - z * sin, z: x * sin + z * cos, yaw }
  }

  /** Work out what the body is doing now, and ease each part of it in or out. */
  private follow(dt: number, step: BodyStep, went: Place) {
    const { clips, weight, stance } = this
    const legs = this.retarget.scale
    const standing = step.posture === 'stand'
    // Only the way ahead or back is walked. Steps to the side are the feet's own.
    if (dt > 0) this.going += (went.z / dt - this.going) * (1 - Math.exp(-dt * 12))
    const { going } = this
    const speed = Math.abs(going) / legs
    // It sets off as the one foot goes by the other.
    if (weight.walk === 0) this.stride = passing + (stance.first(going) === 'right' ? 0 : 0.5)
    const fast = clamp((speed - strolling) / 0.28, 0, 1)
    this.pace += (fast - this.pace) * Math.min(1, dt * 6)
    // Slow steps are short ones.
    this.settle('walk', speed < 0.02 ? 0 : Math.min(1, speed / strolling), 5, 4, dt)
    const reach = Math.max(0.3, smooth(weight.walk)) * legs
    const length = reach * (clips.stroll.length + (clips.walk.length - clips.stroll.length) * this.pace)
    // The clip keeps time with the feet on the floor, whatever else moves the pose.
    const late = clamp(stance.ahead * 8, -0.3 * Math.abs(going), 0.3 * Math.abs(going))
    this.stride = wrap(this.stride + ((going - late) * dt) / length, 1)

    const turning = standing && Math.hypot(went.x, went.z) < dt * 0.08 && Math.abs(went.yaw) > dt * 0.35
    for (const side of sides) {
      const mine = side === 'left' ? went.yaw : -went.yaw
      if (turning && mine > 0) this.turnedBy[side] = wrap(this.turnedBy[side] + mine, Math.PI / 2)
      // Nobody shifts their weight as fast as a stick can turn them.
      this.settle(side, turning && mine > 0 ? smooth(mine / dt, 6, 3) : 0, 7, 3.6, dt)
      if (this.weight[side] === 0) this.turnedBy[side] = 0
    }

    this.settle('sit', step.posture === 'sitting' ? 1 : 0, 4.5, 3, dt)
    this.settle('seated', step.posture === 'seated' ? 1 : 0, 3, 5, dt)
    this.settle('rise', step.posture === 'rising' ? 1 : 0, 5, 3.4, dt)
    this.clock += dt

    const hold = (arm: Arm, goal: Vector3 | undefined, rise: number, fall: number) => {
      // The nearer hand, and the right one for something straight ahead.
      if (goal && arm.share < 0.01) arm.side = goal.x > 0.06 ? 'left' : 'right'
      if (goal) arm.goal.copy(goal)
      arm.share = clamp(arm.share + dt * (goal ? rise : -fall), 0, 1)
    }
    hold(this.pointing, step.point, 2.6, 2.2)
    hold(this.touching, step.touch, 1.35, 1.2)
    for (const side of sides) {
      const { palm } = step
      const up = palm?.hand === side || palm?.hand === 'both'
      const arm = this.raised[side]
      if (up) Object.assign(arm, { way: palm.way, beat: palm.beat })
      // A palm that is up stays where it is while the other leans toward it.
      if (up && arm.share === 0) arm.eyes = palm.eyes
      arm.share = clamp(arm.share + dt * (up ? 2 : -1.7), 0, 1)
    }
  }

  private read() {
    const { rig, saved } = this
    const { pose } = this.figure
    for (const [joint, node] of this.nodes) {
      saved.get(node)!.copy(node.quaternion)
      pose.turns[joint]!.copy(node.quaternion)
    }
    const hips = rig.nodes.hips!
    this.savedHips.copy(hips.position)
    pose.hips.copy(hips.position).applyMatrix4(rig.hipsParent)
    this.written = true
  }

  /**
   * Bring a body whose clip stands beside its spot back over it. The hips count, not the feet: somebody who rests on one
   * leg has the head over that one, and the head is what a narrow screen shows. Slowly, or it would take the sway out.
   */
  private centre(dt: number) {
    const { hips } = this.figure.pose
    const off = placed.copy(hips).sub(this.rig.joints.hips!.at).setY(0)
    this.beside.lerp(off, this.placed ? 1 - Math.exp(-dt * 0.4) : 1)
    this.placed = true
    hips.sub(this.beside)
  }

  private write() {
    const { pose } = this.figure
    for (const [joint, node] of this.nodes) node.quaternion.copy(pose.turns[joint]!)
    this.rig.nodes.hips!.position.copy(pose.hips).applyMatrix4(this.toHips)
  }

  /** Lay the gestures over the mixer's pose. A clip brings the legs or the head only when it has tracks for them. */
  private perform({ gesture, acts = [] }: BodyStep): Hold {
    const { rig, figure } = this
    const hold = { arms: clamp(gesture, 0, 1), legs: 0, head: 0 }
    for (const act of acts) {
      const { take, time, share } = act
      const ways = this.ways.get(act) ?? {}
      this.ways.set(act, ways)
      for (const joint of rig.order) {
        const track = take.turns[joint]
        if (!track) continue
        const turn = figure.pose.turns[joint]!
        const way = turnAt(track, time).premultiply(undone.copy(turn).invert())
        const last = (ways[joint] ??= new Quaternion())
        // Coming or going, an arm keeps to the way round it set out on, even once the other has become shorter.
        if (share < 1 ? way.dot(last) < 0 : way.w < 0) way.set(-way.x, -way.y, -way.z, -way.w)
        last.copy(way)
        turn.multiply(partOf(way, share))
      }
      if (take.hips)
        figure.pose.hips.lerp(
          placed.fromArray(take.hips.evaluate(time) as unknown as number[]).applyMatrix4(rig.hipsParent),
          share
        )
      hold.arms = Math.max(hold.arms, share)
      if (take.hips) hold.legs = Math.max(hold.legs, share)
      if (take.turns.head) hold.head = Math.max(hold.head, share)
    }
    return hold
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
      const at = (quarter: number, out: BodyPose) => {
        const wanted = quarter * heading[last]
        let i = 0
        while (i < last - 1 && heading[i + 1] < wanted) i++
        const share =
          (i + clamp((wanted - heading[i]) / Math.max(1e-6, heading[i + 1] - heading[i]), 0, 1)) / last
        const yaw = Math.sign(end.yaw) * wanted
        return retarget.sample(take, share * take.duration, out, { x: end.x * share, z: end.z * share, yaw })
      }
      // The clip gets going before it turns, and it ends in another pose. Leave the one out and go over to the
      // next quarter turn in time.
      const going = 0.05
      const quarter = this.turnedBy[channel] / (Math.PI / 2)
      at(Math.max(going, quarter), sampled)
      const over = smooth(quarter, 0.7, 1)
      return over > 0 ? mix(sampled, at(going, this.other), over) : sampled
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

  private blend(step: BodyStep, hold: Hold) {
    const { weight, laps, swung } = this
    const { pose } = this.figure
    const live = channels
      .map((channel) => ({ channel, part: smooth(weight[channel]) }))
      .filter(({ part }) => part > 0.0005)
    // Every channel eases in and out on its own, so together they may ask for more than the whole body.
    const sum = live.reduce((total, { part }) => total + part, 0)
    const share = Math.min(1, 1 / sum)
    const arms = 1 - 0.9 * hold.arms
    const back = 1 - 0.55 * hold.arms
    // Folding one channel in after another: each takes its part of what has been gathered so far.
    const gathered = { lower: 1 - sum * share, arms: 1 - sum * share * arms, back: 1 - sum * share * back }
    for (const side of sides) laps[side].share = swung[side] = 0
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
      for (const joint of this.retarget.joints) {
        if (isFinger(joint)) continue
        const w = this.figure.lower.has(joint) ? lower : isArm(joint) ? arm : spine
        pose.turns[joint]!.slerp(next.turns[joint]!, w)
      }
      pose.hips.lerp(next.hips, lower)
      if (channel === 'sit' || channel === 'seated' || channel === 'rise') this.lay(part * share * arms)
      else for (const side of sides) swung[side] += part * share * arms
    }
  }

  /** Hold the arms out while they swing. */
  private spread() {
    const { figure, wide, swung } = this
    if (wide * Math.max(swung.left, swung.right) < 0.001) return
    for (const side of sides) {
      const arm = `${side}Arm` as const
      figure.set(arm, outward(side, wide * swung[side]).multiply(figure.world[arm]!))
    }
    figure.trace()
  }

  /** Take from the chair clip just sampled how each hand lies in the lap. */
  private lay(weight: number) {
    for (const side of sides) {
      const { at, turn, near } = this.retarget.lap(side)
      const lap = this.laps[side]
      const w = weight * near
      lap.share += w
      if (w > 0) {
        lap.at.lerp(at, w / lap.share)
        lap.turn.slerp(turn, w / lap.share)
      }
    }
  }

  /** Put the hands back in the lap, where longer arms or a shorter back would have them inside it or over it. */
  private rest() {
    const { figure, laps } = this
    const { part } = this.retarget
    for (const side of sides) {
      const { at, turn, share } = laps[side]
      if (share < 0.001) continue
      const [hip, knee] = legOf(side).map((joint) => figure.at(joint))
      const thigh = thighOf(figure.rig, figure.world, figure.pose.hips, side)
      const goal = new Vector3(at.x * hip.distanceTo(knee), at.y, at.z).applyQuaternion(thigh).add(hip)
      const place = figure.at(`${side}${part}`).lerp(goal, share)
      const laid = figure.world[`${side}Hand`]!.clone().slerp(thigh.multiply(turn), share)
      figure.hold(side, part, place, laid)
    }
    figure.trace()
  }

  /** Arms that go with speech. Between two phrases they hang in the clip, and there the pose underneath shows. */
  private speak({ time, share }: { time: number; share: number }, hold: Hold) {
    const { take, lifted } = this.clips.talk
    const { pose } = this.figure
    share *= 1 - hold.arms
    if (share < 0.001) return
    this.retarget.sample(take, time, this.sampled)
    const at = clamp(time / take.duration, 0, 1) * (lifted.left.length - 1)
    const up = (side: Side) => {
      const i = Math.floor(at)
      return lifted[side][i] + ((lifted[side][i + 1] ?? 0) - lifted[side][i]) * (at - i)
    }
    const arms = { left: share * up('left'), right: share * up('right') }
    for (const side of sides) {
      this.laps[side].share *= 1 - arms[side]
      this.swung[side] *= 1 - arms[side]
    }
    const sat = Math.min(1, this.weight.sit + this.weight.seated + this.weight.rise)
    for (const joint of this.retarget.joints) {
      const w = isArm(joint)
        ? arms[joint.startsWith('left') ? 'left' : 'right']
        : this.figure.back.includes(joint)
          ? 0.4 * share * (1 - sat)
          : 0
      if (w > 0) pose.turns[joint]!.slerp(this.sampled.turns[joint]!, w)
    }
  }

  /** Turn the head, the chest and the shoulders a little more. `gaze` is how much of the head is free for it. */
  private add(turns: Turns, gaze: number) {
    const { rig, figure } = this
    for (const [name, { x, y, z }] of Object.entries(turns) as [Joint, Euler][]) {
      const share = isHead(name) ? gaze : 1
      // Where the shoulders hang from the neck, turning it would swing the arms about.
      const joint = name === 'neck' && rig.joints.leftShoulder?.parent === 'neck' ? 'head' : name
      const rest = rig.joints[joint]?.world
      if (!rest) continue
      const turn = new Quaternion().setFromEuler(new Euler(x * share, y * share, z * share)).multiply(rest)
      figure.pose.turns[joint]!.multiply(turn.premultiply(rest.clone().invert()))
    }
    figure.trace()
  }

  /**
   * Put the body on its feet or its seat, with the soles on the floor and the weight where it should be. `ours` is
   * how much of the legs no gesture has.
   */
  private stand(dt: number, step: BodyStep, went: Place, ours: number) {
    const { rig, figure, weight, retarget, shape, touching } = this
    const { pose } = figure
    this.flatten()
    const own = Math.min(
      1,
      channels.reduce((total, channel) => total + weight[channel], 0)
    )
    const [lower, high] = sides.map((side) => shape.sole(figure, side)).sort((a, b) => a - b)
    // A walk keeps the body level: the heel that lands and the toes that push off both leave the floor a little, and
    // following them would shake it.
    this.level += (lower - this.level) * (1 - Math.exp(-dt * 4))
    const low = lower + (this.level - lower) * smooth(weight.walk)
    // Steps and seats keep to the floor. Feet that hang a little above it in the avatar's own clip were only
    // recorded on other legs. A gesture was made over for these legs, and may jump.
    const meet = low > 0 ? smooth(low, 0.06, 0.025) * low : Math.min(0, high)
    const lift = clamp(-(low * own + (meet * ours + shape.stands * (1 - ours)) * (1 - own)), -0.12, 0.12)

    const sat = Math.min(1, weight.sit + weight.seated + weight.rise)
    const tall = rig.joints.hips!.at.y
    const down = clamp((tall - pose.hips.y) / (tall * 0.33), 0, 1) * sat
    const walks = weight.walk > 0 && Math.abs(this.going) > 0.05
    const [left, right] = sides.map((side) => this.foot(side, lift, walks ? this.swing(side) : undefined))
    // Standing, the whole body moves to meet the floor. Seated, the seat holds the hips and the legs bend.
    pose.hips.y += lift * (1 - down) + clamp(step.seat / step.size - chair * retarget.scale, -0.3, 0.3) * down
    pose.hips.z -= clamp(0.45 / step.size - depth * retarget.scale, -0.2, 0.2) * down

    const free = ours * (1 - own)
    this.lean((step.weight ?? 0) * free, (step.lean ?? 0) * ours)
    if (touching.share > 0) this.bow(touching, free)

    this.stance.settle(dt, { left, right }, went, ours)
    figure.plant({ left: left.ankle, right: right.ankle })
    for (const { side, turn, heading, pointed } of [left, right]) {
      // A foot that points another way than in the pose is turned from the hip, and only the rest of it in the ankle.
      figure.roll(legOf(side), 0.7 * (heading - pointed))
      figure.set(`${side}Foot`, turn.premultiply(about('y', heading - pointed)))
    }
    figure.trace()
  }

  /** How much of its step a foot of the walk has left to do, from 1 to 0. It has none left while it stands. */
  private swing(side: Side): number {
    const since = this.stride - (side === 'left' ? 0 : 0.5)
    const done = wrap(since - leaves, 1) / wrap(lands - leaves, 1)
    if (done >= 1) return 0
    return this.going < 0 ? done : 1 - done
  }

  /** Keep the toes flat while the heel comes up. Many a recording leaves them stiff, and they go through the floor. */
  private flatten() {
    const { figure, rig } = this
    const feet = sides.flatMap((side) => {
      const toe = `${side}Toe` as const
      const rest = rig.joints[toe]
      return rest ? [{ toe, high: figure.at(toe).y - rest.at.y }] : []
    })
    const floor = Math.min(...feet.map(({ high }) => high))
    for (const { toe, high } of feet) {
      const ahead = FRONT.clone().applyQuaternion(figure.turned(toe))
      const dip = Math.asin(clamp(-ahead.y, 0, 1)) * smooth(high - floor, 0.15, 0.02)
      if (dip < 0.001) continue
      const across = ahead.cross(UP).normalize()
      figure.set(toe, new Quaternion().setFromAxisAngle(across, dip).multiply(figure.world[toe]!))
    }
  }

  /** Where the pose has one foot, moved up or down with the floor. `swing` is how much of a step it has left. */
  private foot(side: Side, lift: number, swing?: number) {
    const { figure, rig, shape, on } = this
    const joint = `${side}Foot` as const
    const turn = figure.world[joint]!.clone()
    const front = FRONT.clone()
      .applyQuaternion(rig.joints[joint]!.world.clone().invert())
      .applyQuaternion(turn)
    const heading = Math.atan2(front.x, front.z)
    const lowest = shape.lowest(figure, side)
    const at = spotOf(figure, lowest)
    const rolled = at.clone().sub(spotOf(figure, on[side] ?? lowest))
    on[side] = lowest
    const ankle = figure.at(joint)
    const low = lowest.high + lift
    // When the other foot has met the floor and this one is still under it, its own knee makes room. On a chair
    // both of them rest, and one that hangs just over the floor comes down.
    const hangs = Math.max(0, low) * (1 - smooth(low, 0.06, 0.025) * this.weight.seated)
    // The foot of a walk is down when its step ends, also on legs of another build than the recorded ones.
    const up = swing === undefined ? hangs : Math.min(hangs, 0.25 * swing)
    ankle.y += lift + up - low
    return { side, at, rolled, heading, low: up, swing, ankle, turn, pointed: heading }
  }

  /** Stand on one leg more than the other, and lean in. The shoulders level out what the hips do. */
  private lean(weight: number, forward: number) {
    const { figure } = this
    const { pose, world, back } = figure
    const [waist] = back
    pose.hips.x += weight * 0.048
    pose.hips.y -= Math.abs(weight) * 0.007
    pose.hips.z -= forward * 0.12
    const roll = weight * 0.07
    figure.set(
      'hips',
      about('z', roll)
        .multiply(about('x', forward * 0.3))
        .multiply(world.hips!)
    )
    figure.trace()
    if (!waist) return
    figure.set(
      waist,
      about('z', roll * -1.3)
        .multiply(about('x', forward * 0.7))
        .multiply(world[waist]!)
    )
    figure.trace()
  }

  /** Hold an open hand out toward the thing being shown. */
  private present({ goal, side, share }: Arm) {
    const { figure } = this
    const out = side === 'left' ? 1 : -1
    const toward = goal
      .clone()
      .sub(figure.at(`${side}Arm`))
      .normalize()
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
    figure.arm(side, upper, lower, lower, new Vector3(0, 0.8, 0.6), smooth(share))
    figure.trace()
  }

  /** Hold a hand up, or out to somebody. When theirs has met it, clap it or shake it. */
  private raise(side: Side) {
    const { figure, rig } = this
    const { way, beat = -1, eyes = Infinity, share } = this.raised[side]
    const { to, span, fingers, palm, shrug } = HELD[way]
    const own = ([x, y, z]: readonly number[]) => new Vector3(side === 'left' ? x : -x, y, z)
    const t = smooth(share)
    const shoulder = `${side}Shoulder` as const
    if (rig.joints[shoulder]) {
      figure.set(shoulder, outward(side, shrug * t).multiply(figure.world[shoulder]!))
      figure.trace()
    }
    const length = lengthOf(rig, armOf(side))
    const end = own(to).normalize()
    if (way === 'five') {
      const high = Math.max(-0.7, (eyes + overEyes - figure.at(`${side}Arm`).y) / (length * span))
      if (high < end.y) {
        end.setY(0).setLength(Math.sqrt(1 - high * high))
        end.y = high
      }
    }
    // Straight up is as far from hanging as an arm can turn, so it has to be told which way round to go.
    const along = own(HANGING)
      .multiplyScalar((1 - t) ** 2)
      .addScaledVector(own(SWUNG), 2 * t * (1 - t))
      .addScaledVector(end, t * t)
      .normalize()
    const wrist = figure.at(`${side}Arm`).addScaledVector(along, length * (0.97 + (span - 0.97) * t))
    if (beat >= 0 && way === 'five') wrist.z += 0.14 * length * Math.sin(Math.PI * smooth(beat, 0, 0.4))
    if (beat >= 0 && way === 'shake')
      wrist.y += 0.07 * length * Math.sin(beat * 13) * smooth(beat, 0, 0.15) * smooth(beat, 1.6, 1.2)
    const turned = smooth(share, 0.2, 0.9)
    figure.reach(
      side,
      wrist,
      along.clone().lerp(own(fingers), turned).normalize(),
      own([-1, 0, 0]).lerp(own(palm), turned).normalize(),
      smooth(share, 0, 0.4)
    )
    figure.trace()
  }

  /** The nearer hand selected at the start of this reach. */
  get graspingHand() {
    return this.touching.side
  }

  /** The middle of a palm in the avatar's own frame, as of the last frame. */
  palm(side: Side, out = new Vector3()): Vector3 {
    const { figure, rig } = this
    figure.at(`${side}Hand`, out)
    return rig.joints[`${side}Middle1`] ? out.lerp(figure.at(`${side}Middle1`), 0.7) : out
  }

  /** Where the wrist goes, and how the hand lies, for a hand to be on something. */
  private grasp({ goal, side }: Arm) {
    const { figure, rig } = this
    const shoulder = figure.at(`${side}Arm`)
    const ahead = new Vector3(goal.x - shoulder.x, 0, goal.z - shoulder.z)
    if (ahead.length() < 0.05) ahead.copy(FRONT)
    ahead.normalize()
    // A hand lies flat on a table and stands up against a wall.
    const wall = smooth(goal.y - shoulder.y, -0.15, 0.2)
    const fingers = ahead
      .clone()
      .multiplyScalar(1 - 0.6 * wall)
      .addScaledVector(UP, 0.8 * wall - 0.25 * (1 - wall))
      .normalize()
    const palm = ahead
      .clone()
      .multiplyScalar(0.3 + 0.7 * wall)
      .addScaledVector(UP, wall - 1)
      .normalize()
    const knuckle = rig.joints[`${side}Middle1`]
    const length = knuckle ? knuckle.at.distanceTo(rig.joints[`${side}Hand`]!.at) : 0.09
    const wrist = goal.clone().addScaledVector(fingers, -length).addScaledVector(palm, -0.015)
    return { wrist, fingers, palm, ahead }
  }

  /**
   * Put a hand on something. It comes up and over the edge of it, not through, and when the thing is still out
   * of reach the arm is stretched out toward it.
   */
  private take(arm: Arm) {
    const { figure, rig } = this
    const { side, share } = arm
    const { wrist, fingers, palm } = this.grasp(arm)
    const along = wrist.clone().sub(figure.at(`${side}Arm`))
    const beyond = along.length() - lengthOf(rig, armOf(side))
    fingers.lerp(along.normalize(), smooth(beyond, 0, 0.15)).normalize()
    const way = smooth(share)
    const at = figure.at(`${side}Hand`).lerp(wrist, way)
    at.y += 0.08 * Math.sin(Math.PI * way)
    figure.reach(side, at, fingers, palm, smooth(share, 0, 0.5))
    figure.trace()
  }

  /** Bend at the hips and the waist, one shoulder first and the knees too for something low, to reach it. */
  private bow(arm: Arm, free: number) {
    const { figure, rig } = this
    const { side, share, goal } = arm
    const { wrist, ahead } = this.grasp(arm)
    const shoulder = figure.at(`${side}Arm`)
    const length = lengthOf(rig, armOf(side))
    const other: Joint = side === 'left' ? 'rightArm' : 'leftArm'
    const hanging = figure.world[other]!.clone()
    const joints: Joint[] = ['hips', ...figure.back]
    const from = joints.map((joint) => figure.world[joint]!.clone())
    const hips = figure.pose.hips.clone()
    const across = UP.clone().cross(ahead)
    const tall = rig.joints.hips!.at.y
    const low = smooth(goal.y / tall, 0.9, 0.48)
    const tip = (angle: number) => {
      figure.pose.hips
        .copy(hips)
        .addScaledVector(ahead, -0.23 * tall * angle * free)
        .addScaledVector(UP, -0.44 * tall * angle * low * free)
      joints.forEach((joint, i) => {
        // Half of it is in the hips, and the rest goes up the back.
        const part = angle * (0.5 * free + ((1 - 0.5 * free) * i) / figure.back.length)
        const swing = about('y', ((side === 'left' ? -0.5 : 0.5) * angle * i) / figure.back.length)
        figure.set(joint, swing.multiply(new Quaternion().setFromAxisAngle(across, part)).multiply(from[i]))
      })
      figure.trace()
    }
    const short = () => figure.at(`${side}Arm`).distanceTo(wrist) - length * 0.94
    if (short() < 0) return
    // Bending down brings nothing high any nearer, and nobody folds in half for what they cannot reach anyway.
    let [least, most] = [0, 0.95 - 0.7 * smooth(goal.y - shoulder.y, 0, 0.3)]
    tip(most)
    const beyond = short()
    if (beyond > 0) most *= 1 - 0.45 * smooth(beyond, 0.08, 0.35)
    else
      for (let i = 0; i < 6; i++) {
        const angle = (least + most) / 2
        tip(angle)
        if (short() > 0) least = angle
        else most = angle
      }
    tip(most * smooth(share))
    // The other arm goes on hanging down.
    figure.set(other, figure.world[other]!.clone().slerp(hanging, 0.75))
    figure.trace()
  }

  /** Keep the hands out of the body, however wide it is. */
  private clear(dt: number) {
    const { figure, rig, shape, kept } = this
    shape.follow(figure)
    for (const side of sides) {
      const arm = armOf(side)
      const shoulder = figure.at(arm[0])
      const points = this.hand(side)
      const [{ point: hand }] = points
      const off = new Vector3()
      // Out of one part can be into the next, so it takes a few goes.
      for (let i = 0; i < 6; i++) {
        let moved = false
        for (const { point, thick } of points) {
          const from = point.clone()
          if (!shape.push(figure, point, thick, side)) continue
          moved = true
          const by = from.sub(point).negate()
          off.add(by)
          for (const other of points) if (other.point !== point) other.point.add(by)
        }
        if (!moved) break
        // An arm that hangs straight swings out, and its hand comes up with it.
        const aside = Math.hypot(hand.x - shoulder.x, hand.z - shoulder.z)
        const down = Math.sqrt(Math.max(0, lengthOf(rig, arm) ** 2 - aside ** 2))
        const rise = Math.max(0, shoulder.y - down - hand.y)
        off.y += rise
        for (const { point } of points) point.y += rise
      }
      // Out quickly, and back without a snap. The way out can turn as the hand passes a thigh.
      const far = off.length()
      const to = kept[side].clone()
      if (far > 1e-4) {
        const way = off.clone().divideScalar(far)
        to.addScaledVector(way, Math.max(0, far - to.dot(way)) * (1 - Math.exp(-dt * 35)))
      }
      to.lerp(off, 1 - Math.exp(-dt * 12)).sub(kept[side])
      kept[side].add(to.clampLength(0, dt * outSpeed))
      // Also with nothing in the way: this turns the elbow into its own hinge, which must not come and go.
      figure.bend(arm, figure.at(arm[2]).add(kept[side]))
      figure.ease(side)
    }
  }
}

/** A share of a turn, the way round it is written. A slerp would take whichever way is shorter. */
function partOf(turn: Quaternion, share: number): Quaternion {
  const half = Math.acos(clamp(turn.w, -1, 1))
  const size = Math.sin(half)
  if (size < 1e-5) return turn.identity()
  const part = Math.sin(half * share) / size
  return turn.set(turn.x * part, turn.y * part, turn.z * part, Math.cos(half * share))
}

function mix(pose: BodyPose, other: BodyPose, weight: number): BodyPose {
  for (const joint of Object.keys(pose.turns) as Joint[])
    pose.turns[joint]!.slerp(other.turns[joint]!, weight)
  pose.hips.lerp(other.hips, weight)
  return pose
}
