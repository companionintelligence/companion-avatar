#!/usr/bin/env node
/**
 * hologram-points.mjs: makes the points of light the Hologram avatar is drawn with, from a Rocketbox woman.
 *
 *   node scripts/hologram-points.mjs <Female_Adult_NN.hd.glb> <hologram-NN.bin>
 */
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { readGlb } from './avatar-mesh.mjs'
import { sharp } from './sharp.mjs'

const [modelPath, outPath] = process.argv.slice(2)
if (!outPath) {
  console.error('usage: node scripts/hologram-points.mjs <Female_Adult_NN.hd.glb> <hologram-NN.bin>')
  process.exit(1)
}

const core = createRequire(new URL('../packages/core/package.json', import.meta.url))
const THREE = core('three')
const { MeshBVH } = createRequire(core.resolve('@react-three/drei'))('three-mesh-bvh')
const { MeshoptSimplifier } = createRequire(core.resolve('@types/three/package.json'))('meshoptimizer')
await MeshoptSimplifier.ready

const { smoothstep, lerp, clamp } = THREE.MathUtils

const COUNT = 14500
const CANDIDATES = 120000
const STRANDS = 420
const NODES = 18
const VEIL_TRIANGLES = 1500

/** The face shapes a point carries, each made from the model's own blend shapes. */
const SHAPES = {
  open: { AK_25_JawOpen: 1 },
  wide: { AK_46_MouthStretchLeft: 0.6, AK_47_MouthStretchRight: 0.6, AK_44_MouthSmileLeft: 0.35, AK_45_MouthSmileRight: 0.35 },
  round: { AK_38_MouthPucker: 1 },
  blink: { AK_09_EyeBlinkLeft: 1, AK_10_EyeBlinkRight: 1 },
  brows: { AK_03_BrowInnerUp: 1, AK_04_BrowOuterUpLeft: 1, AK_05_BrowOuterUpRight: 1 },
  smile: { AK_44_MouthSmileLeft: 1, AK_45_MouthSmileRight: 1, AK_07_CheekSquintLeft: 0.6, AK_08_CheekSquintRight: 0.6 }
}

// ---- Reading the model ---------------------------------------------------------------------------------------------

const { json, views, ...model } = readGlb(modelPath)
/** An accessor's values. In 32 bits: the choice of points hangs on the last digit, and the file that ships was made so. */
const read = (index) => Float32Array.from(model.read(index))

const nodes = json.nodes.map(({ translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1], name }) => {
  const node = new THREE.Object3D()
  node.name = name
  node.position.fromArray(translation)
  node.quaternion.fromArray(rotation)
  node.scale.fromArray(scale)
  return node
})
json.nodes.forEach(({ children = [] }, i) => children.forEach((child) => nodes[i].add(nodes[child])))
nodes.filter((node) => !node.parent).forEach((node) => node.updateMatrixWorld(true))
const boneAt = (name) => new THREE.Vector3().setFromMatrixPosition(nodes.find((node) => node.name === `Bip01 ${name}`).matrixWorld)

/** All places are measured from the point between her eyes, level with them and above her spine. */
const EYE_LEVEL = boneAt('LEye').y
const bone = (name) => boneAt(name).setY(boneAt(name).y - EYE_LEVEL)

async function picture(material) {
  const texture = json.textures[material.pbrMetallicRoughness.baseColorTexture.index]
  const image = json.images[texture.extensions?.EXT_texture_webp?.source ?? texture.source]
  const { data, info } = await sharp(Buffer.from(views[image.bufferView])).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return (u, v) => {
    const x = clamp(Math.floor(u * info.width), 0, info.width - 1)
    const y = clamp(Math.floor(v * info.height), 0, info.height - 1)
    const at = 3 * (y * info.width + x)
    return (0.3 * data[at] + 0.59 * data[at + 1] + 0.11 * data[at + 2]) / 255
  }
}

