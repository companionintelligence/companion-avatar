import { Matrix4, Quaternion, Vector3 } from 'three'
import { isLeg, type Joint, type MotionRig } from './joints'

/** A pose: each joint's rotation in its own parent's space, and the hips' place in the avatar's frame. */
export interface BodyPose {
  turns: Partial<Record<Joint, Quaternion>>
  hips: Vector3
}

export const emptyPose = (joints: readonly Joint[]): BodyPose => ({
  turns: Object.fromEntries(joints.map((joint) => [joint, new Quaternion()])),
  hips: new Vector3()
})

export const sides = ['left', 'right'] as const
export type Side = (typeof sides)[number]
/** A limb's three joints, from the body outward. */
export type Limb = readonly [Joint, Joint, Joint]

export const legOf = (side: Side): Limb => [`${side}UpLeg`, `${side}Leg`, `${side}Foot`]
export const armOf = (side: Side): Limb => [`${side}Arm`, `${side}ForeArm`, `${side}Hand`]

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
/** 0 at one value and 1 at the other, without a corner at either. The values can be in any order. */
export const smooth = (value: number, none = 0, all = 1) => {
  const t = clamp((value - none) / (all - none), 0, 1)
  return t * t * (3 - 2 * t)
}

const FRONT = new Vector3(0, 0, 1)
/** How far an elbow and a knee close, as the angle left between the two bones, radians. */
const closed = { elbow: 0.5, knee: 0.35 }
/** How far a wrist bends, radians, and how much of a bend it takes to say which way a limb folds. */
const wristBend = 1.45
const clearly = 0.17
/** A leg gives a little over the last of its reach, as a share of its length, and is never quite straight. */
const give = 0.02
/** How near a limb's end can come to where it starts, given its two bones and the angle between them. */
const spanAt = (a: number, b: number, angle: number) => Math.sqrt(a * a + b * b - 2 * a * b * Math.cos(angle))
const v = new Vector3()
const q = new Quaternion()

/** Where a joint is in the avatar's frame, given every rotation above it. */
export function placeOf(
  rig: MotionRig,
  world: BodyPose['turns'],
  hips: Vector3,
  joint: Joint,
  out = new Vector3()
): Vector3 {
  out.copy(hips)
  for (let link = rig.joints[joint]!; link.parent; link = rig.joints[link.parent]!)
    out.add(v.copy(link.from).applyQuaternion(world[link.parent]!))
  return out
}

/** The legs, and everything between them and the hips: the Biped hangs its thighs from the spine. */
export function lowerBody({ order, joints }: MotionRig): ReadonlySet<Joint> {
  const lower = new Set<Joint>(['hips', ...order.filter(isLeg)])
  for (const side of sides)
    for (let joint = joints[`${side}UpLeg`]?.parent; joint; joint = joints[joint]?.parent) lower.add(joint)
  return lower
}

/**
 * What a knee or an elbow turns about, in the axes of the bone above it. A shin folds to the back, a forearm to
 * the front.
 */
export function hingeOf({ joints }: MotionRig, [top, middle]: Limb): Vector3 {
  const { at, world } = joints[top]!
  const along = joints[middle]!.at.clone().sub(at)
  const axis = isLeg(top) ? FRONT.clone().cross(along) : along.cross(FRONT)
  return axis.normalize().applyQuaternion(world.clone().invert())
}

/** How long a limb is, stretched out. */
export const lengthOf = ({ joints }: MotionRig, [top, middle, end]: Limb): number =>
  joints[top]!.at.distanceTo(joints[middle]!.at) + joints[middle]!.at.distanceTo(joints[end]!.at)

/** Which way a thigh lies in a pose: X runs to the knee, and Y is its front. */
export function thighOf(rig: MotionRig, world: BodyPose['turns'], hips: Vector3, side: Side): Quaternion {
  const [top, knee] = legOf(side)
  const along = placeOf(rig, world, hips, knee).sub(placeOf(rig, world, hips, top))
  const turned = world[top]!.clone().multiply(q.copy(rig.joints[top]!.world).invert())
  return basis(along, FRONT.clone().applyQuaternion(turned))
}

/**
 * How a hand lies at rest in the avatar's frame: its fingers along X, and the back of the left hand or the palm of
 * the right along Y.
 */
