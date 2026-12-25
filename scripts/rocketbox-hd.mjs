#!/usr/bin/env node
/**
 * rocketbox-hd.mjs: rebuild a Microsoft Rocketbox avatar with a smoother mesh and 2048 px textures.
 *
 *   node scripts/rocketbox-hd.mjs <Name.high.glb> <Name.mid.glb> <Name.hd.glb>    (Node 20.15 or later)
 *
 * Both inputs are from one release of github.com/ch-bas/rocketbox-threejs (rocketbox-threejs-high.zip and
 * rocketbox-threejs-mid.zip). They hold the same mesh, with 2048 px and with 1024 px textures. The .hd.glb files in
 * assets/avatars/rocketbox were built from release v0.1.3; scripts/third-party/assets.mjs has the sha256 of each input.
 *
 * Mesh. An edge of the head or the body whose middle is more than 0.3 mm off the curve that its normals describe gets a new
 * vertex on that curve, and so does an edge across a joint, for its folds (`refine` in avatar-mesh.mjs): a cheek or a
 * shoulder is rounder where it was faceted, and what is flat and stiff costs nothing. The UVs, skin weights and face shapes
 * of a new vertex are the mean of the two it lies between. The head and the body are two meshes that meet at the neckline:
 * the vertices they share are first moved to one place, and new ones there follow the normals of both, or a gap would show.
 * The pin holes that are left between two meshes are closed by a strip of skin, 1 mm wide, under the edge of the body.
 * Every vertex of the release keeps its own normal. Hair cards and eyelashes (the _opacity materials) keep their mesh, and
 * the skin stays flat where one of them ends on it or lies on it.
 *
 * Textures. Colour, normal and hair are the files of the high level, byte for byte: 2048 px, but for the hair of Female 02,
 * which the release has only at 1024 px. The clothes are the exception: companion-clothes.mjs paints them in Companion's
 * colours, and prints its logo on some. The roughness maps are the 1024 px files of the mid level: the larger ones add
 * 34 MB of graphics memory and no visible detail.
 *
 * Mouth. The teeth, gums and tongue mirrored the studio lights, which read as a white slab between the lips. A small
 * mask takes the specular reflection off them (KHR_materials_specular).
 *
 * The skeleton, the skins, the node and material names and the 67 face shapes stay as they are, so the clips and the
 * face rig bind as before.
 */
import {
  F32,
  GlbWriter,
  I16,
  U16,
  U8,
  addSkirt,
  alphaPng,
  at,
  joinPlaces,
  namePlaces,
  readGlb,
  refine,
  sortVertices,
  split,
  toMetres,
  turn
} from './avatar-mesh.mjs'
import { dressFile } from './companion-clothes.mjs'

const [highPath, midPath, outPath] = process.argv.slice(2)
if (!outPath) {
  console.error('usage: node scripts/rocketbox-hd.mjs <Name.high.glb> <Name.mid.glb> <Name.hd.glb>')
  process.exit(1)
}

/** Where every Rocketbox head texture keeps the inside of the mouth: [u0, v0, u1, v1]. */
const MOUTH = [
  [0, 0.62, 0.14, 1],
  [0.12, 0.82, 0.2, 1]
]
const MASK_SIZE = 256

const source = readGlb(highPath)
const { json, read, readRaw } = source
const out = new GlbWriter()

const materialName = (primitive) => json.materials[primitive.material].name
const meshesWith = (material) =>
  json.meshes.flatMap((mesh, meshIndex) =>
    mesh.primitives.filter((primitive) => material.test(materialName(primitive))).map((primitive) => source.readMesh(primitive, meshIndex))
  )
const smoothed = meshesWith(/_(head|body)$/)
if (smoothed.length !== 2) throw new Error(`expected a head and a body, found ${smoothed.length} meshes`)
namePlaces(smoothed)
// The body's vertices at the neckline are up to 0.2 mm from the head's, enough to draw a line across the chest.
if (!joinPlaces(...smoothed)) throw new Error('the head and the body share no vertices')

