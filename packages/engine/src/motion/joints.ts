import { Matrix4, Quaternion, Vector3, type Object3D } from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'

/**
 * The joints a motion moves, named the same way for every skeleton. The four families the app shows
 * (Mixamo and Ready Player Me, VRM, the Rocketbox Biped, and models that borrow one of those) agree on
 * what the joints are and on nothing else: not their names, their axes, or how the arms hang at rest.
 */
const SPINE = ['spine', 'spine1', 'spine2', 'neck', 'head'] as const
const LIMB = ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'Toe'] as const
const FINGER = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const
type Side = 'left' | 'right'
type Knuckle = 1 | 2 | 3

export type Joint =
  | 'hips'
  | (typeof SPINE)[number]
  | `${Side}${(typeof LIMB)[number]}`
  | `${Side}${(typeof FINGER)[number]}${Knuckle}`

/** Every joint, each after the one it hangs from. */
export const JOINTS: readonly Joint[] = [
  'hips',
  ...SPINE,
  ...(['left', 'right'] as const).flatMap((side): Joint[] => [
    ...LIMB.map((part): Joint => `${side}${part}`),
    ...FINGER.flatMap((finger) => ([1, 2, 3] as const).map((n): Joint => `${side}${finger}${n}`))
  ])
]
const known = new Set<string>(JOINTS)

export const isFinger = (joint: Joint) => /(?:Thumb|Index|Middle|Ring|Pinky)\d$/.test(joint)
export const isLeg = (joint: Joint) => /(?:Leg|Foot|Toe)$/.test(joint)
export const isArm = (joint: Joint) => /(?:Shoulder|Arm|Hand)$/.test(joint) || isFinger(joint)
export const isHead = (joint: Joint) => joint === 'head' || joint === 'neck'

/** Which joint's direction a limb segment runs toward. */
export const SEGMENT: Readonly<Partial<Record<Joint, Joint>>> = {
  leftArm: 'leftForeArm',
  leftForeArm: 'leftHand',
  leftUpLeg: 'leftLeg',
  leftLeg: 'leftFoot',
  rightArm: 'rightForeArm',
  rightForeArm: 'rightHand',
  rightUpLeg: 'rightLeg',
  rightLeg: 'rightFoot'
}
/** What a body cannot do without: somewhere to hang from, two arms and two legs. */
const VITAL = ['hips', ...Object.entries(SEGMENT).flat()] as Joint[]

const BIPED: Record<string, string> = {
  clavicle: 'Shoulder',
  upperarm: 'Arm',
  forearm: 'ForeArm',
  hand: 'Hand',
  thigh: 'UpLeg',
  calf: 'Leg',
  foot: 'Foot',
  toe0: 'Toe'
}

/** The joint a node's name stands for, in Mixamo, Ready Player Me or Biped spelling. */
export function jointOf(name: string): Joint | undefined {
  // `Bip01 L Finger12` is the third joint of the index finger: digit, then knuckle, with 0 left out.
  const biped = name.match(/^Bip01[ _.]?(?:([LR])[ _.])?(\w+)$/i)
  if (biped) {
    const part = biped[2].toLowerCase()
    if (!biped[1]) {
      if (part === 'pelvis') return 'hips'
      return known.has(part) ? (part as Joint) : undefined
    }
    const side = biped[1].toUpperCase() === 'L' ? 'left' : 'right'
    const digit = part.match(/^finger(\d)(\d?)$/)
    const joint = digit
      ? `${side}${FINGER[Number(digit[1])]}${Number(digit[2] || 0) + 1}`
      : `${side}${BIPED[part]}`
    return known.has(joint) ? (joint as Joint) : undefined
  }
  const plain = name.replace(/^mixamorig[:_]?/i, '')
  const lower = plain.charAt(0).toLowerCase() + plain.slice(1)
  const joint = lower
    .replace(/^(left|right)Hand(Thumb|Index|Middle|Ring|Pinky)/, '$1$2')
    .replace(/ToeBase$/, 'Toe')
  return known.has(joint) ? (joint as Joint) : undefined
}

