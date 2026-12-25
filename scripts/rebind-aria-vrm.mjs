#!/usr/bin/env node
/**
 * Bring Aria's mesh and skeleton to one bind pose (in place, no round trip through a modeler).
 *
 *   node scripts/rebind-aria-vrm.mjs <in.vrm> <out.vrm> [--correctives <unoptimized.vrm>]
 *
 * What was wrong. pipeline/lib/vrm_export.py posed HumGen's armature into a T-pose and ran Blender's
 * "apply pose as rest pose". That moves the skeleton only: the vertices stayed in HumGen's A-pose (arms
 * about 49 degrees down, legs apart, feet turned out). The file therefore had an A-pose mesh bound to a
 * T-pose skeleton, with a hand vertex about 0.4 m from the hand bone, and every raised-arm clip dragged
 * the arms round pivots that were nowhere near them.
 *
 * A second defect, same export: two vertices on the crown had no weights and drew as a spike above her
 * head (see rebindStrayVertices).
 *
 * What this does. It re-poses the mesh from the pose it is really in to a VRM 1.0 T-pose (arms level
 * with the palms down, fingers straight, thumbs forward, legs vertical, feet forward and flat), then
 * puts each joint where the mesh has it, and rewrites the inverse bind matrices. Only vertices that
 * follow the arms, legs or dress move. Eyes, teeth and hair keep their vertices, and so does the head
 * bar a few with a trace of arm weight that shift by about 1 mm; no expression delta changes by more
 * than 0.02 mm. The spine, neck and head joints move into the mesh, by up to 2.3 cm.
 * The arm bones' rest axes change (step 3). The dress weights above the waist are smoothed (see
 * smoothWeights). The humanoid map, expressions, materials and textures are not changed, and no buffer
 * changes size.
 *
 * Joint positions. The exported body is HumGen's base body, vertex for vertex, so the A-pose joints are
 * that base rig's (glTF axes: +Y up, +Z front, +X the avatar's left; the right side is the mirror).
 *
 * --correctives. An export that still has HumGen's pose-corrective shape keys (the first Aria export,
 * commit 716cbcd, before scripts/optimize-vrm.mjs removed them) can supply the side-raise corrective,
 * which HumGen drives by this much when an arm is lifted to level (in that export only the dress has
 * values for it). Optional; base vertices must match.
 *
 * humgen-aria-02.vrm, from which scripts/repair-aria-vrm.mjs builds the file that ships, was built from the one before
 * it and the first export:
 *
 *   git show 09cbd26:assets/avatars/humgen-aria-01.vrm > in.vrm
 *   git show 716cbcd:assets/avatars/humgen-aria-01.vrm > unoptimized.vrm
 *   node scripts/rebind-aria-vrm.mjs in.vrm humgen-aria-02.vrm --correctives unoptimized.vrm
 */
import { readFileSync, writeFileSync } from 'node:fs'

// ---------------------------------------------------------------- A-pose joints (left side and centre)
const CENTRE = {
  spine: [0, 0.86674, -0.02364],
  'spine.001': [0, 1.03431, -0.00817],
  'spine.002': [0, 1.18411, -0.00526],
  'spine.003': [0, 1.32807, -0.0214],
  neck: [0, 1.50896, -0.03175],
  head: [0, 1.62168, -0.00327]
}
const LEFT = {
  shoulder: [0.0233, 1.45384, 0.04107],
  upper_arm: [0.18019, 1.42085, -0.05323],
  forearm: [0.35128, 1.22639, -0.02303],
  hand: [0.51585, 1.0981, 0.1239],
  'palm.01': [0.52604, 1.09891, 0.14864],
  'palm.02': [0.53636, 1.09372, 0.13767],
  'palm.03': [0.53545, 1.08729, 0.12705],
  'palm.04': [0.53136, 1.08058, 0.11502],
  'thumb.01': [0.50927, 1.09503, 0.15755],
  'thumb.02': [0.51595, 1.08368, 0.19529],
  'thumb.03': [0.52293, 1.06368, 0.21929],
  'f_index.01': [0.56088, 1.06429, 0.18876],
  'f_index.02': [0.58189, 1.03787, 0.21636],
  'f_index.03': [0.58322, 1.01916, 0.22881],
  'f_middle.01': [0.57014, 1.05574, 0.16947],
  'f_middle.02': [0.58846, 1.02052, 0.19538],
  'f_middle.03': [0.58849, 0.99638, 0.21099],
  'f_ring.01': [0.56486, 1.04695, 0.1499],
  'f_ring.02': [0.58179, 1.00903, 0.17158],
  'f_ring.03': [0.58382, 0.98777, 0.1832],
  'f_pinky.01': [0.55821, 1.03807, 0.13248],
  'f_pinky.02': [0.57219, 1.00492, 0.14335],
  'f_pinky.03': [0.57588, 0.98802, 0.15075],
  thigh: [0.10336, 0.953, -0.0124],
  shin: [0.15027, 0.47761, -0.02508],
  foot: [0.18721, 0.06515, -0.05515],
  toe: [0.24162, 0.0219, 0.05829]
}
/** Fingertips (the ends of the .03 bones), for the direction of the last segment. */
const LEFT_TIPS = {
  thumb: [0.53037, 1.04557, 0.24232],
  f_index: [0.58083, 0.99687, 0.24188],
  f_middle: [0.58446, 0.97372, 0.22455],
  f_ring: [0.58183, 0.96447, 0.19639],
  f_pinky: [0.57736, 0.96809, 0.16065]
}
const FINGERS = ['thumb', 'f_index', 'f_middle', 'f_ring', 'f_pinky']
/** HumGen drives cor_ShoulderSideRaise by the upper arm's local Z turn (radians) x 1.27; for this lift: */
const SIDE_RAISE_WEIGHT = 0.449