export function handOf(rig: MotionRig, side: Side): Quaternion | undefined {
  const hand = rig.joints[`${side}Hand`]
  const index = rig.joints[`${side}Index1`]
  const pinky = rig.joints[`${side}Pinky1`] ?? rig.joints[`${side}Ring1`]
  if (!hand || !index || !pinky) return undefined
  const along = index.at.clone().add(pinky.at).multiplyScalar(0.5).sub(hand.at).normalize()
  return basis(along, index.at.clone().sub(pinky.at).cross(along))
}

/**
 * A skeleton in one pose, whose limbs can be moved by where their ends should be. Every place and direction
 * is in the avatar's frame.
 */
export class Figure {
  readonly rig: MotionRig
  readonly pose: BodyPose
  /** Every joint's rotation in the avatar's frame, as of the last `trace`. */
  readonly world: BodyPose['turns'] = {}
  /** What stands or sits, and the back above it. The back's last joint carries the shoulders and the head. */
  readonly lower: ReadonlySet<Joint>
  readonly back: readonly Joint[]

  constructor(rig: MotionRig, pose: BodyPose = emptyPose(rig.order)) {
    this.rig = rig
    this.pose = pose
    this.lower = lowerBody(rig)
    this.back = rig.order.filter((joint) => joint.startsWith('spine') && !this.lower.has(joint))
    for (const joint of rig.order) this.world[joint] = new Quaternion()
  }

  /** Work out where the pose turns every joint. A joint the pose leaves out hangs as it does at rest. */
  trace() {
    const { rig, world, pose } = this
    for (const joint of rig.order) {
      const { parent, between, world: rest } = rig.joints[joint]!
      const turn = world[joint]!
      if (pose.turns[joint]) {
        if (parent) turn.copy(world[parent]!).multiply(between)
        else turn.copy(between)
        turn.multiply(pose.turns[joint])
      } else if (parent)
        turn.copy(world[parent]!).multiply(q.copy(rig.joints[parent]!.world).invert()).multiply(rest)
      else turn.copy(rest)
      turn.normalize()
    }
  }

  at(joint: Joint, out?: Vector3) {
    return placeOf(this.rig, this.world, this.pose.hips, joint, out)
  }

  /** Give one joint a new rotation. What hangs from it keeps the one it had until the next `trace`. */
  set(joint: Joint, turn: Quaternion) {
    const { parent, between } = this.rig.joints[joint]!
    this.world[joint]!.copy(turn).normalize()
    const outer = parent ? this.world[parent]!.clone().multiply(between) : between.clone()
    this.pose.turns[joint]?.copy(outer.invert().multiply(this.world[joint]!)).normalize()
  }

  /** How far a joint has turned from its rest, in the avatar's frame. */
  turned(joint: Joint): Quaternion {
    return this.world[joint]!.clone().multiply(q.copy(this.rig.joints[joint]!.world).invert())
  }

  /** The same for the chest. */
  chest(): Quaternion {
    return this.turned(this.back.at(-1) ?? 'hips')
  }

  /**
   * Keep the face to the front. The head hangs from the chest, so what a clip does with the chest would
   * otherwise carry the gaze off with it. `share` is how much of that is taken back.
   */
  face(chest = this.chest(), share = 0.7) {
    const { rig, world } = this
    if (!rig.joints.head) return
    const undo = new Quaternion().slerp(chest, 1 - share).multiply(chest.clone().invert())
    const head = undo.clone().multiply(world.head!)
    // The Biped hangs its shoulders from the neck, so there the head does it alone.
    if (rig.joints.neck && rig.joints.leftShoulder?.parent !== 'neck') {
      this.set('neck', new Quaternion().slerp(undo, 0.5).multiply(world.neck!))
      this.trace()
    }
    this.set('head', head)
  }

