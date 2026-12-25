/**
 * avatar-mesh.mjs: what rocketbox-hd.mjs and rpm-hd.mjs share. It reads a GLB, rounds its meshes, and writes the result
 * quantised and meshopt-compressed.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { crc32, deflateSync } from 'node:zlib'

// three ships the meshopt decoder only. The encoder is in meshoptimizer, which @types/three depends on.
const core = createRequire(new URL('../packages/core/package.json', import.meta.url))
const { MeshoptDecoder, MeshoptEncoder } = createRequire(core.resolve('@types/three/package.json'))('meshoptimizer')
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])

const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
const UNIT = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
export const [U8, I16, U16, F32] = [5121, 5122, 5123, 5126]

// ---- Vectors and matrices ------------------------------------------------------------------------------------------

export const at = (array, i) => [array[3 * i], array[3 * i + 1], array[3 * i + 2]]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const unit = (a) => scale(a, 1 / Math.max(Math.hypot(...a), 1e-12))

/** Column-major 4 x 4 product, as glTF stores matrices. */
const multiply = (a, b) =>
  Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((sum, k) => sum + a[(i % 4) + 4 * k] * b[4 * Math.floor(i / 4) + k], 0))

function localMatrix({ matrix, translation: t = [0, 0, 0], rotation: [x, y, z, w] = [0, 0, 0, 1], scale: s = [1, 1, 1] }) {
  if (matrix) return matrix
  // prettier-ignore
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1
  ]
}

export const toMetres = (m, [x, y, z]) => [0, 1, 2].map((r) => m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12])
export const turn = (m, [x, y, z]) => unit([0, 1, 2].map((r) => m[r] * x + m[r + 4] * y + m[r + 8] * z))
const turnBack = (m, [x, y, z]) => unit([0, 1, 2].map((r) => m[4 * r] * x + m[4 * r + 1] * y + m[4 * r + 2] * z))
const fromMetres = (m, point) => {
  const moved = add(point, scale(toMetres(m, [0, 0, 0]), -1))
  return scale(turnBack(m, moved), Math.hypot(...moved) / Math.hypot(m[0], m[1], m[2]))
}

// ---- Reading -------------------------------------------------------------------------------------------------------

/** A GLB: its JSON, its buffer views (each decompressed into its own bytes) and what reads numbers from them. */
export function readGlb(path) {
  const file = readFileSync(path)
  const jsonLength = file.readUInt32LE(12)
  const json = JSON.parse(file.toString('utf8', 20, 20 + jsonLength))
  const bin = file.subarray(28 + jsonLength)
  const views = json.bufferViews.map((view) => {
    const packed = view.extensions?.EXT_meshopt_compression
    const { byteOffset = 0, byteLength } = packed ?? view
    const bytes = new Uint8Array(bin.subarray(byteOffset, byteOffset + byteLength))
    if (!packed) return bytes
    const unpacked = new Uint8Array(packed.count * packed.byteStride)
    MeshoptDecoder.decodeGltfBuffer(unpacked, packed.count, packed.byteStride, bytes, packed.mode, packed.filter)
    return unpacked
  })

  /** An accessor's stored numbers, tightly packed, with its sparse entries filled in. */
  const readRaw = (index) => {
    const accessor = json.accessors[index]
    const size = SIZES[accessor.type]
    const values = new Float64Array(accessor.count * size)
    const copy = (viewIndex, offset, stride, ArrayType, count, width, place) => {
      const bytes = views[viewIndex]
      const step = stride || width * ArrayType.BYTES_PER_ELEMENT
      for (let i = 0; i < count; i++) {
        const start = offset + i * step
        place(i, new ArrayType(bytes.slice(start, start + width * ArrayType.BYTES_PER_ELEMENT).buffer))
      }
    }
    const ArrayType = ARRAYS[accessor.componentType]
    if (accessor.bufferView !== undefined) {
      const { bufferView, byteOffset = 0, count } = accessor
      copy(bufferView, byteOffset, json.bufferViews[bufferView].byteStride, ArrayType, count, size, (i, item) => values.set(item, i * size))
    }
    if (accessor.sparse) {
      const { count, indices, values: entries } = accessor.sparse
      const rows = []
      copy(indices.bufferView, indices.byteOffset ?? 0, 0, ARRAYS[indices.componentType], count, 1, (i, item) => rows.push(item[0]))
      copy(entries.bufferView, entries.byteOffset ?? 0, 0, ArrayType, count, size, (i, item) => values.set(item, rows[i] * size))
    }
    return values
  }

  /** An accessor's values: the stored numbers, scaled to -1..1 or 0..1 when they are normalised. */
  const read = (index) => {
    const { componentType, normalized } = json.accessors[index]
    const values = readRaw(index)
    return normalized ? values.map((value) => Math.max(value / UNIT[componentType], -1)) : values
  }

  const parents = new Map(json.nodes.flatMap((node, i) => (node.children ?? []).map((child) => [child, i])))
  const worldMatrix = (i) =>
    parents.has(i) ? multiply(worldMatrix(parents.get(i)), localMatrix(json.nodes[i])) : localMatrix(json.nodes[i])

  /** From a mesh's own space to metres, as its skin places it at rest. */
  const bindMatrix = (meshIndex) => {
    const skin = json.skins[json.nodes.find((node) => node.mesh === meshIndex).skin]
    return multiply(worldMatrix(skin.joints[0]), [...read(skin.inverseBindMatrices).slice(0, 16)])
  }

  /** What rounding needs of a primitive. */
  const readMesh = (primitive, meshIndex) => {
    const { POSITION, NORMAL, JOINTS_0, WEIGHTS_0, ...others } = primitive.attributes
    return {
      primitive,
      bind: bindMatrix(meshIndex),
      triangles: readRaw(primitive.indices),
      position: read(POSITION),
      normal: read(NORMAL),
      joints: readRaw(JOINTS_0),
      weights: read(WEIGHTS_0),
      others: Object.fromEntries(Object.entries(others).map(([name, index]) => [name, read(index)])),
      targets: (primitive.targets ?? []).map((target) => ({
        position: read(target.POSITION),
        ...(target.NORMAL !== undefined && { normal: read(target.NORMAL) })
      }))
    }
  }

  return { json, views, read, readRaw, readMesh }
}