// ---------------------------------------------------------------- vectors and 3x3 matrices
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const length = (a) => Math.hypot(a[0], a[1], a[2])
const unit = (a) => scale(a, 1 / length(a))
const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1] // row major
const mulV = (m, v) => [
  m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
  m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
  m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
]
const mulM = (a, b) => {
  const out = new Array(9)
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) out[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]
  return out
}
const transpose = (m) => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]]
/** Rotation by `angle` about a unit axis. */
const axisAngle = (axis, angle) => {
  const [x, y, z] = axis
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const t = 1 - c
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]
}
/** The shortest turn that takes direction `from` onto direction `to`. */
const swing = (from, to) => {
  const a = unit(from)
  const b = unit(to)
  const axis = cross(a, b)
  const sin = length(axis)
  if (sin < 1e-9) return IDENTITY
  return axisAngle(unit(axis), Math.atan2(sin, dot(a, b)))
}
const clamp01 = (t) => Math.min(1, Math.max(0, t))

// ---------------------------------------------------------------- GLB
const readGlb = (path) => {
  const buf = readFileSync(path)
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: not a GLB`)
  const jsonLength = buf.readUInt32LE(12)
  const json = JSON.parse(buf.subarray(20, 20 + jsonLength).toString('utf8'))
  const binStart = 20 + jsonLength + 8
  return { json, bin: Buffer.from(buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLength))) }
}
const writeGlb = (path, { json, bin }) => {
  let text = Buffer.from(JSON.stringify(json), 'utf8')
  if (text.length % 4) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 0x20)])
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(12 + 8 + text.length + 8 + bin.length, 8)
  const chunk = (size, type) => {
    const h = Buffer.alloc(8)
    h.writeUInt32LE(size, 0)
    h.writeUInt32LE(type, 4)
    return h
  }
  writeFileSync(path, Buffer.concat([header, chunk(text.length, 0x4e4f534a), text, chunk(bin.length, 0x004e4942), bin]))
}

const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const COMPONENT = {
  5121: { size: 1, get: (b, o) => b.readUInt8(o), set: (b, o, v) => b.writeUInt8(v, o) },
  5123: { size: 2, get: (b, o) => b.readUInt16LE(o), set: (b, o, v) => b.writeUInt16LE(v, o) },
  5125: { size: 4, get: (b, o) => b.readUInt32LE(o), set: (b, o, v) => b.writeUInt32LE(v, o) },
  5126: { size: 4, get: (b, o) => b.readFloatLE(o), set: (b, o, v) => b.writeFloatLE(v, o) }
}
/** Where each element of a dense run lives, so it can be read and written back where it was. */
const layout = (glb, viewIndex, byteOffset, componentType, width) => {
  const view = glb.json.bufferViews[viewIndex]
  const { size, get, set } = COMPONENT[componentType]
  const start = (view.byteOffset ?? 0) + (byteOffset ?? 0)
  const stride = view.byteStride ?? size * width
  return { size, get, set, offset: (element, k) => start + element * stride + k * size }
}
const readRun = (glb, viewIndex, byteOffset, componentType, width, count) => {
  const at = layout(glb, viewIndex, byteOffset, componentType, width)
  const out = new Array(count * width)
  for (let i = 0; i < count; i++) for (let k = 0; k < width; k++) out[i * width + k] = at.get(glb.bin, at.offset(i, k))
  return out
}
/** A whole accessor as a flat array, sparse entries applied. */
const readAccessor = (glb, index) => {
  const a = glb.json.accessors[index]
  const width = WIDTH[a.type]
  const out =
    a.bufferView === undefined
      ? new Array(a.count * width).fill(0)
      : readRun(glb, a.bufferView, a.byteOffset, a.componentType, width, a.count)
  if (a.sparse) {
    const { indices, values, count } = a.sparse
    const where = readRun(glb, indices.bufferView, indices.byteOffset, indices.componentType, 1, count)
    const what = readRun(glb, values.bufferView, values.byteOffset, a.componentType, width, count)
    where.forEach((element, i) => {
      for (let k = 0; k < width; k++) out[element * width + k] = what[i * width + k]
    })
  }
  return out
}
/** The elements a float accessor stores: all of them, or only the sparse ones. */
const storedElements = (glb, a) => {
  if (!a.sparse) return { view: a.bufferView, byteOffset: a.byteOffset, elements: [...Array(a.count).keys()] }
  if (a.bufferView !== undefined) throw new Error('sparse accessor with a dense base is not handled')
  const { indices, values, count } = a.sparse
  return {
    view: values.bufferView,
    byteOffset: values.byteOffset,
    elements: readRun(glb, indices.bufferView, indices.byteOffset, indices.componentType, 1, count)
  }
}
/** Rewrite a float VEC3 accessor's stored values, `change(element, value)`, and keep its min and max right. */
const rewriteVec3 = (glb, index, change) => {
  const a = glb.json.accessors[index]
  if (a.type !== 'VEC3' || a.componentType !== 5126) throw new Error(`accessor ${index} is not float VEC3`)
  const { view, byteOffset, elements } = storedElements(glb, a)
  const at = layout(glb, view, byteOffset, 5126, 3)
  elements.forEach((element, i) => {
    const value = [0, 1, 2].map((k) => glb.bin.readFloatLE(at.offset(i, k)))
    change(element, value).forEach((v, k) => glb.bin.writeFloatLE(v, at.offset(i, k)))
  })
  if (a.min || a.max) {
    const all = readAccessor(glb, index)
    const column = (k) => all.filter((_, i) => i % 3 === k)
    a.min = [0, 1, 2].map((k) => column(k).reduce((m, v) => Math.min(m, v), Infinity))
    a.max = [0, 1, 2].map((k) => column(k).reduce((m, v) => Math.max(m, v), -Infinity))
  }
}

/**
 * Blender's glTF exporter gives a vertex with no weights to a "neutral_bone" it adds at the origin. No clip
 * moves that bone, so such a vertex stays where it was while the body moves: on Aria, two vertices on the
 * crown, drawn as a spike above her head. Give them their neighbours' weights.
 */
const rebindStrayVertices = (glb, mesh, skin) => {
  const neutral = skin.joints.findIndex((node) => glb.json.nodes[node].name === 'neutral_bone')
  if (neutral < 0) return
  for (const primitive of mesh.primitives) {
    const { JOINTS_0, WEIGHTS_0 } = primitive.attributes
    const joint = readAccessor(glb, JOINTS_0)
    const weight = readAccessor(glb, WEIGHTS_0)
    const triangles = readAccessor(glb, primitive.indices)
    const stray = new Set()
    weight.forEach((w, i) => w > 0 && joint[i] === neutral && stray.add(Math.floor(i / 4)))
    const write = (accessorIndex, vertex, values) => {
      const a = glb.json.accessors[accessorIndex]
      const at = layout(glb, a.bufferView, a.byteOffset, a.componentType, 4)
      values.forEach((v, k) => at.set(glb.bin, at.offset(vertex, k), v))
    }
    for (const v of stray) {
      const ring = new Set()
      for (let t = 0; t < triangles.length; t += 3) {
        const corners = triangles.slice(t, t + 3)
        if (corners.includes(v)) corners.forEach((u) => stray.has(u) || ring.add(u))
      }
      const sum = new Map()
      for (const u of ring) {
        for (let k = u * 4; k < u * 4 + 4; k++) if (weight[k] > 0) sum.set(joint[k], (sum.get(joint[k]) ?? 0) + weight[k])
      }
      const largest = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4)
      const total = largest.reduce((t, [, w]) => t + w, 0)
      if (!total) throw new Error(`${mesh.name} vertex ${v}: no weighted neighbour to copy from`)
      while (largest.length < 4) largest.push([0, 0])
      write(JOINTS_0, v, largest.map(([j]) => j))
      write(WEIGHTS_0, v, largest.map(([, w]) => w / total))
    }
    if (stray.size) console.log(`  ${mesh.name}: ${stray.size} unweighted vertices given their neighbours' weights`)
  }
}