/** One of the model's meshes in metres, standing as the skeleton does at rest. */
async function part(suffix) {
  const meshIndex = json.meshes.findIndex(({ primitives }) => json.materials[primitives[0].material].name.endsWith(suffix))
  const { primitives, extras } = json.meshes[meshIndex]
  const primitive = primitives.find(({ material }) => json.materials[material].name.endsWith(suffix))
  const skin = json.skins[json.nodes.find((node) => node.mesh === meshIndex).skin]
  const bind = new THREE.Matrix4().makeTranslation(0, -EYE_LEVEL, 0)
    .multiply(nodes[skin.joints[0]].matrixWorld)
    .multiply(new THREE.Matrix4().fromArray(read(skin.inverseBindMatrices)))
  const place = (values, w) => {
    const v = new THREE.Vector4()
    const out = new Float32Array(values.length)
    for (let i = 0; i < values.length; i += 3) {
      v.set(values[i], values[i + 1], values[i + 2], w).applyMatrix4(bind)
      out.set([v.x, v.y, v.z], i)
    }
    return out
  }
  const position = place(read(primitive.attributes.POSITION), 1)
  const shapes = Object.values(SHAPES).map((recipe) => {
    const total = new Float32Array(position.length)
    if (!primitive.targets) return total
    for (const [name, weight] of Object.entries(recipe)) {
      const delta = place(read(primitive.targets[extras.targetNames.indexOf(name)].POSITION), 0)
      total.forEach((_, i) => (total[i] += weight * delta[i]))
    }
    return total
  })
  return {
    position,
    normal: place(read(primitive.attributes.NORMAL), 0),
    uv: read(primitive.attributes.TEXCOORD_0),
    index: Uint32Array.from(read(primitive.indices)),
    luminance: await picture(json.materials[primitive.material]),
    shapes
  }
}

/** Where every Rocketbox head texture keeps the inside of the mouth and the eyeballs, as u0, v0, u1, v1. */
const MOUTH = [[0, 0.62, 0.14, 1], [0.12, 0.82, 0.2, 1]]
const EYEBALL = [[0.2, 0.83, 0.36, 1]]
const inBoxes = (boxes, u, v) => boxes.some(([u0, v0, u1, v1]) => u > u0 && u < u1 && v > v0 && v < v1)

const head = await part('_head')
const body = await part('_body')
const corner = (array, size, i) => Array.from(array.subarray(size * i, size * i + size))
const middle = (mesh, i, size, array) => {
  const three = [0, 1, 2].map((k) => corner(array, size, mesh.index[i + k]))
  return three[0].map((_, axis) => (three[0][axis] + three[1][axis] + three[2][axis]) / 3)
}
const partOfHead = (i) => {
  const [u, v] = middle(head, i, 2, head.uv)
  return inBoxes(MOUTH, u, v) ? 'mouth' : inBoxes(EYEBALL, u, v) ? 'eye' : 'skin'
}

// ---- Rays: the light that reaches each place, and the opening of the eyes -------------------------------------------

function seeded(seed) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}
const random = seeded(0x0a6358)

function solidOf(keep) {
  const corners = []
  const kinds = []
  for (const mesh of [head, body]) {
    for (let i = 0; i < mesh.index.length; i += 3) {
      const kind = mesh === head ? partOfHead(i) : 'body'
      if (!keep.includes(kind)) continue
      kinds.push(kind)
      for (let k = 0; k < 3; k++) corners.push(...corner(mesh.position, 3, mesh.index[i + k]))
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3))
  return { bvh: new MeshBVH(geometry, { indirect: true }), geometry, kinds }
}
const solid = solidOf(['skin', 'eye', 'body'])

/** The part of the sky each vertex sees, 0..1. */
function openness({ position, normal }) {
  const RAYS = 48
  const REACH = 0.12
  const ray = new THREE.Ray()
  const n = new THREE.Vector3()
  return Float32Array.from({ length: position.length / 3 }, (_, i) => {
    n.fromArray(normal, 3 * i).normalize()
    ray.origin.fromArray(position, 3 * i).addScaledVector(n, 0.0008)
    let light = 0
    for (let k = 0; k < RAYS; k++) {
      const z = (2 * k + 1) / RAYS - 1
      const angle = k * 2.39996 + i
      const ring = Math.sqrt(1 - z * z)
      ray.direction.set(ring * Math.cos(angle), ring * Math.sin(angle), z).add(n).normalize()
      const hit = solid.bvh.raycastFirst(ray, THREE.DoubleSide)
      light += hit ? Math.min(1, hit.distance / REACH) : 1
    }
    return light / RAYS
  })
}
head.open = openness(head)
body.open = openness(body)