// ---- Rounding ------------------------------------------------------------------------------------------------------

/** The vertices of a mesh in metres, as its skin places them at rest. */
const pointsOf = ({ bind, position }) => Array.from({ length: position.length / 3 }, (_, i) => toMetres(bind, at(position, i)))

/** One normal for several, or none (all zero) where they cancel out, as those of the two sides of a cloth do. */
function commonNormal(normals) {
  const sum = normals.reduce(add)
  return Math.hypot(...sum) < normals.length / 2 ? [0, 0, 0] : unit(sum)
}

/**
 * Names the place of every vertex, and gives each place one normal. A vertex is doubled where the texture has a seam, and
 * both copies have to send the new vertices of their edges to the same spot.
 */
export function namePlaces(meshes) {
  meshes.forEach((mesh, meshIndex) => {
    const normals = new Map()
    const count = mesh.position.length / 3
    mesh.place = Array.from({ length: count }, (_, i) => [meshIndex, ...at(mesh.position, i).map((v) => Math.round(v * 1e5))].join())
    mesh.place.forEach((place, i) => normals.set(place, [...(normals.get(place) ?? []), at(mesh.normal, i)]))
    const common = new Map([...normals].map(([place, list]) => [place, commonNormal(list)]))
    mesh.shared = mesh.place.map((place) => common.get(place))
  })
}

/**
 * The same where two meshes touch and each has its own vertices in the same places. The second mesh's may be a little off,
 * enough to draw a line along the join, so they move to the first's. Returns how many places the two share.
 */
export function joinPlaces(a, b, metres = 0.0003) {
  const placesOf = ({ bind, place, position, shared }) => [
    ...new Map(place.map((name, i) => [name, { name, point: toMetres(bind, at(position, i)), normal: turn(bind, shared[i]) }])).values()
  ]
  const placesOfB = placesOf(b)
  const [points, normals, nameInA] = [new Map(), new Map(), new Map()]
  for (const { name, point, normal } of placesOf(a)) {
    const other = placesOfB.find((place) => Math.hypot(...add(place.point, scale(point, -1))) < metres)
    if (!other) continue
    points.set(name, point)
    normals.set(name, commonNormal([normal, other.normal]))
    nameInA.set(other.name, name)
  }
  b.place = b.place.map((name) => nameInA.get(name) ?? name)
  b.place.forEach((name, i) => points.has(name) && b.position.set(fromMetres(b.bind, points.get(name)), 3 * i))
  for (const mesh of [a, b]) {
    mesh.shared = mesh.shared.map((normal, i) => (normals.has(mesh.place[i]) ? turnBack(mesh.bind, normals.get(mesh.place[i])) : normal))
  }
  return points.size
}

/** An edge, named by the places at its ends. */
const edgeName = (mesh, a, b) => [mesh.place[a], mesh.place[b]].sort().join('|')
const facing = (a, b, c) => cross(add(b, scale(a, -1)), add(c, scale(a, -1)))