/** A mesh's one primitive as it is drawn: base positions plus the morphs that are on by default. */
const drawnPositions = (glb, mesh) => {
  if (mesh.primitives.length !== 1) throw new Error(`${mesh.name}: expected one primitive`)
  const [primitive] = mesh.primitives
  const positions = readAccessor(glb, primitive.attributes.POSITION)
  ;(mesh.weights ?? []).forEach((w, t) => {
    if (w) readAccessor(glb, primitive.targets[t].POSITION).forEach((v, i) => (positions[i] += w * v))
  })
  return positions
}

/**
 * The dress came with weights that jump by up to 0.7 between vertices a few millimetres apart at the armpit,
 * which a re-pose pulls 5 cm apart (spikes on the shoulders). Above the waist, average each vertex's weights
 * with its neighbours' along the cloth, SMOOTH_PASSES times. (There is no skin underneath to copy from: the
 * export left out the body the dress covers.)
 */
const SMOOTH_ABOVE = 1.15
const SMOOTH_PASSES = 12
const smoothWeights = (glb, mesh) => {
  const [primitive] = mesh.primitives
  const { JOINTS_0, WEIGHTS_0 } = primitive.attributes
  const positions = drawnPositions(glb, mesh)
  const joint = readAccessor(glb, JOINTS_0)
  const weight = readAccessor(glb, WEIGHTS_0)
  const triangles = readAccessor(glb, primitive.indices)
  const count = weight.length / 4

  // Vertices split along texture seams are one point of cloth.
  const points = new Map()
  const pointOf = []
  for (let v = 0; v < count; v++) {
    const key = positions.slice(v * 3, v * 3 + 3).map((x) => Math.round(x * 1e4)).join()
    if (!points.has(key)) points.set(key, points.size)
    pointOf.push(points.get(key))
  }
  const height = new Array(points.size)
  const next = Array.from({ length: points.size }, () => new Set())
  let weights = Array.from({ length: points.size }, () => new Map())
  for (let v = 0; v < count; v++) {
    const point = pointOf[v]
    height[point] = positions[v * 3 + 1]
    for (let k = v * 4; k < v * 4 + 4; k++) {
      if (weight[k] > 0) weights[point].set(joint[k], (weights[point].get(joint[k]) ?? 0) + weight[k])
    }
  }
  weights = weights.map((map) => {
    const total = [...map.values()].reduce((a, b) => a + b)
    return new Map([...map].map(([j, w]) => [j, w / total]))
  })
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = triangles.slice(t, t + 3).map((v) => pointOf[v])
    for (const a of corners) for (const b of corners) if (a !== b) next[a].add(b)
  }
  for (let pass = 0; pass < SMOOTH_PASSES; pass++) {
    weights = weights.map((own, point) => {
      if (height[point] < SMOOTH_ABOVE || !next[point].size) return own
      const sum = new Map()
      const take = (from, share) => from.forEach((w, j) => sum.set(j, (sum.get(j) ?? 0) + share * w))
      take(own, 0.5)
      next[point].forEach((u) => take(weights[u], 0.5 / next[point].size))
      return sum
    })
  }

  const writer = (accessorIndex) => {
    const a = glb.json.accessors[accessorIndex]
    const at = layout(glb, a.bufferView, a.byteOffset, a.componentType, 4)
    return (vertex, values) => values.forEach((v, k) => at.set(glb.bin, at.offset(vertex, k), v))
  }
  const writeJoints = writer(JOINTS_0)
  const writeWeights = writer(WEIGHTS_0)
  let changed = 0
  for (let v = 0; v < count; v++) {
    if (positions[v * 3 + 1] < SMOOTH_ABOVE) continue
    const largest = [...weights[pointOf[v]]].sort((a, b) => b[1] - a[1]).slice(0, 4)
    const total = largest.reduce((t, [, w]) => t + w, 0)
    while (largest.length < 4) largest.push([0, 0])
    writeJoints(v, largest.map(([j]) => j))
    writeWeights(v, largest.map(([, w]) => w / total))
    changed++
  }
  console.log(`  ${mesh.name}: weights smoothed on ${changed} vertices`)
}