  /** Bend a limb so its end comes to a point, without turning the end or moving the knee or elbow aside. */
  bend(limb: Limb, goal: Vector3) {
    const [top, middle, end] = limb
    const [root, hinged, tip] = [this.at(top), this.at(middle), this.at(end)]
    const kept = this.world[end]!.clone()
    const upper = hinged.clone().sub(root)
    const lower = tip.clone().sub(hinged)
    const [a, b] = [upper.length(), lower.length()]
    upper.divideScalar(a)
    lower.divideScalar(b)
    const nearest = spanAt(a, b, isLeg(top) ? closed.knee : closed.elbow)
    const span = clamp(goal.distanceTo(root), nearest, a + b - 0.001)
    // A limb that is straight, or a little past it, does not say which way it folds. Its own joint does.
    const own = hingeOf(this.rig, limb).applyQuaternion(this.world[top]!)
    const hinge = upper.clone().cross(lower)
    hinge.multiplyScalar(smooth(hinge.length(), 0.05, 2 * clearly))
    hinge.addScaledVector(own, Math.max(0, clearly - hinge.dot(own))).normalize()
    const wanted = Math.PI - Math.acos(clamp((a * a + b * b - span * span) / (2 * a * b), -1, 1))
    const folded = upper.clone().applyAxisAngle(hinge, wanted)
    const flex = new Quaternion().setFromUnitVectors(lower, folded)
    tip.copy(hinged).addScaledVector(folded, b)
    const swing = new Quaternion().setFromUnitVectors(
      tip.sub(root).normalize(),
      goal.clone().sub(root).normalize()
    )
    const outer = swing.clone().multiply(flex).multiply(this.world[middle]!)
    this.set(top, swing.multiply(this.world[top]!))
    this.set(middle, outer)
    this.set(end, kept)
  }

  /** Turn a limb about the line between its ends, which stay where they are. */
  roll([top, middle, end]: Limb, angle: number) {
    const along = this.at(top).sub(this.at(end)).normalize()
    const turn = new Quaternion().setFromAxisAngle(along, angle)
    for (const joint of [top, middle]) this.set(joint, turn.clone().multiply(this.world[joint]!))
  }

  /** Bring a hand's knuckles or its wrist to a place, turned a given way as far as the wrist allows. */
  hold(side: Side, part: 'Middle1' | 'Hand', at: Vector3, turn: Quaternion) {
    const arm = armOf(side)
    const palm = part === 'Hand' ? undefined : this.rig.joints[`${side}Middle1`]!.from
    // A wrist that cannot bend that far turns the hand, and then the arm has to find the place again.
    for (let i = 0; i < 4; i++) {
      this.set(arm[2], turn)
      this.bend(arm, palm ? at.clone().sub(v.copy(palm).applyQuaternion(turn)) : at)
      if (!this.ease(side)) return
      turn = this.world[arm[2]]!.clone()
    }
  }

  /** Turn a hand back as far as its wrist can hold it. True if it had to. */
  ease(side: Side): boolean {
    const flat = handOf(this.rig, side)
    if (!flat) return false
    const [, elbow, hand] = armOf(side)
    const fingers = new Vector3(1, 0, 0).applyQuaternion(this.turned(hand).multiply(flat))
    const fore = this.at(hand).sub(this.at(elbow)).normalize()
    const over = fingers.angleTo(fore) - wristBend
    if (over <= 0) return false
    const back = new Quaternion().setFromAxisAngle(fingers.cross(fore).normalize(), over)
    this.set(hand, back.multiply(this.world[hand]!))
    return true
  }

  /**
   * Bend the legs to put each ankle somewhere. One that is out of reach brings the hips down to it, and one
   * nearer than its leg can fold lifts them.
   */
  plant(ankles: Record<Side, Vector3>) {
    const legs = sides.map((side) => {
      const [hip, knee, ankle] = legOf(side).map((joint) => this.at(joint))
      const [a, b] = [hip.distanceTo(knee), knee.distanceTo(ankle)]
      const { x, y, z } = hip.sub(ankles[side])
      const span = Math.hypot(x, y, z)
      /** How high the hip is over the ankle when the one is so far from the other. */
      const above = (far: number) => Math.sqrt(Math.max(0, far * far - x * x - z * z))
      return { short: y - above(span - shortBy(span, a + b)), folded: above(spanAt(a, b, closed.knee)) - y }
    })
    const down = Math.max(...legs.map(({ short }) => short))
    const up = Math.max(...legs.map(({ folded }) => folded))
    this.pose.hips.y += clamp(up, 0, 0.3) - clamp(down, 0, 0.08)
    for (const side of sides) this.bend(legOf(side), ankles[side])
  }