/** Runs over the three edges of every triangle. */
function eachEdge({ triangles }, visit) {
  for (let i = 0; i < triangles.length; i++) visit(triangles[i], triangles[i % 3 === 2 ? i - 2 : i + 1], i - (i % 3))
}

/**
 * Gives a mesh a skirt along the edge where it meets another one: a narrow strip that goes on under the other's surface,
 * `metres` further and as much deeper. Two meshes never agree on a shared edge to the last bit, and through the gaps between
 * their pixels the background would show. Call it after joinPlaces and roundEdges.
 */
export function addSkirt(mesh, other, metres = 0.001) {
  const inOther = new Set(other.place)
  const count = mesh.place.length
  const uses = new Map()
  eachEdge(mesh, (a, b) => uses.set(edgeName(mesh, a, b), (uses.get(edgeName(mesh, a, b)) ?? 0) + 1))
  const rim = []
  eachEdge(mesh, (a, b) => {
    if (uses.get(edgeName(mesh, a, b)) === 1 && inOther.has(mesh.place[a]) && inOther.has(mesh.place[b])) rim.push([a, b])
  })
  const points = pointsOf(mesh)
  const sumByPlace = (entries) => {
    const sums = new Map()
    for (const [vertex, value] of entries) sums.set(mesh.place[vertex], add(sums.get(mesh.place[vertex]) ?? [0, 0, 0], value))
    return sums
  }
  // The mesh's own normals: the ones it shares with the other mesh cancel out where that is the inside of a collar.
  const normals = sumByPlace(rim.flat().map((vertex) => [vertex, turn(mesh.bind, at(mesh.normal, vertex))]))
  const outwards = sumByPlace(
    rim.flatMap(([a, b]) => {
      const along = add(points[b], scale(points[a], -1))
      return [a, b].map((end) => [end, unit(cross(along, unit(normals.get(mesh.place[end]))))])
    })
  )

  const hems = [...new Set(rim.flat())]
  const hemOf = new Map(hems.map((vertex, i) => [vertex, count + i]))
  const extend = (array, size) => Float64Array.from([...array, ...hems.flatMap((vertex) => [...array.slice(size * vertex, size * (vertex + 1))])])
  const position = extend(mesh.position, 3)
  hems.forEach((vertex, i) => {
    const [outward, up] = [outwards, normals].map((sums) => unit(sums.get(mesh.place[vertex])))
    const moved = add(points[vertex], scale(add(outward, scale(up, -1)), metres))
    position.set(fromMetres(mesh.bind, moved), 3 * (count + i))
  })
  return {
    ...mesh,
    triangles: Float64Array.from([...mesh.triangles, ...rim.flatMap(([a, b]) => [b, a, hemOf.get(a), b, hemOf.get(a), hemOf.get(b)])]),
    position,
    normal: extend(mesh.normal, 3),
    joints: extend(mesh.joints, 4),
    weights: extend(mesh.weights, 4),
    others: Object.fromEntries(Object.entries(mesh.others).map(([name, values]) => [name, extend(values, values.length / count)])),
    targets: mesh.targets.map((target) => Object.fromEntries(Object.entries(target).map(([name, values]) => [name, extend(values, 3)]))),
    place: [...mesh.place, ...hems.map((vertex) => `${mesh.place[vertex]} hem`)],
    shared: [...mesh.shared, ...hems.map((vertex) => mesh.shared[vertex])]
  }
}

/** The edges on which two faces meet at an angle sharper than `rim` (a cosine): a hem, or the rim of a sole. */
function rims(meshes, rim) {
  const faces = new Map()
  for (const mesh of meshes) {
    const points = pointsOf(mesh)
    eachEdge(mesh, (a, b, triangle) => {
      const face = unit(facing(...[0, 1, 2].map((k) => points[mesh.triangles[triangle + k]])))
      faces.set(edgeName(mesh, a, b), [...(faces.get(edgeName(mesh, a, b)) ?? []), face])
    })
  }
  return [...faces].filter(([, list]) => list.some((x) => list.some((y) => Math.hypot(...x) && Math.hypot(...y) && dot(x, y) < rim))).map(([name]) => name)
}

const away = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** The boxes of a centimetre, by name, that some points and the 2 mm around them reach into. */
function boxesOf(corners) {
  const [from, to] = [Math.min, Math.max].map((limit, side) => [0, 1, 2].map((k) => boxAt(limit(...corners.map((p) => p[k])) + (side ? 0.002 : -0.002))))
  const names = []
  for (let x = from[0]; x <= to[0]; x++) {
    for (let y = from[1]; y <= to[1]; y++) for (let z = from[2]; z <= to[2]; z++) names.push(`${x},${y},${z}`)
  }
  return names
}
const boxAt = (value) => Math.floor(value * 100)

