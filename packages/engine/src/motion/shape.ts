import { MathUtils, Matrix4, Quaternion, Vector3, type Bone, type Object3D, type SkinnedMesh } from 'three'
import { smooth, type Figure, type Side } from './figure'
import type { Joint, MotionRig } from './joints'

/** Where a hand can sink into a body. Each part turns with its own joint. */
const PARTS = ['hips', 'spine', 'spine1', 'spine2', 'neck', 'head', 'leftUpLeg', 'rightUpLeg'] as const
/** Height of one slice of a part, metres, and how many directions it is measured in. */
const slice = 0.03
const ways = 16
/** Vertices read from one avatar. More than this changes nothing and holds up its first frame. */
const enough = 30_000

/** One slice: its middle, and how far the skin is from there each way round. */
interface Row {
  x: number
  z: number
  skin: Float32Array
}

interface Part {
  joint: Joint
  /** Height of the lowest slice with the body at rest. */
  bottom: number
  rows: Row[]
  /** This frame: where the joint is, and the turn it has made from rest. */
  at: Vector3
  turn: Quaternion
  back: Quaternion
}

/** One spot of a body, fixed to one of its joints. */
export interface Spot {
  joint: Joint
  spot: Vector3
}

/** Where a spot of a body is now. */
export const spotOf = (figure: Figure, { joint, spot }: Spot) =>
  spot.clone().applyQuaternion(figure.world[joint]!).add(figure.at(joint))

/** The spots of a foot that can be the lowest, fixed to one of its joints. */
interface Tread {
  joint: Joint
  spots: Vector3[]
}

const { lerp } = MathUtils
const UP = new Vector3(0, 1, 0)
const p = new Vector3()
const out = new Vector3()

/**
 * How thick a body is round its bones, and where its soles are, read once from its meshes. A clip recorded on
 * a slim actor puts the hands of a broad one inside the hips, and only the skin can say how far.
 */
export class Shape {
  private readonly parts: Part[] = []
  private readonly treads: Record<Side, Tread[]>
  /** The height of the soles with the body at rest. Not every model was made to stand on its own floor. */
  readonly stands: number

  constructor(rig: MotionRig, root: Object3D) {
    const skin = readSkin(rig, root)
    for (const joint of PARTS) {
      const points = skin.get(joint)
      if (!rig.joints[joint] || !points || points.length < 40) continue
      this.parts.push({
        joint,
        ...sliced(points),
        at: new Vector3(),
        turn: new Quaternion(),
        back: new Quaternion()
      })
    }
    this.treads = { left: treadsOf(rig, skin, 'left'), right: treadsOf(rig, skin, 'right') }
    const heights = [...this.treads.left, ...this.treads.right].flatMap(({ joint, spots }) => {
      const { at, world } = rig.joints[joint]!
      return spots.map((spot) => at.y + p.copy(spot).applyQuaternion(world).y)
    })
    this.stands = Math.min(...heights)
  }

  /** The height of a foot's lowest point. */
  sole(figure: Figure, side: Side): number {
    return this.lowest(figure, side).high
  }

  /** The spot of a foot that is on the floor, or the nearest to it, and how high that is. */
  lowest(figure: Figure, side: Side): Spot & { high: number } {
    const [first] = this.treads[side]
    const low = { joint: first.joint, spot: first.spots[0], high: Infinity }
    for (const { joint, spots } of this.treads[side]) {
      const { y } = figure.at(joint, out)
      for (const spot of spots) {
        const high = y + p.copy(spot).applyQuaternion(figure.world[joint]!).y
        if (high < low.high) Object.assign(low, { joint, spot, high })
      }
    }
    return low
  }

  /** Take the pose the body is in now. Call it before `push`, once the trunk and thighs are where they will be. */
  follow(figure: Figure) {
    for (const part of this.parts) {
      figure.at(part.joint, part.at)
      part.back.copy(figure.rig.joints[part.joint]!.world).invert()
      part.turn.copy(figure.world[part.joint]!).multiply(part.back)
      part.back.copy(part.turn).invert()
    }
  }