/** The upper and lower edge of the opening of her left eye, seen from the front, from the inner to the outer corner. */
const lids = (() => {
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 0, -1))
  const columns = []
  for (let x = 0.01; x < 0.052; x += 0.0004) {
    const seen = []
    for (let y = -0.014; y < 0.016; y += 0.0002) {
      ray.origin.set(x, y, 0.3)
      const hit = solid.bvh.raycastFirst(ray, THREE.DoubleSide)
      if (hit && solid.kinds[hit.faceIndex] === 'eye') seen.push(y)
    }
    if (seen.length > 2) columns.push([x, Math.min(...seen), Math.max(...seen)])
  }
  const [from, to] = [columns[0][0], columns.at(-1)[0]]
  // Each edge is close to a parabola: its height at the corners, and how much the middle is above that.
  const parabola = (k) => {
    const bow = columns.map(([x]) => 1 - (2 * (x - from) / (to - from) - 1) ** 2)
    const [n, sx, sy, sxx, sxy] = columns.reduce(([n, sx, sy, sxx, sxy], column, i) =>
      [n + 1, sx + bow[i], sy + column[k], sxx + bow[i] ** 2, sxy + bow[i] * column[k]], [0, 0, 0, 0, 0])
    const rise = (n * sxy - sx * sy) / (n * sxx - sx * sx)
    return [(sy - rise * sx) / n, rise]
  }
  return { from, to, low: parabola(1), high: parabola(2) }
})()
console.log('eye opening', lids)

// ---- Candidates ----------------------------------------------------------------------------------------------------

const mouth = bone('MUpperLip').lerp(bone('MBottomLip'), 0.5)
const eye = bone('LEye')
const nose = bone('MNose')
const brow = bone('LInnerEyebrow').lerp(bone('LOuterEyebrow'), 0.5)
const near = (dx, dy, radius) => Math.exp(-(dx * dx + dy * dy) / (radius * radius))

/** How many points a place gets, compared with the cheek: the face most, what the hair covers least. */
function density({ x, y, z }, kind) {
  const side = Math.abs(x)
  const front = smoothstep(z, -0.03, 0.035)
  const features =
    3.6 * near((side - eye.x) / 1.6, y, 0.013) +
    3.2 * near(side / 1.9, y - mouth.y, 0.0125) +
    1.6 * near(side, y - nose.y + 0.004, 0.015) +
    2 * near((side - brow.x) / 2.2, y - brow.y - 0.003, 0.009)
  const face = front * (1 + features)
  const rest = 0.22 + 0.25 * smoothstep(y, -0.3, -0.12)
  return kind === 'body' ? 0.55 * rest : Math.max(rest, face)
}

const LOWEST = -0.31
const points = []
{
  const pools = []
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (const mesh of [head, body]) {
    const kind = mesh === head ? 'skin' : 'body'
    for (let i = 0; i < mesh.index.length; i += 3) {
      if (mesh === head && partOfHead(i) !== 'skin') continue
      const centre = new THREE.Vector3(...middle(mesh, i, 3, mesh.position))
      if (centre.y < LOWEST || Math.abs(centre.x) > 0.19) continue
      ;[a, b, c].forEach((v, k) => v.fromArray(mesh.position, 3 * mesh.index[i + k]))
      const area = b.sub(a).cross(c.sub(a)).length() / 2
      pools.push({ mesh, kind, i, weight: area * density(centre, kind) })
    }
  }
  const total = pools.reduce((sum, { weight }) => sum + weight, 0)
  let carry = 0
  for (const { mesh, kind, i, weight } of pools) {
    for (carry += (CANDIDATES * weight) / total; carry >= 1; carry--) {
      const r = Math.sqrt(random())
      const s = random()
      const mix = [1 - r, r * (1 - s), r * s]
      const at = (array, size) => {
        const three = [0, 1, 2].map((k) => corner(array, size, mesh.index[i + k]))
        return three[0].map((_, axis) => mix[0] * three[0][axis] + mix[1] * three[1][axis] + mix[2] * three[2][axis])
      }
      const p = new THREE.Vector3(...at(mesh.position, 3))
      points.push({
        p,
        n: new THREE.Vector3(...at(mesh.normal, 3)).normalize(),
        kind,
        tone: mesh.luminance(...at(mesh.uv, 2)),
        open: at(mesh.open, 1)[0],
        shapes: mesh.shapes.map((shape) => at(shape, 3)),
        weight: density(p, kind)
      })
    }
  }
}

// ---- Hair ----------------------------------------------------------------------------------------------------------