/** VRM's humanoid name for a joint. */
export function vrmBoneOf(joint: Joint): string {
  if (joint === 'spine1') return 'chest'
  if (joint === 'spine2') return 'upperChest'
  const finger = joint.match(/^(left|right)(Thumb|Index|Middle|Ring|Pinky)(\d)$/)
  if (finger) {
    const names =
      finger[2] === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal']
    return finger[1] + (finger[2] === 'Pinky' ? 'Little' : finger[2]) + names[Number(finger[3]) - 1]
  }
  return joint
    .replace(/UpLeg$/, 'UpperLeg')
    .replace(/(left|right)Leg$/, '$1LowerLeg')
    .replace(/ForeArm$/, 'LowerArm')
    .replace(/(left|right)Arm$/, '$1UpperArm')
    .replace(/Toe$/, 'Toes')
}

export interface RigJoint {
  /** The joint this one hangs from, skipping nodes that are not joints. */
  parent?: Joint
  /** From the parent joint's frame to the frame this joint's rotation is written in, at rest. */
  between: Quaternion
  /** Its rotation at rest in the avatar's frame: +Z its front, +Y up. */
  world: Quaternion
  /** Where it sits at rest in the avatar's frame, metres. */
  at: Vector3
  /** The same from its parent joint, along the parent's own axes. It never changes, however the body bends. */
  from: Vector3
}

/** A skeleton at rest, read in one frame whatever its own axes and units are. */
export interface MotionRig {
  joints: Partial<Record<Joint, RigJoint>>
  nodes: Partial<Record<Joint, Object3D>>
  /** The joints it has, each after its parent. */
  order: Joint[]
  /** From the space the hips' position is written in to the avatar's frame. */
  hipsParent: Matrix4
  /** How far above the head joint the eyes are, metres, where the model has them. */
  eyes?: number
}

/** The left eye in Ready Player Me, Biped and two VRM spellings. */
const EYE = /^(?:LeftEye|Bip01[ _.]LEye|J_Adj_L_FaceEye|eyeballL)$/i

export interface ReadOptions {
  /** The node for a joint, where the model declares its own: a VRM does. */
  find?: (joint: Joint) => Object3D | null | undefined
  /** A node's rotation at rest, when it may have been animated since it loaded. */
  restOf?: (node: Object3D) => Quaternion
}

/**
 * Read a skeleton's rest from its nodes. Undefined when a limb is missing, or there is no way to tell its front.
 *
 * The avatar's frame is worked out from the shoulders rather than taken from the file, because a VRM 0.x
 * model is authored facing the other way and turned round as it loads.
 */