// ---------------------------------------------------------------- nodes
const quatToMatrix = ([x, y, z, w]) => [
  1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
  2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
  2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)
]
/** World rotation and position of every node. Scales are 1 in this file, which is checked. */
const worldTransforms = (nodes, parent) => {
  const world = new Array(nodes.length)
  const resolve = (i) => {
    if (world[i]) return world[i]
    const n = nodes[i]
    if (n.matrix || (n.scale && n.scale.some((s) => Math.abs(s - 1) > 1e-5))) throw new Error(`node ${n.name} is scaled`)
    const r = quatToMatrix(n.rotation ?? [0, 0, 0, 1])
    const t = n.translation ?? [0, 0, 0]
    const up = parent.has(i) ? resolve(parent.get(i)) : { r: IDENTITY, p: [0, 0, 0] }
    world[i] = { r: mulM(up.r, r), p: add(up.p, mulV(up.r, t)) }
    return world[i]
  }
  nodes.forEach((_, i) => resolve(i))
  return world
}

// ---------------------------------------------------------------- the new pose
/**
 * For each bone that has to move, how its part of the mesh goes from the A-pose to the T-pose: a turn `r`
 * about the joint `from`, which lands at `to`, and for the forearm and shin a twist that grows along the
 * bone. Bones that are not listed stay with their parent.
 */