/** Where her hair is parted. */
const PART = 0.016
const HAIR_STEP = 0.005
const strands = []
/** A line through places given as [height, value], highest first. */
const along = (line, y) => {
  const i = line.findIndex(([height]) => y > height)
  if (i === 0) return line[0][1]
  if (i < 0) return line.at(-1)[1]
  const [[y0, v0], [y1, v1]] = [line[i - 1], line[i]]
  return lerp(v0, v1, (y0 - y) / (y0 - y1))
}
/** How far from the middle her face is free of hair, on her left and on her right side, where the hair sweeps lower. */
const FACE = { 1: [[0.1, 0.016], [0.08, 0.036], [0.055, 0.053], [0.03, 0.061], [0, 0.064], [-0.09, 0.05]], [-1]: [[0.1, -0.012], [0.085, 0.004], [0.066, 0.028], [0.045, 0.049], [0.02, 0.06], [0, 0.063], [-0.09, 0.05]] }
/** Where the innermost hair hangs, and how much further out the outermost does. */
const FALL = [[0.05, 0.068], [0, 0.067], [-0.09, 0.053], [-0.2, 0.058], [-0.32, 0.05]]
const FULLNESS = [[0.05, 0.02], [0, 0.026], [-0.09, 0.042], [-0.2, 0.052], [-0.32, 0.05]]
{
  // The painted hair of the texture says where hair grows.
  const scalp = points.filter(({ p, tone, kind }) => kind === 'skin' && p.y > 0 && tone < 0.34 && !(p.z > 0.02 && p.y < 0.045 && Math.abs(p.x) < 0.066))
  const hit = {}
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  /** Pushes a place out of her until it is `lift` above the skin. */
  const surface = (p, lift, normal) => {
    solid.bvh.closestPointToPoint(p, hit)
    ;[a, b, c].forEach((v, k) => v.fromBufferAttribute(solid.geometry.attributes.position, 3 * hit.faceIndex + k))
    const out = p.clone().sub(hit.point)
    const inside = b.sub(a).cross(c.sub(a)).dot(out) < 0
    if (!inside && out.length() > lift) return p
    if (inside) out.negate()
    if (out.lengthSq() < 1e-12) out.copy(normal)
    return p.copy(hit.point).addScaledVector(out.normalize(), lift)
  }
  const ray = new THREE.Ray()
  /** Where her front (1) or back (-1) is at a place on the picture. */
  const wall = (x, y, facing) => {
    ray.origin.set(x, y, 0.4 * facing)
    ray.direction.set(0, 0, -facing)
    return solid.bvh.raycastFirst(ray, THREE.DoubleSide)?.point.z ?? -0.06
  }

  /** Lets one hair fall from its root, over the head and then before or behind the shoulder. */
  const grow = (root, normal, layer, length, wave) => {
    const side = root.x > PART ? 1 : -1
    const before = root.z > -0.05 ? 1 : -1
    const direction = new THREE.Vector3(side * 0.8, 0.25, -0.2 + Math.min(0, 2 * root.z)).addScaledVector(normal, 0.3).normalize()
    const p = root.clone()
    const path = [root.clone()]
    for (let gone = HAIR_STEP; gone < length; gone += HAIR_STEP) {
      direction.y -= 0.13
      const next = p.clone().addScaledVector(direction.normalize(), HAIR_STEP)
      if (next.y < 0.05) next.x += 0.1 * (side * (along(FALL, next.y) + layer * along(FULLNESS, next.y)) - next.x)
      if (next.y > -0.13) surface(next, 0.002 + (0.003 + 0.013 * layer) * smoothstep(gone, 0, 0.06), normal)
      const free = along(FACE[side], next.y) + 0.007 * layer
      if (next.z > -0.03 && next.y > -0.13 && side * next.x < free) next.x = side * free
      if (next.y < -0.08) {
        const z = wall(next.x, next.y, before) + before * (0.005 + 0.014 * layer)
        if (before * next.z < before * z) next.z += 0.25 * (z - next.z)
      }
      direction.copy(next).sub(p).normalize()
      p.copy(next)
      path.push(next)
    }
    for (let round = 0; round < 14; round++) {
      for (let i = 2; i < path.length - 1; i++) path[i].lerp(path[i - 1].clone().lerp(path[i + 1], 0.5), 0.5)
    }
    return path.map((q, i) => {
      const swing = 0.01 * smoothstep(i * HAIR_STEP, 0.09, 0.26) * Math.sin(i * HAIR_STEP * 52 + wave)
      return new THREE.Vector3(q.x + swing, q.y, q.z + 0.8 * swing)
    })
  }

  // Roots spread evenly over the scalp, closer together where the viewer sees them. The first ones are the locks
  // that the others gather to.
  const seen = ({ p }) => 0.25 + smoothstep(p.z, -0.1, 0.01) + 1.2 * smoothstep(p.y, 0.065, 0.095)
  const gap = scalp.map((point) => seen(point))
  const roots = []
  for (let next = 0; roots.length < STRANDS; next = gap.reduce((best, d, i) => (d > gap[best] ? i : best), 0)) {
    const root = scalp[next]
    roots.push(root)
    scalp.forEach((point, i) => (gap[i] = Math.min(gap[i], seen(point) * point.p.distanceToSquared(root.p))))
  }
  const sideOf = ({ p }) => p.x > PART
  const locks = roots.slice(0, Math.round(STRANDS / 9)).map((root, i) => ({ ...root, wave: i * 2.4, path: grow(root.p, root.n, 0.5, 0.55, i * 2.4) }))
  for (const root of roots) {
    const lock = locks.filter((other) => sideOf(other) === sideOf(root)).reduce((best, other) => (other.p.distanceToSquared(root.p) < best.p.distanceToSquared(root.p) ? other : best))
    const length = 0.33 + 0.09 * random() + 0.5 * Math.max(0, root.p.y - 0.05)
    const path = grow(root.p, root.n, random(), length, lock.wave).map((p, i, all) =>
      p.lerp(lock.path[Math.min(i, lock.path.length - 1)], 0.42 * smoothstep(i / all.length, 0.25, 0.8)))
    strands.push(Array.from({ length: NODES }, (_, k) => path[Math.round((k * (path.length - 1)) / (NODES - 1))]))
  }
}