  /**
   * Move a point of one hand that is nearer than `thick` to the inside of the body out of it, the way that hand
   * would have come. True if it moved.
   */
  push(figure: Figure, point: Vector3, thick: number, side: Side): boolean {
    let worst = 0.0005
    for (const part of this.parts) {
      const rest = figure.rig.joints[part.joint]!.at
      p.copy(point).sub(part.at).applyQuaternion(part.back).add(rest)
      const depth = depthIn(part, p, thick, side)
      if (depth <= worst) continue
      worst = depth
      out.set(p.x, 0, p.z).applyQuaternion(part.turn)
      // A hand in a lap comes out of the top of the thigh. The nearest way could be through the chair.
      if (part.joint.endsWith('UpLeg')) {
        const level = 1 - Math.abs(p.copy(UP).applyQuaternion(part.back).y)
        out.lerp(UP, smooth(level, 0.2, 0.7)).normalize()
      }
      out.multiplyScalar(depth)
    }
    if (worst === 0.0005) return false
    point.add(out)
    return true
  }
}

/** How far a point of a hand has to go to be out of one part, metres. The way it goes is left in the point. */
function depthIn({ joint, bottom, rows }: Part, point: Vector3, thick: number, side: Side): number {
  const level = (point.y - bottom) / slice - 0.5
  if (level < -0.5 || level > rows.length - 0.5) return 0
  const low = Math.max(0, Math.floor(level))
  const a = rows[low]
  const b = rows[Math.min(rows.length - 1, low + 1)]
  const share = Math.min(1, Math.max(0, level - low))
  const x = point.x - a.x - (b.x - a.x) * share
  const z = point.z - a.z - (b.z - a.z) * share
  const deep = under(a, b, share, x, z, thick)
  if (deep <= 0) return 0
  // Straight out from the middle, but for a lean to the hand's own side and to the front, which decides where the
  // middle itself comes out.
  point.set(x + (side === 'left' ? 0.08 : -0.08), 0, z + 0.05)
  // Between the thighs there is only the other one.
  if (joint === 'leftUpLeg' ? point.x < 0 : joint === 'rightUpLeg' && point.x > 0)
    point.x *= 1 - smooth(deep, 0.01, 0.04)
  point.normalize()
  let gone = 0
  for (let i = 0; i < 8; i++) {
    const left = under(a, b, share, x + point.x * gone, z + point.z * gone, thick)
    if (left < 0.0005) break
    gone += left
  }
  return gone
}

/** How far a spot at a height between two rows is under the skin there, or nearer to it than `thick`, metres. */
function under(a: Row, b: Row, share: number, x: number, z: number, thick: number): number {
  const way = ((Math.atan2(z, x) / (2 * Math.PI)) * ways + ways) % ways
  const i = Math.floor(way) % ways
  const j = (i + 1) % ways
  const skin = lerp(lerp(a.skin[i], a.skin[j], way % 1), lerp(b.skin[i], b.skin[j], way % 1), share)
  return skin <= 0 ? 0 : skin + thick - Math.hypot(x, z)
}

/** Every joint's own skin: the vertices that follow it most, where they are with the body at rest. */
function readSkin(rig: MotionRig, root: Object3D): Map<Joint, Vector3[]> {
  root.updateWorldMatrix(true, true)
  const jointAt = new Map<Object3D, Joint>()
  for (const joint of rig.order) jointAt.set(rig.nodes[joint]!, joint)
  const scale = new Vector3().setFromMatrixScale(root.matrixWorld)

  const meshes: SkinnedMesh[] = []
  const seen = new Set<unknown>()
  let count = 0
  root.traverse((node) => {
    const mesh = node as SkinnedMesh
    if (!mesh.isSkinnedMesh) return
    // The pieces of one model often share their vertices and differ only in which they draw.
    const { position } = mesh.geometry.attributes
    if (seen.has(position)) return
    seen.add(position)
    meshes.push(mesh)
    count += position.count
  })

  const skin = new Map<Joint, Vector3[]>()
  const every = Math.max(1, Math.ceil(count / enough))
  for (const { geometry, skeleton, bindMatrix } of meshes) {
    const { position, skinIndex, skinWeight } = geometry.attributes
    if (!skinIndex || !skinWeight) continue
    const owners = skeleton.bones.map((bone, i) => {
      let node: Object3D | null = bone as Bone
      while (node && !jointAt.has(node)) node = node.parent
      if (!node) return undefined
      const joint = jointAt.get(node)!
      const own = new Vector3().setFromMatrixScale(node.matrixWorld).divide(scale)
      const { at, world } = rig.joints[joint]!
      const toRest = new Matrix4()
        .compose(at, world, own)
        .multiply(new Matrix4().copy(node.matrixWorld).invert())
        .multiply(bone.matrixWorld)
        .multiply(skeleton.boneInverses[i])
        .multiply(bindMatrix)
      return { joint, toRest }
    })
    for (let i = 0; i < position.count; i += every) {
      let most = 0
      for (let k = 1; k < 4; k++)
        if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, most)) most = k
      const owner = owners[skinIndex.getComponent(i, most)]
      if (!owner) continue
      const point = new Vector3().fromBufferAttribute(position, i).applyMatrix4(owner.toRest)
      const mine = skin.get(owner.joint)
      if (mine) mine.push(point)
      else skin.set(owner.joint, [point])
    }
  }
  return skin
}