  /**
   * Put a hand somewhere: the wrist's place, the way the fingers point and the way the palm faces. The elbow
   * hangs below the line from the shoulder, a little out to its own side.
   */
  reach(side: Side, wrist: Vector3, fingers: Vector3, palm: Vector3, weight: number) {
    const [shoulder, elbow, hand] = armOf(side).map((joint) => this.at(joint))
    const [a, b] = [shoulder.distanceTo(elbow), elbow.distanceTo(hand)]
    const along = wrist.clone().sub(shoulder)
    const span = clamp(along.length(), spanAt(a, b, closed.elbow), (a + b) * 0.995)
    along.normalize()
    const share = clamp((a * a + span * span - b * b) / (2 * a * span), -1, 1)
    const hang = new Vector3(side === 'left' ? 0.5 : -0.5, -1, -0.2)
    hang.addScaledVector(along, -hang.dot(along)).normalize()
    const upper = along
      .clone()
      .multiplyScalar(share)
      .addScaledVector(hang, Math.sqrt(1 - share * share))
    const lower = along.multiplyScalar(span).addScaledVector(upper, -a).normalize()
    this.arm(side, upper, lower, fingers, palm, weight)
  }

  /**
   * Pose an arm by where its two halves and its fingers point and which way the palm faces. The bend is kept
   * in the elbow's own hinge, and half of the wrist's roll goes into the forearm.
   */
  arm(side: Side, upper: Vector3, lower: Vector3, fingers: Vector3, palm: Vector3, weight: number) {
    const { rig, world } = this
    const [arm, fore, hand] = armOf(side)
    const rest = (joint: Joint) => rig.joints[joint]!
    const armRest = rest(fore).at.clone().sub(rest(arm).at).normalize()
    const foreRest = rest(hand).at.clone().sub(rest(fore).at).normalize()
    const hinge = armRest.clone().cross(foreRest)
    // A straight elbow does not say which way it bends, but every elbow bends forward.
    if (hinge.length() < 0.09) hinge.copy(armRest).cross(FRONT)
    hinge.normalize()
    const bend = upper.clone().cross(lower).normalize()
    const turnOf = (along: Vector3, joint: Joint, from: Vector3) =>
      basis(along, bend).multiply(basis(from, hinge).invert()).multiply(rest(joint).world)

    const armTurn = turnOf(upper, arm, armRest)
    let foreTurn = turnOf(lower, fore, foreRest)
    let handTurn = foreTurn
      .clone()
      .multiply(q.copy(rest(fore).world).invert())
      .multiply(rest(hand).world)
    const flat = handOf(rig, side)
    if (flat) {
      const face = side === 'left' ? palm.clone().negate() : palm
      const wanted = basis(fingers, face).multiply(flat.invert()).multiply(rest(hand).world)
      const roll = twist(wanted.clone().multiply(handTurn.clone().invert()), lower)
      foreTurn = new Quaternion().setFromAxisAngle(lower, roll / 2).multiply(foreTurn)
      handTurn = wanted
    }
    this.set(arm, world[arm]!.clone().slerp(armTurn, weight))
    this.set(fore, world[fore]!.clone().slerp(foreTurn, weight))
    this.set(hand, world[hand]!.clone().slerp(handTurn, weight))
  }
}

/**
 * How far a leg falls short of a place, metres. It gives before it is straight, because the last millimetre of a
 * straight leg would throw its knee about by twenty.
 */
function shortBy(span: number, length: number): number {
  const soft = give * length
  const over = Math.max(0, span - length + soft)
  return over - soft * (1 - Math.exp(-over / soft))
}

/** A frame with X along one direction and Y as near as it can be to another. */
export function basis(along: Vector3, near: Vector3): Quaternion {
  const x = along.clone().normalize()
  const y = near.clone().addScaledVector(x, -near.dot(x)).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)))
}

/** How far a turn rolls about an axis, radians from -PI to PI. */
export function twist(turn: Quaternion, axis: Vector3): number {
  const along = turn.x * axis.x + turn.y * axis.y + turn.z * axis.z
  const roll = 2 * Math.atan2(along, turn.w)
  return Math.atan2(Math.sin(roll), Math.cos(roll))
}