export function readRig(
  root: Object3D,
  { find, restOf = (node) => node.quaternion }: ReadOptions = {}
): MotionRig | undefined {
  const nodes: MotionRig['nodes'] = {}
  let eye: Object3D | undefined
  if (find)
    for (const joint of JOINTS) {
      const node = find(joint)
      if (node) nodes[joint] = node
    }
  root.traverse((node) => {
    if ((node as { isMesh?: boolean }).isMesh) return
    if (EYE.test(node.name)) eye = node
    const joint = jointOf(node.name)
    if (joint && !nodes[joint]) nodes[joint] = node
  })
  if (!VITAL.every((joint) => nodes[joint])) return undefined

  const matrixOf = new Map<Object3D, Matrix4>([[root, new Matrix4()]])
  const turnOf = new Map<Object3D, Quaternion>([[root, new Quaternion()]])
  const visit = (node: Object3D): void => {
    if (matrixOf.has(node)) return
    if (!node.parent) throw Error('A joint is outside the model')
    visit(node.parent)
    const turn = restOf(node)
    turnOf.set(node, turnOf.get(node.parent)!.clone().multiply(turn).normalize())
    matrixOf.set(
      node,
      matrixOf
        .get(node.parent)!
        .clone()
        .multiply(new Matrix4().compose(node.position, turn, node.scale))
    )
  }
  for (const node of [...Object.values(nodes), ...(eye ? [eye] : [])]) visit(node)
  const placeOf = (node: Object3D) => new Vector3().setFromMatrixPosition(matrixOf.get(node)!)

  // Its left crossed with up is its front.
  const front = placeOf(nodes.leftArm!)
    .sub(placeOf(nodes.rightArm!))
    .cross(new Vector3(0, 1, 0))
  front.y = 0
  if (front.lengthSq() < 1e-8) return undefined
  const facing = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -Math.atan2(front.x, front.z))

  const jointAt = new Map<Object3D, Joint>()
  for (const joint of JOINTS) if (nodes[joint]) jointAt.set(nodes[joint], joint)
  const joints: MotionRig['joints'] = {}
  for (const joint of JOINTS) {
    const node = nodes[joint]
    if (!node) continue
    let above = node.parent
    while (above && above !== root && !jointAt.has(above)) above = above.parent
    const parent = above ? jointAt.get(above) : undefined
    const outer = turnOf.get(node.parent!)!
    joints[joint] = {
      parent,
      between: parent
        ? turnOf.get(nodes[parent]!)!.clone().invert().multiply(outer)
        : facing.clone().multiply(outer),
      world: facing.clone().multiply(turnOf.get(node)!),
      at: placeOf(node).applyQuaternion(facing),
      from: new Vector3()
    }
  }
  hang(joints)
  const order: Joint[] = []
  const add = (joint: Joint) => {
    if (order.includes(joint)) return
    const parent = joints[joint]!.parent
    if (parent) add(parent)
    order.push(joint)
  }
  for (const joint of JOINTS) if (joints[joint]) add(joint)
  return {
    joints,
    nodes,
    order,
    hipsParent: new Matrix4().makeRotationFromQuaternion(facing).multiply(matrixOf.get(nodes.hips!.parent!)!),
    eyes: eye && nodes.head && placeOf(eye).y - placeOf(nodes.head).y
  }
}

/** Work out where each joint hangs from its parent. */
function hang(joints: MotionRig['joints']) {
  for (const { parent, at, from } of Object.values(joints)) {
    from.copy(at)
    const above = parent && joints[parent]
    if (above) from.sub(above.at).applyQuaternion(above.world.clone().invert())
  }
}

/** Rows of the Mixamo skeleton in its T-pose: x, y, z, then the rotation. The right side is its mirror. */
const MIXAMO: Partial<Record<Joint, readonly number[]>> = {
  hips: [0, 1.039, 0, -0.03, 0, 0, 0.9996],
  spine: [0, 1.1352, -0.0058, -0.0438, 0, 0, 0.999],
  spine1: [0, 1.2263, -0.0138, -0.08, 0, 0, 0.9968],
  spine2: [0, 1.3464, -0.0332, -0.0165, 0, 0, 0.9999],
  neck: [0, 1.4707, -0.0373, 0.1233, 0, 0, 0.9924],
  head: [0, 1.5588, -0.0151, 0.0702, 0, 0, 0.9975],
  leftShoulder: [0.0622, 1.4508, -0.0491, -0.426, -0.5264, 0.5528, -0.4856],
  leftArm: [0.1265, 1.4525, -0.0601, 0.4945, 0.4945, -0.5055, 0.5055],
  leftForeArm: [0.3953, 1.4525, -0.0601, 0.4896, 0.4896, -0.5102, 0.5102],
  leftHand: [0.6527, 1.4525, -0.0601, 0.4156, 0.5093, -0.5185, 0.5468],
  leftThumb1: [0.6699, 1.4409, -0.0426, 0.7169, 0.2422, -0.4579, 0.4666],
  leftThumb2: [0.6963, 1.4257, -0.0274, 0.7082, 0.2334, -0.4713, 0.4711],
  leftThumb3: [0.7204, 1.4117, -0.0134, 0.7094, 0.2346, -0.4694, 0.4705],
  leftIndex1: [0.7405, 1.4512, -0.0434, 0.4576, 0.4576, -0.5391, 0.5391],
  leftIndex2: [0.7727, 1.4512, -0.0434, 0.4755, 0.4755, -0.5234, 0.5234],
  leftIndex3: [0.801, 1.4512, -0.0434, 0.4504, 0.4504, -0.5451, 0.5451],
  leftMiddle1: [0.7377, 1.4525, -0.0601, 0.461, 0.461, -0.5362, 0.5362],
  leftMiddle2: [0.7759, 1.4525, -0.0601, 0.4733, 0.4733, -0.5254, 0.5254],
  leftMiddle3: [0.8081, 1.4525, -0.0601, 0.4694, 0.4694, -0.5288, 0.5288],
  leftRing1: [0.7387, 1.4516, -0.0819, 0.4712, 0.4712, -0.5272, 0.5272],
  leftRing2: [0.7691, 1.4516, -0.0819, 0.4815, 0.4815, -0.5178, 0.5178],
  leftRing3: [0.7974, 1.4516, -0.0819, 0.4747, 0.4747, -0.5241, 0.5241],
  leftPinky1: [0.7299, 1.4517, -0.0974, 0.4672, 0.4672, -0.5308, 0.5308],
  leftPinky2: [0.7575, 1.4517, -0.0974, 0.485, 0.485, -0.5145, 0.5145],
  leftPinky3: [0.7752, 1.4517, -0.0974, 0.4668, 0.4668, -0.5311, 0.5311],
  leftUpLeg: [0.0955, 1.0196, 0.004, -0.0018, -0.0264, 0.9997, -0.0004],
  leftLeg: [0.0959, 0.5727, -0.0196, -0.0021, -0.064, 0.9979, 0.0005],
  leftFoot: [0.0955, 0.1268, -0.0771, 0.0007, 0.4387, 0.8987, 0.0006],
  leftToe: [0.0954, 0.0305, 0.0464, 0.0216, 0.711, 0.7026, -0.0187]
}

