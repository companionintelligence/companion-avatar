#!/usr/bin/env node
/**
 * Makes the Companion avatars, one file for each colour of hoodie, from the figure that Companion Unity builds
 * (Tools~/avatar/build_ci_companion.py there).
 *
 *   node scripts/avatars/companion.mjs <CI_Companion.glb>
 *
 * The figure's eyes are discs laid on the front of its head, and nothing in its skeleton is called an eye. The app
 * needs eyes under the head to tell which way a figure faces, and turns them to look at the visitor, so this gives it
 * two that move its irises.
 */
import { fileURLToPath } from 'node:url'

import { readGlb, writeGlb, writeVariant } from './glb.mjs'

/** The clips for figures with this skeleton hold the hips 1.03 m up. Its own are at 0.88, so it stood on air. */
const SIZE = 1.17
/** How far behind its iris an eye turns, metres. */
const LEVER = 0.04
/** How much of that turn the iris follows: 3 mm at the 35 degrees an eye may turn, which keeps it inside the white. */
const FOLLOW = 0.13
/** How far an iris stands off its white, metres, so that no edge of it sinks in when it turns. */
const LIFT = 0.0016

/** What changes from one to the next, in sRGB. A white shoe any brighter than this one glows. */
const shoes = { ShoeUpper: '#d9dbd6' }
const COLOURS = {
  teal: shoes,
  coral: {
    ...shoes,
    Hoodie: '#cf5b45',
    HoodieTrim: '#a4402f',
    ShoeSole: '#a4402f',
    Accent: '#ffd79a',
    Pants: '#33364a',
    IrisOuter: '#5a3a1e',
    IrisInner: '#a8703a'
  },
  violet: {
    ...shoes,
    Hoodie: '#6d55ab',
    HoodieTrim: '#4f3c82',
    ShoeSole: '#4f3c82',
    Accent: '#f0b4de',
    Pants: '#2b2f3b',
    IrisOuter: '#3c4a63',
    IrisInner: '#7f95b8'
  },
  amber: {
    ...shoes,
    Hoodie: '#d99a2b',
    HoodieTrim: '#ab7413',
    ShoeSole: '#ab7413',
    Accent: '#fff3d6',
    Pants: '#3a4a4d',
    IrisOuter: '#3f5a2c',
    IrisInner: '#86a558'
  }
}

const [source] = process.argv.slice(2)
if (!source) throw new Error('Say where the figure is: node scripts/avatars/companion.mjs <CI_Companion.glb>')
const { gltf, bin } = readGlb(source)
const views = gltf.bufferViews.map(({ byteOffset, byteLength }) =>
  Uint8Array.from(bin.subarray(byteOffset, byteOffset + byteLength))
)
const node = (name) => gltf.nodes.find((each) => each.name === name)

/** An accessor's numbers, straight from the file's bytes: changing them changes the model. */
const numbers = (index) => {
  const { bufferView, byteOffset = 0, componentType, count, type } = gltf.accessors[index]
  const Type = { 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }[componentType]
  const width = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }[type]
  return new Type(views[bufferView].buffer, byteOffset, count * width)
}

const face = gltf.meshes.find((mesh) => mesh.name === 'Face')
const attributes = face.primitives[0].attributes
const position = numbers(attributes.POSITION)
const normal = numbers(attributes.NORMAL)
const at = (list, vertex) => [...list.subarray(vertex * 3, vertex * 3 + 3)]
const mean = (points) =>
  [0, 1, 2].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length)

const trianglesIn = (material) => {
  const colour = gltf.materials.findIndex(({ name }) => name === material)
  return numbers(face.primitives.find((primitive) => primitive.material === colour).indices)
}

/** The separate discs and strips in one colour of the face, each as its vertices. */
function pieces(material) {
  const triangles = trianglesIn(material)
  const pieceOf = new Map()
  for (let i = 0; i < triangles.length; i += 3) {
    const corners = triangles.subarray(i, i + 3)
    const piece = new Set(corners)
    for (const corner of corners) for (const vertex of pieceOf.get(corner) ?? []) piece.add(vertex)
    for (const vertex of piece) pieceOf.set(vertex, piece)
  }
  return [...new Set(pieceOf.values())].map((piece) => [...piece])
}

/** Parts of each disc were laid face down. All of them are seen from the front, so all of them should face it. */
function faceForward(material) {
  const triangles = trianglesIn(material)
  for (let i = 0; i < triangles.length; i += 3) {
    const [a, b, c] = triangles.subarray(i, i + 3)
    const [[ax, ay], [bx, by], [cx, cy]] = [a, b, c].map((vertex) => at(position, vertex))
    if ((bx - ax) * (cy - ay) < (by - ay) * (cx - ax)) triangles.set([a, c, b], i)
  }
  for (const vertex of new Set(triangles)) {
    if (normal[vertex * 3 + 2] < 0) for (const axis of [0, 1, 2]) normal[vertex * 3 + axis] *= -1
  }
}