// What the hair covers gets few points, and those are dark.
{
  const CELL = 0.012
  const crowd = new Map()
  const cell = (x, y, z) => [x, y, z].map((value) => Math.round(value / CELL)).join()
  for (const strand of strands) {
    for (let i = 1; i < strand.length; i++) {
      for (let k = 0; k < 4; k++) {
        const q = strand[i - 1].clone().lerp(strand[i], k / 4)
        crowd.set(cell(q.x, q.y, q.z), (crowd.get(cell(q.x, q.y, q.z)) ?? 0) + 1)
      }
    }
  }
  for (const point of points) {
    const { p, n } = point
    let sum = 0
    for (const dx of [-0.5, 0.5]) for (const dy of [-0.5, 0.5]) for (const dz of [-0.5, 0.5]) {
      sum += crowd.get(cell(p.x + n.x * 0.01 + dx * CELL, p.y + n.y * 0.01 + dy * CELL, p.z + n.z * 0.01 + dz * CELL)) ?? 0
    }
    const ear = point.kind === 'skin' && Math.abs(p.x) > 0.066 && p.y > -0.06 && p.y < 0.035
    point.cover = ear ? 1 : Math.min(1, sum / 36)
    point.weight *= 1 - 0.85 * point.cover
  }
}

// ---- An even spread. The farthest point always comes next, so the first thousand points are an even spread too. -----

const chosen = (() => {
  const n = points.length
  const [x, y, z, w] = [0, 1, 2, 3].map(() => new Float32Array(n))
  points.forEach(({ p, weight }, i) => ([x[i], y[i], z[i], w[i]] = [p.x, p.y, p.z, weight]))
  const gap = new Float32Array(n).fill(1)
  const order = []
  let next = 0
  for (let k = 0; k < COUNT; k++) {
    order.push(next)
    const [px, py, pz] = [x[next], y[next], z[next]]
    let best = -1
    for (let i = 0; i < n; i++) {
      const d = (x[i] - px) ** 2 + (y[i] - py) ** 2 + (z[i] - pz) ** 2
      if (d < gap[i]) gap[i] = d
      if (gap[i] * w[i] > best) [best, next] = [gap[i] * w[i], i]
    }
  }
  return order.map((i) => points[i])
})()

// The space around each point, from its nearest neighbours: a point is drawn as large as it has room.
for (const point of chosen) {
  const nearest = [1, 1, 1, 1]
  for (const { p } of chosen) {
    const d = p.distanceToSquared(point.p)
    if (d > 0 && d < nearest[3]) {
      nearest[3] = d
      nearest.sort((a, b) => a - b)
    }
  }
  point.room = nearest.reduce((sum, d) => sum + Math.sqrt(d), 0) / 4
}

// ---- The dark body behind the points -------------------------------------------------------------------------------