/** The sides of the hips keep their shape: the hands hang there, and a rounder coat would swallow part of them. */
function besideHips({ bind, position, shared }, vertex) {
  const [x, y] = toMetres(bind, at(position, vertex))
  return Math.abs(x) < 0.3 && y > 0.65 && y < 1.2 && Math.abs(turn(bind, shared[vertex])[0]) > 0.6
}
const finer = refine(smoothed, {
  curve: 0.5,
  crease: 0.35,
  rim: 0.5,
  fold: 0.5,
  layers: meshesWith(/_opacity$/),
  keep: (mesh, a, b) => besideHips(mesh, a) && besideHips(mesh, b)
})

/** The change of a normal can be as long as 2, too far for a normalised integer: floats, ten bits of each kept. */
const addNormalChange = (values) => out.addFloats(values, 'VEC3', 10)

function writeSmoothed(smooth) {
  const { primitive } = smooth
  // Splits nothing any more: it rounds the weights.
  const { triangles, ...vertices } = split(smooth, undefined, { splits: () => false })
  const { indices, count, sorted } = sortVertices(triangles)
  primitive.indices = out.addTriangles(indices, count)
  primitive.attributes = {
    POSITION: out.addNormalized(sorted(vertices.position, 3), 'VEC3', I16, { bounds: true }),
    NORMAL: out.addNormalized(sorted(vertices.normal, 3), 'VEC3', I16),
    TEXCOORD_0: out.addNormalized(sorted(vertices.others.TEXCOORD_0, 2), 'VEC2', U16),
    JOINTS_0: out.addAttribute(sorted(vertices.joints, 4), 'VEC4', U8),
    WEIGHTS_0: out.addAttribute(sorted(vertices.weights, 4), 'VEC4', U8, { normalized: true })
  }
  if (vertices.targets.length) {
    primitive.targets = vertices.targets.map((target) => ({
      POSITION: out.addNormalized(sorted(target.position, 3), 'VEC3', I16, { bounds: true }),
      NORMAL: addNormalChange(sorted(target.normal, 3))
    }))
  }
}

/** Stores a mesh that is not smoothed with the numbers it came with, but for the normals of its shapes: ten bits of those. */
function copyPrimitive(primitive) {
  const copy = (index, options) => {
    const { type, componentType, normalized } = json.accessors[index]
    return out.addAttribute(readRaw(index), type, componentType, { normalized, ...options })
  }
  const vertexCount = json.accessors[primitive.attributes.POSITION].count
  const entries = (attributes, change) =>
    Object.fromEntries(
      Object.entries(attributes).map(([name, index]) => [
        name,
        change && name === 'NORMAL' ? addNormalChange(read(index)) : copy(index, { bounds: name === 'POSITION' })
      ])
    )
  primitive.indices = out.addTriangles(readRaw(primitive.indices), vertexCount)
  primitive.attributes = entries(primitive.attributes, false)
  if (primitive.targets) primitive.targets = primitive.targets.map((target) => entries(target, true))
}