/**
 * Points all over the triangles of some meshes, at most 2 mm apart. Returns a function that finds the ones around a
 * triangle, if that is one of those in `near`, for which the corners are given.
 */
function cover(meshes, near) {
  const boxes = new Map(near.flatMap(boxesOf).map((name) => [name, []]))
  for (const mesh of meshes) {
    const points = pointsOf(mesh)
    for (let i = 0; i < mesh.triangles.length; i += 3) {
      const ids = [0, 1, 2].map((k) => mesh.triangles[i + k])
      const [a, b, c] = ids.map((v) => points[v])
      if (!boxesOf([a, b, c]).some((name) => boxes.has(name))) continue
      const triangle = { places: mesh.place && ids.map((v) => mesh.place[v]), corners: [a, b, c], normal: unit(facing(a, b, c)) }
      const steps = Math.max(1, Math.ceil(Math.max(away(a, b), away(b, c), away(c, a)) / 0.002))
      for (let u = 0; u <= steps; u++) {
        for (let v = 0; v <= steps - u; v++) {
          const point = add(add(scale(a, 1 - (u + v) / steps), scale(b, u / steps)), scale(c, v / steps))
          boxes.get(point.map(boxAt).join())?.push({ point, triangle })
        }
      }
    }
  }
  return (corners) => boxesOf(corners).flatMap((name) => boxes.get(name))
}

/** How far a point is above a triangle, along `up`. Nothing if it is beside the triangle. */
function heightAbove(point, [a, b, c], up) {
  const side = (p, q) => dot(up, cross(add(q, scale(p, -1)), add(point, scale(p, -1))))
  const [wa, wb, wc] = [side(b, c), side(c, a), side(a, b)]
  const sum = wa + wb + wc
  if (!(sum > 0) || wa < 0 || wb < 0 || wc < 0) return undefined
  return dot(up, point) - (wa * dot(up, a) + wb * dot(up, b) + wc * dot(up, c)) / sum
}

/**
 * The edges that have to stay as they are because something touches them: hair, a ring, the other lip. Those are the edges
 * that one of the `layers` ends on, where a slit would open; those of a triangle that would come through a layer, or through
 * another part of its own mesh that lies on it; and those less than 1.2 mm from a part that faces them.
 */
function edgesInTouch(meshes, layers, middleOf, within) {
  const kept = new Set()
  const sides = [[0, 1], [1, 2], [2, 0]]
  /** The triangles of a mesh with an edge that is to be moved: nothing can touch the others that did not before. */
  const moved = new Map(meshes.map((mesh) => {
    const triangles = Array.from({ length: mesh.triangles.length / 3 }, (_, i) => [0, 1, 2].map((k) => mesh.triangles[3 * i + k]))
    return [mesh, triangles.filter((ids) => sides.some(([p, q]) => liftOf(mesh, middleOf(mesh, ids[p], ids[q]), ids[p], ids[q]) > within))]
  }))
  const around = cover([...layers, ...meshes], [...moved].flatMap(([{ bind, position }, triangles]) => triangles.map((ids) => ids.map((v) => toMetres(bind, at(position, v))))))
  for (const mesh of meshes) {
    const points = pointsOf(mesh)
    for (const layer of layers) {
      const twins = pointsOf(layer).map((point) => points.findIndex((other) => away(point, other) < 0.0003))
      eachEdge(layer, (a, b) => twins[a] >= 0 && twins[b] >= 0 && kept.add(edgeName(mesh, twins[a], twins[b])))
    }
    for (const ids of moved.get(mesh)) {
      const places = ids.map((v) => mesh.place[v])
      const names = sides.map(([p, q]) => edgeName(mesh, ids[p], ids[q]))
      const old = ids.map((v) => points[v])
      const up = unit(facing(...old))
      const [a, b, c] = old
      const [ab, bc, ca] = sides.map(([p, q]) => toMetres(mesh.bind, middleOf(mesh, ids[p], ids[q])))
      const parts = [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]
      const risen = Math.max(...[ab, bc, ca].map((middle) => dot(up, add(middle, scale(a, -1)))))
      const others = around(old).filter(({ triangle }) => !triangle.places?.some((place) => places.includes(place)))
      // Closer than 0.4 mm two surfaces flicker.
      const comesThrough = ({ point, triangle }) => {
        if (triangle.places && dot(triangle.normal, up) < 0.3) return false
        const before = dot(up, add(point, scale(a, -1)))
        if (before < -0.00005 || before > risen + 0.0004) return false
        return parts.some((part) => {
          const now = heightAbove(point, part, up)
          return now !== undefined && now < 0.0004 && now < before - 0.00002
        })
      }
      if (risen > 0.00002 && others.some(comesThrough)) names.forEach((name) => kept.add(name))
      const facingUs = new Set(others.map(({ triangle }) => triangle).filter(({ places, normal }) => places && dot(normal, up) < -0.2))
      sides.forEach(([p, q], k) => {
        const middle = scale(add(old[p], old[q]), 0.5)
        const isClose = ({ corners, normal }) => Math.abs(heightAbove(middle, corners, normal)) < 0.0012
        if ([...facingUs].some(isClose)) kept.add(names[k])
      })
    }
  }
  return kept
}