const veil = (() => {
  const keys = new Map()
  const vertices = []
  const index = []
  for (const mesh of [head, body]) {
    for (let i = 0; i < mesh.index.length; i += 3) {
      if (mesh === head && partOfHead(i) === 'mouth') continue
      if (middle(mesh, i, 3, mesh.position)[1] < LOWEST) continue
      for (let k = 0; k < 3; k++) {
        const v = mesh.index[i + k]
        const p = corner(mesh.position, 3, v)
        const key = p.map((value) => Math.round(value * 5000)).join()
        if (!keys.has(key)) {
          keys.set(key, vertices.length)
          // A little inside the skin, so that the points lie on it.
          const n = new THREE.Vector3(...corner(mesh.normal, 3, v)).normalize()
          vertices.push({ p: new THREE.Vector3(...p).addScaledVector(n, -0.002), n, jaw: corner(mesh.shapes[0], 3, v) })
        }
        index.push(keys.get(key))
      }
    }
  }
  const positions = new Float32Array(vertices.flatMap(({ p }) => p.toArray()))
  const [simple, error] = MeshoptSimplifier.simplify(new Uint32Array(index), positions, 3, 3 * VEIL_TRIANGLES, 1)
  const used = [...new Set(simple)]
  const place = new Map(used.map((v, i) => [v, i]))
  console.log('veil', used.length, 'vertices', simple.length / 3, 'triangles, error', error.toFixed(4))
  return { vertices: used.map((v) => vertices[v]), index: Array.from(simple, (v) => place.get(v)) }
})()

// ---- Writing -------------------------------------------------------------------------------------------------------

const cheek = chosen.filter(({ kind, p }) => kind === 'skin' && p.z > 0.04 && Math.abs(p.y) < 0.05).map(({ tone }) => tone).sort((a, b) => a - b)
const skinTone = cheek[Math.floor(cheek.length * 0.6)]
const names = Object.keys(SHAPES)
const reach = names.map((_, s) => chosen.reduce((most, { shapes }) => Math.max(most, ...shapes[s].map(Math.abs)), 0))
const moves = ({ shapes }) => shapes.some((shape) => Math.hypot(...shape) > 0.0002)
const moving = chosen.filter(moves)
const still = chosen.filter((point) => !moves(point))
const all = [...moving, ...still]
const box = new THREE.Box3().setFromPoints([...all.map(({ p }) => p), ...strands.flat(), ...veil.vertices.map(({ p }) => p)])
const size = box.getSize(new THREE.Vector3())
const ROOM = 0.008

const places = (list) => Uint16Array.from(list.flatMap((p) => p.toArray()), (value, i) => Math.round((65535 * (value - box.min.getComponent(i % 3))) / size.getComponent(i % 3)))
const signed = (value) => Math.round(127 * clamp(value, -1, 1))
const byte = (value) => Math.round(255 * clamp(value, 0, 1))
const blocks = [
  places(all.map(({ p }) => p)),
  Int8Array.from(all.flatMap(({ n }) => n.toArray()), signed),
  Uint8Array.from(all.flatMap(({ tone, open, room, cover }) => [((0.8 * tone) / skinTone) * (1 - 0.9 * cover), open, room / ROOM]), byte),
  Int8Array.from(moving.flatMap(({ shapes }) => shapes.flatMap((shape, s) => shape.map((value) => signed(value / reach[s]))))),
  places(strands.flat()),
  places(veil.vertices.map(({ p }) => p)),
  Int8Array.from(veil.vertices.flatMap(({ n }) => n.toArray()), signed),
  Int8Array.from(veil.vertices.flatMap(({ jaw }) => jaw.map((value) => signed(value / reach[0])))),
  Uint16Array.from(veil.index)
]
const header = {
  moving: moving.length, still: still.length, strands: strands.length, nodes: NODES,
  veil: veil.vertices.length, veilIndex: veil.index.length,
  min: box.min.toArray(), size: size.toArray(), room: ROOM, shapes: names, reach,
  eye: eye.toArray(), lids, mouth: mouth.toArray()
}
const pad = (bytes, fill = 0) => Buffer.concat([bytes, Buffer.alloc(-bytes.length & 3, fill)])
const text = pad(Buffer.from(JSON.stringify(header, (_, value) => (typeof value === 'number' ? +value.toFixed(6) : value))), 32)
const length = Buffer.alloc(4)
length.writeUInt32LE(text.length)
const out = Buffer.concat([length, text, ...blocks.map((block) => pad(Buffer.from(block.buffer, block.byteOffset, block.byteLength)))])
writeFileSync(outPath, out)
console.log(`${outPath}: ${moving.length} + ${still.length} points, ${strands.length} hairs, ${(out.length / 1000).toFixed(0)} KB`)