const buildPose = () => {
  const joints = new Map(Object.entries(CENTRE).map(([name, p]) => [name, { from: p, r: IDENTITY, to: p }]))
  const report = {}
  for (const [suffix, side] of [['.L', 1], ['.R', -1]]) {
    const mirror = ([x, y, z]) => [side * x, y, z]
    const A = Object.fromEntries(Object.entries(LEFT).map(([name, p]) => [name, mirror(p)]))
    const tips = Object.fromEntries(Object.entries(LEFT_TIPS).map(([name, p]) => [name, mirror(p)]))
    const out = [side, 0, 0]
    const down = [0, -1, 0]
    const set = (name, joint) => joints.set(name + suffix, joint)
    const move = (joint, p) => {
      const q = add(joint.to, mulV(joint.r, sub(p, joint.from)))
      return joint.twist ? joint.twist.apply(q) : q
    }

    // The collarbone stays as modelled: a T-pose needs level arms, not level collarbones.
    const shoulder = { from: A.shoulder, r: IDENTITY, to: A.shoulder }
    set('shoulder', shoulder)

    // Arm: level, elbow and wrist straight.
    const upper = { from: A.upper_arm, r: swing(sub(A.forearm, A.upper_arm), out), to: A.upper_arm }
    const forearm = { from: A.forearm, r: mulM(swing(mulV(upper.r, sub(A.hand, A.forearm)), out), upper.r), to: move(upper, A.forearm) }
    set('upper_arm', upper)
    set('forearm', forearm)

    // Hand: along the arm, then turned about it until the knuckles run front to back (palm down).
    const knuckles = ['f_index.01', 'f_middle.01', 'f_ring.01', 'f_pinky.01'].map((k) => A[k])
    const axis = sub(scale(knuckles.reduce(add), 1 / knuckles.length), A.hand)
    const across = sub(A['f_index.01'], A['f_pinky.01'])
    const spread = sub(across, scale(unit(axis), dot(across, unit(axis))))
    const level = mulM(swing(mulV(forearm.r, axis), out), forearm.r)
    const turned = mulV(level, spread)
    const pronation = Math.atan2(turned[1], turned[2]) // brings `turned` round to +Z about +X
    const roll = (angle) => axisAngle([1, 0, 0], angle)
    const wrist = move(forearm, A.hand)
    const hand = { from: A.hand, r: mulM(roll(pronation), level), to: wrist }

    // The forearm takes that turn gradually from elbow to wrist, as radius and ulna do.
    const forearmLength = length(sub(A.hand, A.forearm))
    const elbow = forearm.to
    const alongArm = (q) => clamp01((side * (q[0] - elbow[0])) / forearmLength)
    forearm.twist = {
      matrix: (q) => roll(pronation * alongArm(q)),
      apply: (q) => add(elbow, mulV(roll(pronation * alongArm(q)), sub(q, elbow)))
    }
    set('hand', hand)
    for (const palm of ['palm.01', 'palm.02', 'palm.03', 'palm.04']) set(palm, hand)

    // Fingers: straight and level, each keeping its own fan; the thumb 40 degrees forward of the arm.
    for (const finger of FINGERS) {
      const chain = [1, 2, 3].map((i) => A[`${finger}.0${i}`])
      const ends = [chain[1], chain[2], tips[finger]]
      const first = mulV(hand.r, sub(ends[0], chain[0]))
      const target = finger === 'thumb' ? [side * Math.cos(0.7), 0, Math.sin(0.7)] : [first[0], 0, first[2]]
      let previous = hand
      chain.forEach((from, i) => {
        const r = mulM(swing(mulV(previous.r, sub(ends[i], from)), target), previous.r)
        const joint = { from, r, to: move(previous, from) }
        set(`${finger}.0${i + 1}`, joint)
        previous = joint
      })
    }

    // Legs: vertical. Feet: flat as modelled, toes forward; the shin takes the turn gradually.
    const thigh = { from: A.thigh, r: swing(sub(A.shin, A.thigh), down), to: A.thigh }
    const shin = { from: A.shin, r: mulM(swing(mulV(thigh.r, sub(A.foot, A.shin)), down), thigh.r), to: move(thigh, A.shin) }
    const toeDirection = sub(A.toe, A.foot)
    const toeOut = Math.atan2(toeDirection[0], toeDirection[2])
    const yaw = (angle) => axisAngle([0, 1, 0], angle)
    const knee = shin.to
    const ankle = move(shin, A.foot)
    const shinLength = length(sub(A.foot, A.shin))
    const downShin = (q) => clamp01((knee[1] - q[1]) / shinLength)
    shin.twist = {
      matrix: (q) => yaw(-toeOut * downShin(q)),
      apply: (q) => add(knee, mulV(yaw(-toeOut * downShin(q)), sub(q, knee)))
    }
    const foot = { from: A.foot, r: yaw(-toeOut), to: ankle }
    set('thigh', thigh)
    set('shin', shin)
    set('foot', foot)
    set('toe', { from: A.toe, r: foot.r, to: move(foot, A.toe) })

    const degrees = (v) => Math.round((v * 180 * 10) / Math.PI) / 10
    const angle = (a, b) => degrees(Math.acos(Math.min(1, dot(unit(a), unit(b)))))
    report[suffix] = {
      armRaise: angle(sub(A.forearm, A.upper_arm), out),
      elbow: angle(mulV(upper.r, sub(A.hand, A.forearm)), out),
      pronation: degrees(pronation),
      legs: angle(sub(A.shin, A.thigh), down),
      toeOut: degrees(toeOut)
    }
  }
  return { joints, report }
}