/** What one unit of a mesh is in metres. */
const unitOf = ({ bind }) => Math.hypot(bind[0], bind[1], bind[2])

/** How far a point is from the middle of an edge, in metres. */
const liftOf = (mesh, point, a, b) => away(point, scale(add(at(mesh.position, a), at(mesh.position, b)), 0.5)) * unitOf(mesh)

/**
 * How far the middle of an edge leaves the line between its ends, in metres, when a joint that holds one end more than the
 * other turns by a right angle. The middle hangs on the mean of their weights, so it moves by a quarter of the difference
 * times the length, times the distance that a right angle takes a point a metre away: the square root of 2.
 */
function bendOf(mesh, a, b) {
  const difference = new Map()
  for (const [end, sign] of [[a, 1], [b, -1]]) {
    const four = [0, 1, 2, 3].map((k) => 4 * end + k)
    const sum = four.reduce((total, k) => total + mesh.weights[k], 0)
    for (const k of four) difference.set(mesh.joints[k], (difference.get(mesh.joints[k]) ?? 0) + (sign * mesh.weights[k]) / sum)
  }
  const moved = [...difference.values()].reduce((total, value) => total + Math.abs(value), 0) / 2
  return (Math.SQRT2 / 4) * moved * away(at(mesh.position, a), at(mesh.position, b)) * unitOf(mesh)
}

/**
 * Where the new vertex between two vertices goes: towards the curve that the normals at both ends describe (Phong
 * tessellation). `curve` is how far: 0 is flat, 0.5 the arc of a circle. It stays in the middle where a curve would be
 * wrong: where the normals at the ends differ by more than `crease`, so a box keeps its shape; where two faces meet at an
 * angle sharper than `rim`; where something touches the edge, be it a part of these meshes or one of the `layers` that lie on
 * them; where it would turn one of the new triangles further than `fold` from the old one; and where `keep` says so. The
 * three limits are cosines.
 */
export function roundEdges(meshes, { curve, crease, rim, fold, within = 0, layers = [], keep = () => false }) {
  const straight = new Set(rims(meshes, rim))
  const middleOf = (mesh, a, b) => {
    const [pa, pb, na, nb] = [at(mesh.position, a), at(mesh.position, b), mesh.shared[a], mesh.shared[b]]
    const flat = scale(add(pa, pb), 0.5)
    if (dot(na, nb) <= crease || straight.has(edgeName(mesh, a, b)) || keep(mesh, a, b)) return flat
    // Straight out, between the two normals: sideways it would drag the texture along the edge.
    const lift = (curve * dot(add(pb, scale(pa, -1)), add(nb, scale(na, -1)))) / 4
    return add(flat, scale(add(na, nb), lift / 2))
  }
  for (const name of edgesInTouch(meshes, layers, middleOf, within)) straight.add(name)
  for (let found = true; found; ) {
    const before = straight.size
    for (const mesh of meshes) {
      for (let i = 0; i < mesh.triangles.length; i += 3) {
        const [a, b, c] = mesh.triangles.subarray(i, i + 3)
        const [pa, pb, pc] = [a, b, c].map((v) => at(mesh.position, v))
        const [ab, bc, ca] = [middleOf(mesh, a, b), middleOf(mesh, b, c), middleOf(mesh, c, a)]
        const old = facing(pa, pb, pc)
        if (!Math.hypot(...old)) continue
        const parts = [facing(pa, ab, ca), facing(ab, pb, bc), facing(ca, bc, pc), facing(ab, bc, ca)]
        if (parts.some((part) => dot(unit(part), unit(old)) < fold)) {
          for (const [from, to] of [[a, b], [b, c], [c, a]]) straight.add(edgeName(mesh, from, to))
        }
      }
    }
    found = straight.size > before
  }
  return middleOf
}

/**
 * Splits the triangles of a mesh along their edges: in four, or in fewer where `splits` leaves an edge whole. It has to
 * give the same answer for every copy of an edge. `weightUnit` is the whole that the skin weights of a vertex add up to.
 * `reweigh` may first move weight between the joints of a vertex: it gets a map of them and the vertex's place.
 */