const eyeColours = ['EyeWhite', 'EyeDark', 'IrisOuter', 'IrisInner']
eyeColours.forEach(faceForward)

/** Everything drawn on the white of an eye: the two rings of the iris, the pupil and the glint, but not the lashes. */
const irises = eyeColours.flatMap(pieces).filter((piece) => {
  const xs = piece.map((vertex) => at(position, vertex)[0])
  return Math.max(...xs) - Math.min(...xs) < 0.024
})

const [skin] = gltf.skins
const headJoint = skin.joints.indexOf(gltf.nodes.indexOf(node('Head')))
const inverses = gltf.accessors[skin.inverseBindMatrices]
const headInverse = numbers(skin.inverseBindMatrices).slice(headJoint * 16, headJoint * 16 + 16)

for (const [name, side] of [
  ['LeftEye', 1],
  ['RightEye', -1]
]) {
  const vertices = irises.flat().filter((vertex) => at(position, vertex)[0] * side > 0)
  const middle = mean(vertices.map((vertex) => at(position, vertex)))
  const out = mean(vertices.map((vertex) => at(normal, vertex)))
  // Straight behind the iris, as the face curves there. The head is upright at rest, so its axes are the model's.
  const pivot = middle.map((value, axis) => value - out[axis] * LEVER)
  const translation = pivot.map((value, axis) => value + headInverse[12 + axis])

  const eye = gltf.nodes.push({ name, translation }) - 1
  node('Head').children.push(eye)
  const joint = skin.joints.push(eye) - 1
  const inverse = headInverse.slice()
  for (const axis of [0, 1, 2]) inverse[12 + axis] -= translation[axis]
  views[inverses.bufferView] = Uint8Array.from([
    ...views[inverses.bufferView],
    ...new Uint8Array(inverse.buffer)
  ])
  inverses.count += 1

  for (const vertex of vertices) {
    for (const axis of [0, 1, 2]) position[vertex * 3 + axis] += normal[vertex * 3 + axis] * LIFT
    numbers(attributes.JOINTS_0).set([headJoint, joint, 0, 0], vertex * 4)
    numbers(attributes.WEIGHTS_0).set([1 - FOLLOW, FOLLOW, 0, 0], vertex * 4)
  }
}

/** Keeps each vertex's three or four numbers in one byte each, which is a quarter of the size and looks the same. */
function toBytes(index, Type, componentType, most) {
  const accessor = gltf.accessors[index]
  const from = numbers(index)
  const width = from.length / accessor.count
  const bytes = new Type(accessor.count * 4)
  from.forEach((value, i) => (bytes[Math.floor(i / width) * 4 + (i % width)] = Math.round(value * most)))
  Object.assign(accessor, { componentType, normalized: true })
  Object.assign(gltf.bufferViews[accessor.bufferView], { byteStride: 4 })
  views[accessor.bufferView] = new Uint8Array(bytes.buffer)
  return bytes
}
for (const { primitives } of gltf.meshes) {
  const { NORMAL, WEIGHTS_0 } = primitives[0].attributes
  toBytes(NORMAL, Int8Array, 5120, 127)
  const weights = toBytes(WEIGHTS_0, Uint8Array, 5121, 255)
  // The first weight is the largest, and takes what rounding left over: they have to add up to one.
  for (let i = 0; i < weights.length; i += 4)
    weights[i] = 255 - weights[i + 1] - weights[i + 2] - weights[i + 3]
}
gltf.extensionsUsed = gltf.extensionsRequired = ['KHR_mesh_quantization']

node('Armature').scale = [SIZE, SIZE, SIZE]

let end = 0
views.forEach(({ length }, i) => {
  Object.assign(gltf.bufferViews[i], { byteOffset: end, byteLength: length })
  end = Math.ceil((end + length) / 4) * 4
})
const bytes = Buffer.alloc(end)
views.forEach((view, i) => bytes.set(view, gltf.bufferViews[i].byteOffset))
gltf.buffers = [{ byteLength: end }]

const linear = (hex) =>
  [1, 3, 5].map((i) => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })

const inColour = (clothes) =>
  gltf.materials.map(({ name, pbrMetallicRoughness }) => {
    const surface = { ...pbrMetallicRoughness }
    if (clothes[name]) surface.baseColorFactor = [...linear(clothes[name]), 1]
    // Lamps turned the glossy discs white. The glint that is drawn on each eye is all the shine it needs.
    if (eyeColours.includes(name)) surface.roughnessFactor = 0.9
    // Not double-sided, as they were: every part is closed, and drawing its back shades the front with false shadows.
    return { name, pbrMetallicRoughness: surface }
  })

const file = (colour) =>
  fileURLToPath(new URL(`../../assets/avatars/ci-companion-${colour}-01.glb`, import.meta.url))
const [[first, clothes], ...others] = Object.entries(COLOURS)
writeGlb(file(first), { ...gltf, materials: inColour(clothes) }, bytes)
const base = readGlb(file(first))
for (const [colour, clothes] of others) writeVariant(file(colour), base, { materials: inColour(clothes) })