// ---------------------------------------------------------------- main
const args = process.argv.slice(2)
const correctivesAt = args.indexOf('--correctives')
const correctivesPath = correctivesAt >= 0 ? args.splice(correctivesAt, 2)[1] : undefined
const [input, output] = args
if (!input || !output) {
  console.error('usage: node scripts/rebind-aria-vrm.mjs <in.vrm> <out.vrm> [--correctives <unoptimized.vrm>]')
  process.exit(2)
}

const glb = readGlb(input)
const older = correctivesPath ? readGlb(correctivesPath) : undefined
const { nodes, meshes, skins, scenes } = glb.json
const parent = new Map()
nodes.forEach((n, i) => (n.children ?? []).forEach((c) => parent.set(c, i)))
const before = worldTransforms(nodes, parent)
const byName = new Map(nodes.map((n, i) => [n.name, i]))

// Refuse a file that does not have this defect: running twice would pose the arms twice.
{
  const hand = before[byName.get('hand.L')].p
  if (Math.abs(hand[1] - 1.389) > 0.002 || Math.abs(hand[0] - 0.706) > 0.002) {
    throw new Error(`${input}: hand.L rests at ${hand.map((v) => v.toFixed(3))}; this is not the A-pose-mesh, T-pose-skeleton export`)
  }
}

const { joints, report } = buildPose()
console.log('turns (degrees):', JSON.stringify(report))

/** The pose of a node: its own, or the nearest listed ancestor's. */
const poseOf = (i) => {
  for (let n = i; n !== undefined; n = parent.get(n)) {
    const joint = joints.get(nodes[n].name)
    if (joint) return joint
  }
  return { from: [0, 0, 0], r: IDENTITY, to: [0, 0, 0] }
}

