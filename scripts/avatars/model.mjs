/** Changing the numbers and the pictures in a binary glTF file, for the scripts in this folder that rework a model. */
import { execFileSync } from 'node:child_process'

import { readGlb, writeGlb } from './glb.mjs'

const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const TYPES = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
const codeOf = (list) => Number(Object.keys(TYPES).find((code) => list instanceof TYPES[code]))

export const each = (count) => [...Array(count).keys()]

// ---------------------------------------------------------------- points and directions
export const at = (list, v) => [list[v * 3], list[v * 3 + 1], list[v * 3 + 2]]
export const plus = (a, b, share = 1) => [a[0] + b[0] * share, a[1] + b[1] * share, a[2] + b[2] * share]
export const minus = (a, b) => plus(a, b, -1)
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
]
export const length = (a) => Math.hypot(...a)
export const unit = (a) => a.map((value) => value / (length(a) || 1))
export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value))

/** Turns `v` as the direction `a` has to turn to become `b`. */
export const turnLike = (a, b, v) => {
  const [from, to] = [unit(a), unit(b)]
  const axis = cross(from, to)
  const cos = dot(from, to)
  const along = v.map((value) => value * cos)
  return plus(plus(along, cross(axis, v)), axis, dot(axis, v) / (1 + cos))
}

/** The points of `list`, each changed. */
export const pointsOf = (list, change) => {
  const changed = new Float32Array(list.length)
  for (let v = 0; v < list.length / 3; v++) changed.set(change(at(list, v), v), v * 3)
  return changed
}

/** The lowest and highest value on each axis. */
export const limits = (list) => {
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  list.forEach((value, i) => {
    min[i % 3] = Math.min(min[i % 3], value)
    max[i % 3] = Math.max(max[i % 3], value)
  })
  return { min, max }
}

// ---------------------------------------------------------------- the file
/** Copies what is asked for out of a list, once each, and says where it went. */
const packing = (from, copy) => {
  const kept = []
  const places = new Map()
  const place = (index) => {
    if (!places.has(index)) places.set(index, kept.push(copy(from[index])) - 1)
    return places.get(index)
  }
  return { kept, place }
}