export function split(mesh, middleOf, { splits = () => true, weightUnit = 255, reweigh = () => {} } = {}) {
  const count = mesh.shared.length
  // For each vertex of the result, the two source vertices it lies between.
  const ends = Array.from({ length: count }, (_, i) => [i, i])
  const middles = new Map()
  const middle = (a, b) => {
    const key = a < b ? a * count + b : b * count + a
    if (!middles.has(key)) middles.set(key, splits(mesh, a, b) ? ends.push([a, b]) - 1 : null)
    return middles.get(key)
  }
  const triangles = []
  for (let i = 0; i < mesh.triangles.length; i += 3) {
    const corners = mesh.triangles.subarray(i, i + 3)
    const halves = corners.map((_, k) => middle(corners[k], corners[(k + 1) % 3]) ?? -1)
    // Turned so that the whole edges, if there are any, come last.
    const whole = [0, 1, 2].filter((k) => halves[k] < 0)
    const first = whole.length === 1 ? whole[0] + 1 : whole.length === 2 ? [0, 1, 2].find((k) => halves[k] >= 0) : 0
    const [a, b, c] = [0, 1, 2].map((k) => corners[(first + k) % 3])
    const [ab, bc, ca] = [0, 1, 2].map((k) => halves[(first + k) % 3])
    if (whole.length === 0) triangles.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
    else if (whole.length === 1) triangles.push(ab, b, bc, a, ab, bc, a, bc, c)
    else if (whole.length === 2) triangles.push(a, ab, c, ab, b, c)
    else triangles.push(a, b, c)
  }

  const mean = (array, size) => ends.flatMap(([a, b]) => Array.from({ length: size }, (_, k) => (array[size * a + k] + array[size * b + k]) / 2))
  const position = ends.flatMap(([a, b]) => (a === b ? at(mesh.position, a) : middleOf(mesh, a, b)))
  const normal = ends.flatMap(([a, b]) => (a === b ? at(mesh.normal, a) : unit(add(at(mesh.normal, a), at(mesh.normal, b)))))
  const others = Object.fromEntries(Object.entries(mesh.others).map(([name, values]) => [name, mean(values, values.length / count)]))
  const targets = mesh.targets.map((target) => ({
    position: mean(target.position, 3),
    // Not the mean of the two changes: the change from this vertex's normal to its normal in the shape.
    ...(target.normal && {
      normal: ends.flatMap(([a, b], i) => {
        if (a === b) return at(target.normal, a)
        const [da, db] = [at(target.normal, a), at(target.normal, b)]
        if (![...da, ...db].some(Boolean)) return [0, 0, 0]
        const shaped = unit(add(unit(add(at(mesh.normal, a), da)), unit(add(at(mesh.normal, b), db))))
        return add(shaped, scale(at(normal, i), -1))
      })
    })
  }))

  // The four strongest bones of the two ends, in whole parts that add up to the unit.
  const joints = []
  const weights = []
  ends.forEach(([a, b], vertex) => {
    const total = new Map()
    for (const end of [a, b]) {
      for (let k = 4 * end; k < 4 * end + 4; k++) {
        if (mesh.weights[k] > 0) total.set(mesh.joints[k], (total.get(mesh.joints[k]) ?? 0) + mesh.weights[k])
      }
    }
    reweigh(total, at(position, vertex))
    const strongest = [...total].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 4)
    const sum = strongest.reduce((s, [, weight]) => s + weight, 0)
    const parts = strongest.map(([, weight]) => Math.round((weightUnit * weight) / sum))
    parts[0] += weightUnit - parts.reduce((s, part) => s + part, 0)
    for (let k = 0; k < 4; k++) {
      joints.push(strongest[k]?.[0] ?? 0)
      weights.push(parts[k] ?? 0)
    }
  })
  // For the steps after this one: a skirt finds the edge of the mesh by the places.
  const place = ends.map(([a, b]) => (a === b ? mesh.place[a] : edgeName(mesh, a, b)))
  const shared = ends.map(([a, b]) => (a === b ? mesh.shared[a] : unit(add(mesh.shared[a], mesh.shared[b]))))
  return { triangles: Float64Array.from(triangles), position, normal, others, joints, weights, targets, place, shared }
}