/**
 * The rest of a Mixamo clip file. Most of the files were saved in the first pose of their clip, so their
 * own nodes do not say how the skeleton rests; only the space the hips hang in is the file's.
 */
export function mixamoRig(root: Object3D): MotionRig | undefined {
  const file = readRig(root)
  if (!file) return undefined
  const joints: MotionRig['joints'] = {}
  for (const joint of file.order) {
    const left = joint.replace(/^right/, 'left') as Joint
    const row = MIXAMO[left]
    if (!row) continue
    const m = left === joint ? 1 : -1
    joints[joint] = {
      parent: file.joints[joint]!.parent,
      between: new Quaternion(),
      world: new Quaternion(row[3], row[4] * m, row[5] * m, row[6]).normalize(),
      at: new Vector3(row[0] * m, row[1], row[2]),
      from: new Vector3()
    }
  }
  hang(joints)
  // What stands above the hips can lean with the first pose; only its axes and units matter here.
  const parent = root.getObjectByName(file.nodes.hips!.parent!.name) ?? root
  const hipsParent = new Matrix4()
  for (let node: Object3D | null = parent; node && node !== root; node = node.parent)
    hipsParent.premultiply(new Matrix4().compose(node.position, node.quaternion, node.scale))
  joints.hips!.between = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(hipsParent))
  const order = file.order.filter((joint) => joints[joint])
  return { joints, nodes: file.nodes, order, hipsParent, eyes: 0.077 }
}

/** The skeleton a GLB motion file was recorded on. */
export const recordedRig = (scene: Object3D) =>
  scene.getObjectByName('Bip01_Pelvis') ? readRig(scene) : mixamoRig(scene)

/** The skeleton a motion file was recorded on. A VRM motion file says itself which node is which joint, in its `parser`. */
export async function sourceRig({
  scene,
  parser
}: Pick<GLTF, 'scene'> & Partial<Pick<GLTF, 'parser'>>): Promise<MotionRig | undefined> {
  const bones = parser?.json.extensions?.VRMC_vrm_animation?.humanoid?.humanBones as
    | Record<string, { node: number }>
    | undefined
  if (!parser || !bones) return recordedRig(scene)
  const nodes = new Map<string, Object3D>()
  for (const [bone, { node }] of Object.entries(bones))
    nodes.set(bone, (await parser.getDependency('node', node)) as Object3D)
  return readRig(scene, { find: (joint) => nodes.get(vrmBoneOf(joint)) })
}