/** A part cut into level slices, each measured from its own middle to the skin. */
function sliced(points: Vector3[]): Pick<Part, 'bottom' | 'rows'> {
  let [low, high] = [Infinity, -Infinity]
  for (const { y } of points) [low, high] = [Math.min(low, y), Math.max(high, y)]
  const rows: Row[] = []
  const levels: Vector3[][] = Array.from({ length: Math.floor((high - low) / slice) + 1 }, () => [])
  for (const point of points) levels[Math.floor((point.y - low) / slice)].push(point)
  for (const level of levels) {
    const skin = new Float32Array(ways)
    let [left, right, back, front] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const { x, z } of level)
      [left, right, back, front] = [
        Math.min(left, x),
        Math.max(right, x),
        Math.min(back, z),
        Math.max(front, z)
      ]
    const [x, z] = level.length ? [(left + right) / 2, (back + front) / 2] : [0, 0]
    for (const point of level) {
      const way = Math.atan2(point.z - z, point.x - x) / (2 * Math.PI)
      const i = Math.round((way + 1) * ways) % ways
      skin[i] = Math.max(skin[i], Math.hypot(point.x - x, point.z - z))
    }
    rows.push({ x, z, skin: closed(skin) })
  }
  return { bottom: low, rows }
}

/** Fill the directions no vertex lay in from the ones either side. Fewer than four say nothing about a slice. */
function closed(skin: Float32Array): Float32Array {
  const known = [...skin.keys()].filter((i) => skin[i] > 0)
  if (known.length < 4) return skin.fill(0)
  known.forEach((from, n) => {
    const to = known[(n + 1) % known.length]
    const gap = (to - from + ways) % ways
    for (let k = 1; k < gap; k++) skin[(from + k) % ways] = skin[from] + ((skin[to] - skin[from]) * k) / gap
  })
  return skin
}

/** How far a foot is tipped to find what touches the floor first: a little, for its sole, and a lot, for its edges. */
const TIPS = [0.15, 0.8]

/** What one foot can stand on. Without a mesh, its heel, ball and tip are judged by the length of its bones. */
function treadsOf(rig: MotionRig, skin: Map<Joint, Vector3[]>, side: Side): Tread[] {
  const [foot, toe] = [`${side}Foot`, `${side}Toe`] as const
  const ankle = rig.joints[foot]?.at
  if (!ankle) return []
  const tread = (joint: Joint, points: Iterable<Vector3>): Tread => {
    const { at, world } = rig.joints[joint]!
    const back = world.clone().invert()
    return { joint, spots: [...points].map((point) => point.clone().sub(at).applyQuaternion(back)) }
  }
  const treads = ([foot, toe] as const).flatMap((joint) => {
    const points = skin.get(joint)
    if (!points) return []
    const lowest = new Set<Vector3>()
    for (const tip of TIPS)
      for (let k = 0; k < 8; k++) {
        const [x, z] = [tip * Math.cos((k * Math.PI) / 4), tip * Math.sin((k * Math.PI) / 4)]
        const height = (point: Vector3) => point.y - point.x * x - point.z * z
        lowest.add(points.reduce((low, point) => (height(point) < height(low) ? point : low)))
      }
    return [tread(joint, lowest)]
  })
  if (treads.length) return treads

  const ball = rig.joints[toe]?.at ?? ankle.clone().setZ(ankle.z + 0.13)
  const length = ball.z - ankle.z
  return [
    tread(foot, [new Vector3(ankle.x, 0, ankle.z - length * 0.5), new Vector3(ball.x, 0, ball.z)]),
    tread(rig.joints[toe] ? toe : foot, [new Vector3(ball.x, 0, ball.z + length * 0.7)])
  ]
}