/**
 * Rounds and splits some meshes where one can see their corners. An edge gets a new vertex in its middle if the rounding would
 * move that by more than `within` metres, or if it would leave the line between the ends by more than `bend` metres when a
 * joint turns by a right angle: a whole edge spans the fold of an elbow like a web. The others stay whole. 0.3 mm is under a
 * pixel on a 4K screen with the camera as close as it comes, a metre. The halves of an edge are not split again, although
 * they can still be a little off the curve: where parts lie close together, or beside an edge that is kept straight, a second
 * round opens slits and leaves teeth in the outline. `splits` can refuse an edge, and the other options are those of roundEdges.
 */
export function refine(meshes, { within = 0.0003, bend = 0.001, splits = () => true, ...limits }) {
  const middleOf = roundEdges(meshes, { ...limits, within })
  // By name, or the two sides of a seam or a join could differ and leave a hole.
  const bent = new Set()
  for (const mesh of meshes) eachEdge(mesh, (a, b) => bendOf(mesh, a, b) > bend && bent.add(edgeName(mesh, a, b)))
  const isOff = (mesh, a, b) => bent.has(edgeName(mesh, a, b)) || liftOf(mesh, middleOf(mesh, a, b), a, b) > within
  return meshes.map((mesh) => ({ ...mesh, ...split(mesh, middleOf, { splits: (...edge) => splits(...edge) && isOff(...edge), weightUnit: 2 ** 20 }) }))
}

/**
 * Shares what hangs on one bone among a chain of joints spaced evenly along it, the bone's own joint among them: a
 * vertex part of the way along hangs on the two it lies between. For `split`'s `reweigh`. `toBone` takes a point to the
 * bone's own space, where the bone runs along +y for `length`.
 */
export const shareAlong = ({ joint, chain, toBone, length }) => (total, point) => {
  const weight = total.get(joint)
  if (!weight) return
  const along = Math.min(Math.max(toMetres(toBone, point)[1] / length, 0), 1) * (chain.length - 1)
  const before = Math.min(Math.floor(along), chain.length - 2)
  total.delete(joint)
  for (const [link, share] of [[before, before + 1 - along], [before + 1, along - before]]) {
    if (share > 0) total.set(chain[link], (total.get(chain[link]) ?? 0) + weight * share)
  }
}

// ---- Writing -------------------------------------------------------------------------------------------------------

/** Collects the numbers and images of a new GLB. */
export class GlbWriter {
  accessors = []
  bufferViews = []
  #chunks = []
  #length = 0
  #unpackedLength = 0

  addBytes(bytes) {
    const byteOffset = this.#length
    this.#chunks.push(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), Buffer.alloc(-bytes.byteLength & 3))
    this.#length += bytes.byteLength + (-bytes.byteLength & 3)
    return byteOffset
  }