/** A model to change: `read` and `store` its numbers, `repaint` its pictures, and `save` what is still used. */
export function openModel(path) {
  const { gltf, bin } = readGlb(path)
  const { accessors, images } = gltf
  const views = gltf.bufferViews.map(({ byteOffset = 0, byteLength }) =>
    Uint8Array.from(bin.subarray(byteOffset, byteOffset + byteLength))
  )
  const addView = (list) => views.push(new Uint8Array(list.buffer, list.byteOffset, list.byteLength)) - 1

  /** A copy of an accessor's numbers. */
  const read = (index) => {
    const { bufferView, byteOffset = 0, componentType, count, type, sparse } = accessors[index]
    const Type = TYPES[componentType]
    const width = WIDTH[type]
    const all = new Type(count * width)
    if (bufferView !== undefined) all.set(new Type(views[bufferView].buffer, byteOffset, all.length))
    if (!sparse) return all
    const { indices, values } = sparse
    const moved = new TYPES[indices.componentType](
      views[indices.bufferView].buffer,
      indices.byteOffset,
      sparse.count
    )
    const news = new Type(views[values.bufferView].buffer, values.byteOffset, sparse.count * width)
    moved.forEach((element, i) => all.set(news.subarray(i * width, (i + 1) * width), element * width))
    return all
  }

  const store = (list, type, more) =>
    accessors.push({
      bufferView: addView(list),
      componentType: codeOf(list),
      count: list.length / WIDTH[type],
      type,
      ...more
    }) - 1

  const storePoints = (list) => store(list, 'VEC3', limits(list))

  /** Stores what a shape does. Most of a model stands still in it, so only the vertices that move are kept. */
  const storeMoves = (moves) => {
    const count = moves.length / 3
    const moved = each(count).filter((v) => length(at(moves, v)) > 2e-5)
    const sparse = {
      count: moved.length,
      indices: { bufferView: addView(Uint16Array.from(moved)), componentType: 5123 },
      values: { bufferView: addView(Float32Array.from(moved.flatMap((v) => at(moves, v)))) }
    }
    return accessors.push({ componentType: 5126, count, type: 'VEC3', ...limits(moves), sparse }) - 1
  }

  /** Paints a square picture over: `change` gets the four values of a pixel and which one it is. */
  const repaint = (name, change, quality = 90) => {
    const image = images.find((each) => each.name === name)
    const pixels = execFileSync('magick', ['-', '-depth', '8', 'rgba:-'], {
      input: views[image.bufferView],
      maxBuffer: 1 << 26
    })
    for (let i = 0; i < pixels.length; i += 4) pixels.set(change(pixels.subarray(i, i + 4), i / 4), i)
    const size = Math.sqrt(pixels.length / 4)
    const raw = ['-size', `${size}x${size}`, '-depth', '8', 'rgba:-']
    const how =
      image.mimeType === 'image/png'
        ? ['png:-']
        : ['-sampling-factor', '4:4:4', '-quality', `${quality}`, 'jpeg:-']
    image.bufferView =
      views.push(Uint8Array.from(execFileSync('magick', [...raw, '-strip', ...how], { input: pixels }))) - 1
  }

  /** Adds a picture drawn by ImageMagick, and returns the texture that shows it. */
  const draw = (name, ...how) => {
    const picture = execFileSync('magick', [...how, '-strip', 'png:-'])
    const bufferView = views.push(Uint8Array.from(picture)) - 1
    const source = images.push({ name, mimeType: 'image/png', bufferView }) - 1
    return gltf.textures.push({ sampler: 0, source }) - 1
  }

  /** Writes the model with only the numbers, pictures and materials that are still used. */
  const save = (to) => {
    const parts = []
    let end = 0
    const keptViews = packing(views, (bytes) => {
      const byteOffset = end
      const padded = Buffer.alloc(Math.ceil(bytes.length / 4) * 4)
      padded.set(bytes)
      parts.push(padded)
      end += padded.length
      return { buffer: 0, byteOffset, byteLength: bytes.length }
    })
    const viewed = (part) => ({ ...part, bufferView: keptViews.place(part.bufferView) })
    const keptAccessors = packing(accessors, ({ sparse, ...accessor }) => {
      const kept = accessor.bufferView === undefined ? accessor : viewed(accessor)
      if (sparse) kept.sparse = { ...sparse, indices: viewed(sparse.indices), values: viewed(sparse.values) }
      return kept
    })
    const keptImages = packing(images, viewed)
    const keptTextures = packing(gltf.textures, (texture) => ({
      ...texture,
      source: keptImages.place(texture.source)
    }))
    const textured = (part) =>
      Object.fromEntries(
        Object.entries(part).map(([name, value]) =>
          name.endsWith('Texture')
            ? [name, { ...value, index: keptTextures.place(value.index) }]
            : [name, value]
        )
      )
    const keptMaterials = packing(gltf.materials, (material) => ({
      ...textured(material),
      pbrMetallicRoughness: textured(material.pbrMetallicRoughness)
    }))
    const placed = (parts) =>
      Object.fromEntries(Object.entries(parts).map(([name, index]) => [name, keptAccessors.place(index)]))
    for (const primitive of gltf.meshes.flatMap(({ primitives }) => primitives)) {
      primitive.attributes = placed(primitive.attributes)
      primitive.indices = keptAccessors.place(primitive.indices)
      primitive.material = keptMaterials.place(primitive.material)
      if (primitive.targets) primitive.targets = primitive.targets.map(placed)
    }
    for (const skin of gltf.skins) skin.inverseBindMatrices = keptAccessors.place(skin.inverseBindMatrices)
    const extended = [gltf, ...keptMaterials.kept, ...gltf.nodes]
    Object.assign(gltf, {
      accessors: keptAccessors.kept,
      bufferViews: keptViews.kept,
      materials: keptMaterials.kept,
      textures: keptTextures.kept,
      images: keptImages.kept,
      buffers: [{ byteLength: end }],
      extensionsUsed: [...new Set(extended.flatMap(({ extensions = {} }) => Object.keys(extensions)))]
    })
    writeGlb(to, gltf, Buffer.concat(parts))
  }

  return { gltf, read, store, storePoints, storeMoves, repaint, draw, save }
}