// 1. Weights, while every mesh is still in the A-pose.
const skinnedNode = (prefix) => {
  const node = nodes.find((n) => n.skin !== undefined && n.name.startsWith(prefix))
  if (!node) throw new Error(`no skinned node ${prefix}`)
  return node
}
const bodyNode = skinnedNode('HG_Body')
const dressNode = skinnedNode('HG_Dress')
rebindStrayVertices(glb, meshes[bodyNode.mesh], skins[bodyNode.skin])
smoothWeights(glb, meshes[dressNode.mesh])

// The skirt hangs round both legs and was modelled that way, so straightening the legs does not move it:
// following them would drag its two halves across each other.
const onLeg = (i) => {
  for (let n = i; n !== undefined; n = parent.get(n)) if (nodes[n].name.startsWith('thigh.')) return true
  return false
}
const still = { from: [0, 0, 0], r: IDENTITY, to: [0, 0, 0] }

// 2. Skinned vertices, normals and morph deltas.
const skinnedMeshes = new Set()
for (const node of nodes) {
  if (node.skin === undefined || node.mesh === undefined) continue
  if (skinnedMeshes.has(node.mesh)) throw new Error('a skinned mesh is used twice')
  skinnedMeshes.add(node.mesh)
  const mesh = meshes[node.mesh]
  const jointPose = skins[node.skin].joints.map((i) => (node === dressNode && onLeg(i) ? still : poseOf(i)))

  mesh.primitives.forEach((primitive, primitiveIndex) => {
    const { POSITION, NORMAL, JOINTS_0, WEIGHTS_0 } = primitive.attributes
    const positions = readAccessor(glb, POSITION)
    const normals = readAccessor(glb, NORMAL)
    const jointIndex = readAccessor(glb, JOINTS_0)
    const weights = readAccessor(glb, WEIGHTS_0)
    const count = positions.length / 3

    // Pose correctives, added in the A-pose, before skinning.
    const corrected = positions.slice()
    const correctedNormals = normals.slice()
    if (older) {
      const olderMesh = older.json.meshes[node.mesh]
      const olderPrimitive = olderMesh.primitives[primitiveIndex]
      const olderPositions = readAccessor(older, olderPrimitive.attributes.POSITION)
      if (olderPositions.length !== positions.length || olderPositions.some((v, i) => v !== positions[i])) {
        throw new Error(`${correctivesPath}: base vertices of ${mesh.name} differ`)
      }
      for (const [side, name] of ['cor_ShoulderSideRaise_Lt', 'cor_ShoulderSideRaise_Rt'].entries()) {
        const target = (olderMesh.extras?.targetNames ?? []).indexOf(name)
        if (target < 0) continue
        const delta = readAccessor(older, olderPrimitive.targets[target].POSITION)
        delta.forEach((v, i) => (corrected[i] += SIDE_RAISE_WEIGHT * v))
        const normalDelta = olderPrimitive.targets[target].NORMAL
        if (normalDelta !== undefined) readAccessor(older, normalDelta).forEach((v, i) => (correctedNormals[i] += SIDE_RAISE_WEIGHT * v))
        console.log(`  ${mesh.name}: ${name} at ${SIDE_RAISE_WEIGHT} (${side ? 'right' : 'left'})`)
      }
    }

    // Linear blend skinning, as the runtime does it, from the A-pose to the T-pose.
    const linear = new Array(count)
    const posed = new Array(count)
    const posedNormals = new Array(count)
    let moved = 0
    for (let v = 0; v < count; v++) {
      const p = corrected.slice(v * 3, v * 3 + 3)
      const sum = [0, 0, 0]
      const matrix = new Array(9).fill(0)
      let total = 0
      for (let k = 0; k < 4; k++) {
        const w = weights[v * 4 + k]
        if (!w) continue
        total += w
        const joint = jointPose[jointIndex[v * 4 + k]]
        const turned = add(joint.to, mulV(joint.r, sub(p, joint.from)))
        const q = joint.twist ? joint.twist.apply(turned) : turned
        const r = joint.twist ? mulM(joint.twist.matrix(turned), joint.r) : joint.r
        for (let i = 0; i < 3; i++) sum[i] += w * q[i]
        for (let i = 0; i < 9; i++) matrix[i] += w * r[i]
      }
      if (Math.abs(total - 1) > 1e-3) throw new Error(`${mesh.name} vertex ${v}: weights sum to ${total}`)
      linear[v] = matrix.map((m) => m / total)
      posed[v] = scale(sum, 1 / total)
      posedNormals[v] = unit(mulV(linear[v], unit(correctedNormals.slice(v * 3, v * 3 + 3))))
      if (length(sub(posed[v], positions.slice(v * 3, v * 3 + 3))) < 1e-6) posed[v] = positions.slice(v * 3, v * 3 + 3)
      else moved++
    }
    // A vertex whose joints did not turn keeps its bytes exactly.
    const unmoved = linear.map((m, v) => posed[v].every((x, i) => x === positions[v * 3 + i]) && m.every((x, i) => Math.abs(x - IDENTITY[i]) < 1e-9))

    rewriteVec3(glb, POSITION, (v, value) => (unmoved[v] ? value : posed[v]))
    rewriteVec3(glb, NORMAL, (v, value) => (unmoved[v] ? value : posedNormals[v]))
    for (const target of primitive.targets ?? []) {
      for (const accessor of Object.values(target)) {
        rewriteVec3(glb, accessor, (v, value) => (unmoved[v] ? value : mulV(linear[v], value)))
      }
    }
    console.log(`  ${mesh.name}: ${moved} of ${count} vertices moved`)
  })
}