  #addPackedView(bytes, count, byteStride, mode, { filter, ...view } = {}) {
    const packed = MeshoptEncoder.encodeGltfBuffer(bytes, count, byteStride, mode)
    const byteOffset = this.#unpackedLength
    this.#unpackedLength += bytes.byteLength + (-bytes.byteLength & 3)
    this.bufferViews.push({
      buffer: 1,
      byteOffset,
      byteLength: bytes.byteLength,
      ...view,
      extensions: {
        EXT_meshopt_compression: {
          buffer: 0,
          byteOffset: this.addBytes(packed),
          byteLength: packed.byteLength,
          mode,
          ...(filter && { filter }),
          byteStride,
          count
        }
      }
    })
    return this.bufferViews.length - 1
  }

  /** The least and the most of each component, which glTF asks for on positions. */
  #bounds(numbers, size) {
    const range = (pick) =>
      Array.from({ length: size }, (_, k) => {
        let best = numbers[k]
        for (let i = k; i < numbers.length; i += size) best = pick(best, numbers[i])
        return best
      })
    return { max: range(Math.max), min: range(Math.min) }
  }

  /** Stores an attribute's numbers as they are. Each vertex takes a multiple of four bytes, as glTF asks. */
  addAttribute(numbers, type, componentType, { normalized, bounds, target = 34962 } = {}) {
    const size = SIZES[type]
    const count = numbers.length / size
    const accessor = { type, componentType, count, ...(normalized && { normalized }), ...(bounds && this.#bounds(numbers, size)) }
    const ArrayType = ARRAYS[componentType]
    const byteStride = Math.ceil((size * ArrayType.BYTES_PER_ELEMENT) / 4) * 4
    const width = byteStride / ArrayType.BYTES_PER_ELEMENT
    const packed = new ArrayType(count * width)
    for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) packed[i * width + k] = numbers[i * size + k]
    accessor.bufferView = this.#addPackedView(new Uint8Array(packed.buffer), count, byteStride, 'ATTRIBUTES', {
      ...(target && { target, byteStride })
    })
    return this.accessors.push(accessor) - 1
  }

  addNormalized(values, type, componentType, options) {
    const whole = values.map((value) => Math.round(Math.min(Math.max(value, -1), 1) * UNIT[componentType]))
    return this.addAttribute(whole, type, componentType, { normalized: true, ...options })
  }

  /** Floats of which only `bits` bits are kept, so that they pack well. */
  addFloats(values, type, bits, { bounds, mode = 'SharedVector' } = {}) {
    const size = SIZES[type]
    const count = values.length / size
    const bytes = MeshoptEncoder.encodeFilterExp(new Float32Array(values), count, 4 * size, bits, mode)
    const bufferView = this.#addPackedView(bytes, count, 4 * size, 'ATTRIBUTES', { filter: 'EXPONENTIAL', target: 34962, byteStride: 4 * size })
    const accessor = { type, componentType: F32, count, bufferView }
    if (bounds) {
      const kept = bytes.slice()
      MeshoptDecoder.decodeGltfBuffer(kept, count, 4 * size, MeshoptEncoder.encodeGltfBuffer(bytes, count, 4 * size, 'ATTRIBUTES'), 'ATTRIBUTES', 'EXPONENTIAL')
      Object.assign(accessor, this.#bounds(new Float32Array(kept.buffer), size))
    }
    return this.accessors.push(accessor) - 1
  }

  addTriangles(triangles, vertexCount) {
    if (vertexCount > 65535) throw new Error(`${vertexCount} vertices do not fit 16-bit indices`)
    const bytes = new Uint8Array(new Uint16Array(triangles).buffer)
    const bufferView = this.#addPackedView(bytes, triangles.length, 2, 'TRIANGLES', { target: 34963 })
    return this.accessors.push({ type: 'SCALAR', componentType: U16, count: triangles.length, bufferView }) - 1
  }

  addImage({ name, mimeType, bytes }) {
    this.bufferViews.push({ buffer: 0, byteOffset: this.addBytes(bytes), byteLength: bytes.byteLength })
    return { name, mimeType, bufferView: this.bufferViews.length - 1 }
  }

  /** Writes the file, and returns its triangle count and size. */
  save(path, json) {
    json.accessors = this.accessors
    json.bufferViews = this.bufferViews
    json.buffers = [
      { byteLength: this.#length },
      { byteLength: this.#unpackedLength, extensions: { EXT_meshopt_compression: { fallback: true } } }
    ]
    const text = Buffer.from(JSON.stringify(json))
    const jsonChunk = Buffer.concat([text, Buffer.alloc(-text.length & 3, ' ')])
    const bytes = 28 + jsonChunk.length + this.#length
    const header = Buffer.alloc(20)
    header.write('glTF', 0)
    header.writeUInt32LE(2, 4)
    header.writeUInt32LE(bytes, 8)
    header.writeUInt32LE(jsonChunk.length, 12)
    header.write('JSON', 16)
    const binHeader = Buffer.alloc(8)
    binHeader.writeUInt32LE(this.#length, 0)
    binHeader.write('BIN\0', 4)
    writeFileSync(path, Buffer.concat([header, jsonChunk, binHeader, ...this.#chunks]))
    const primitives = json.meshes.flatMap((mesh) => mesh.primitives)
    return { bytes, triangles: primitives.reduce((sum, { indices }) => sum + this.accessors[indices].count / 3, 0) }
  }
}

/** Puts the vertices of a mesh in the order its triangles use them, which packs smaller and draws faster. */
export function sortVertices(triangles) {
  const indices = new Uint32Array(triangles)
  const [order, count] = MeshoptEncoder.reorderMesh(indices, true, true)
  const sorted = (values, size) => {
    const result = new Array(count * size)
    order.forEach((to, from) => {
      if (to !== 0xffffffff) for (let k = 0; k < size; k++) result[to * size + k] = values[from * size + k]
    })
    return result
  }
  return { indices, count, sorted }
}

/** A square PNG, white, with this alpha: what KHR_materials_specular reads as the strength of the reflection. */
export function alphaPng(alpha, size) {
  const rows = Buffer.alloc(size * (1 + 4 * size), 255)
  for (let y = 0; y < size; y++) {
    const row = y * (1 + 4 * size)
    rows[row] = 0
    for (let x = 0; x < size; x++) rows[row + 4 * x + 4] = alpha[y * size + x]
  }
  const chunk = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data])
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)]
    length.writeUInt32BE(data.length)
    check.writeUInt32BE(crc32(body))
    return Buffer.concat([length, body, check])
  }
  const header = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 6, 0, 0, 0]) // 8 bits, RGBA
  header.writeUInt32BE(size, 0)
  header.writeUInt32BE(size, 4)
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