/** The mouth mask: a PNG that is opaque (full reflection) but for the islands of the texture that are in the mouth. */
function mouthMask({ triangles, others: { TEXCOORD_0: uv } }) {
  const island = Array.from({ length: uv.length / 2 }, (_, i) => i)
  const rootOf = (i) => {
    while (island[i] !== i) i = island[i] = island[island[i]]
    return i
  }
  for (let i = 0; i < triangles.length; i += 3) {
    island[rootOf(triangles[i + 1])] = rootOf(triangles[i])
    island[rootOf(triangles[i + 2])] = rootOf(triangles[i])
  }
  const outside = [new Set(), new Set()]
  island.forEach((_, i) =>
    MOUTH.forEach(([u0, v0, u1, v1], k) => {
      const [u, v] = [uv[2 * i], uv[2 * i + 1]]
      if (u < u0 || u > u1 || v < v0 || v > v1) outside[k].add(rootOf(i))
    })
  )
  const inMouth = new Set(island.map((_, i) => rootOf(i)).filter((root) => outside.some((set) => !set.has(root))))
  // The same mouth is in every head, give or take a few triangles of its lining: a check that these are its parts.
  const inside = triangles.filter((vertex, i) => i % 3 === 0 && inMouth.has(rootOf(vertex))).length
  if (inside < 416 || inside > 424) throw new Error(`expected the 416 to 424 triangles of a Rocketbox mouth, found ${inside}`)

  const alpha = new Uint8Array(MASK_SIZE * MASK_SIZE).fill(255)
  const margin = 1.5 // pixels, so that filtering does not bring the reflection back at the edges
  for (let i = 0; i < triangles.length; i += 3) {
    if (!inMouth.has(rootOf(triangles[i]))) continue
    const corners = [0, 1, 2].map((k) => [0, 1].map((axis) => uv[2 * triangles[i + k] + axis] * MASK_SIZE))
    const [[ax, ay], [bx, by], [cx, cy]] = corners
    const facing = Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax))
    if (!facing) continue
    const near = (px, py) =>
      corners.every(([x, y], k) => {
        const [nx, ny] = corners[(k + 1) % 3]
        return (facing * ((nx - x) * (py - y) - (ny - y) * (px - x))) / Math.hypot(nx - x, ny - y) > -margin
      })
    const limits = [0, 1].map((axis) => {
      const values = corners.map((corner) => corner[axis])
      return [Math.max(Math.floor(Math.min(...values) - margin), 0), Math.min(Math.ceil(Math.max(...values) + margin), MASK_SIZE)]
    })
    for (let y = limits[1][0]; y < limits[1][1]; y++) {
      for (let x = limits[0][0]; x < limits[0][1]; x++) if (near(x + 0.5, y + 0.5)) alpha[y * MASK_SIZE + x] = 0
    }
  }
  return alphaPng(alpha, MASK_SIZE)
}

const headMesh = smoothed.find(({ primitive }) => /_head$/.test(materialName(primitive)))
const headMaterial = json.materials[headMesh.primitive.material]
const mask = mouthMask(headMesh)

const bodyMesh = smoothed.find((mesh) => mesh !== headMesh)
const [finerHead, finerBody] = [headMesh, bodyMesh].map((mesh) => finer[smoothed.indexOf(mesh)])
for (const primitive of json.meshes.flatMap((mesh) => mesh.primitives)) {
  if (primitive === headMesh.primitive) writeSmoothed(addSkirt(finerHead, finerBody))
  else if (primitive === bodyMesh.primitive) writeSmoothed(finerBody)
  else copyPrimitive(primitive)
}
for (const skin of json.skins) {
  skin.inverseBindMatrices = out.addAttribute(readRaw(skin.inverseBindMatrices), 'MAT4', F32, { target: 0 })
}

const mid = readGlb(midPath)
const images = await Promise.all(json.images.map(async ({ name, mimeType, bufferView }) => {
  if (!/_roughness$/.test(name)) return { name, mimeType, bytes: await dressFile(name, source.views[bufferView], bodyMesh) }
  const smaller = mid.json.images.find((image) => image.name === name)
  if (!smaller) throw new Error(`${midPath} has no ${name}`)
  if (mid.views[smaller.bufferView].length >= source.views[bufferView].length) throw new Error(`${name} is not smaller in ${midPath}: pass the high file first`)
  return { name, mimeType: smaller.mimeType, bytes: mid.views[smaller.bufferView] }
}))
images.push({ name: headMaterial.name.replace(/head$/, 'mouth_mask'), mimeType: 'image/png', bytes: mask })
json.images = images.map((image) => out.addImage(image))
json.textures.push({ sampler: json.textures[0].sampler, source: json.images.length - 1 })
headMaterial.extensions = { KHR_materials_specular: { specularTexture: { index: json.textures.length - 1 } } }
json.extensionsUsed = [...new Set([...json.extensionsUsed, 'KHR_materials_specular'])].sort()

json.asset.generator = `companion-avatar scripts/rocketbox-hd.mjs, from ${json.asset.generator}`
const { triangles, bytes } = out.save(outPath, json)
console.log(`${outPath}: ${triangles} triangles, ${bytes} bytes`)