// 3. Joints into the mesh: a listed joint goes to its pose's landing point.
//
// The arm bones also get new axes, half a turn about vertical (the pose and positions are the same either way).
// They were chosen for the small turns the app then added to the arm bones about their own axes while idle,
// which on the exported axes left her hands inside the skirt. These are the axes the VRM 0.x avatars have once
// the app has turned them to face the camera, so the same turns moved her arms outward, as they did Erik's.
const ARM_AXES = [-1, 0, 0, 0, 1, 0, 0, 0, -1]
const onArm = (i) => {
  for (let n = i; n !== undefined; n = parent.get(n)) if (nodes[n].name.startsWith('shoulder.')) return true
  return false
}
const after = new Array(nodes.length)
const isJoint = new Set(skins.flatMap((s) => s.joints))
const place = (i) => {
  const n = nodes[i]
  const up = parent.has(i) ? after[parent.get(i)] : { r: IDENTITY, p: [0, 0, 0] }
  const joint = isJoint.has(i) ? joints.get(n.name) : undefined
  if (isJoint.has(i) && onArm(i)) {
    // Its own turn against its parent is nothing, or (for the collarbone) that half turn.
    const local = mulM(transpose(up.r), ARM_AXES)
    const unturned = local.every((x, k) => Math.abs(x - IDENTITY[k]) < 1e-5)
    if (!unturned && !local.every((x, k) => Math.abs(x - ARM_AXES[k]) < 1e-5)) throw new Error(`${n.name}: unexpected parent axes`)
    if (unturned) delete n.rotation
    else n.rotation = [0, 1, 0, 0]
  }
  let translation = n.translation ?? [0, 0, 0]
  // Joints with a known place move there. Meshes hung on a bone (eyes, teeth, hair) stay where they are:
  // they already sit on the head, and the head vertices have not moved.
  const target = joint ? joint.to : n.mesh !== undefined && parent.has(i) && isJoint.has(parent.get(i)) ? before[i].p : undefined
  if (target) {
    translation = mulV(transpose(up.r), sub(target, up.p))
    n.translation = translation
  }
  after[i] = { r: mulM(up.r, quatToMatrix(n.rotation ?? [0, 0, 0, 1])), p: add(up.p, mulV(up.r, translation)) }
  for (const child of n.children ?? []) place(child)
}
for (const root of scenes[glb.json.scene ?? 0].nodes) place(root)

// 4. Inverse bind matrices from the new rest.
for (const skin of skins) {
  const a = glb.json.accessors[skin.inverseBindMatrices]
  const at = layout(glb, a.bufferView, a.byteOffset, 5126, 16)
  skin.joints.forEach((node, j) => {
    const { r, p } = after[node]
    const rt = transpose(r)
    const t = scale(mulV(rt, p), -1)
    // column major
    const m = [rt[0], rt[3], rt[6], 0, rt[1], rt[4], rt[7], 0, rt[2], rt[5], rt[8], 0, t[0], t[1], t[2], 1]
    m.forEach((v, k) => glb.bin.writeFloatLE(v, at.offset(j, k)))
  })
}

writeGlb(output, glb)
const size = readFileSync(output).length
console.log(`wrote ${output}: ${(size / 1048576).toFixed(2)} MiB ${size <= 25 * 1048576 ? '(under 25 MiB)' : '(OVER 25 MiB)'}`)
