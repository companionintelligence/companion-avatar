#!/usr/bin/env node
/**
 * Repair Aria, the avatar Companion Intelligence made with Human Generator.
 *
 *   node scripts/repair-aria-vrm.mjs <in.vrm> <out.vrm>
 *
 * assets/avatars/humgen-aria-03.vrm is built from the file it replaces, in half a minute, with the same bytes every time:
 *
 *   git show 016aea5:assets/avatars/humgen-aria-02.vrm > in.vrm
 *   node scripts/repair-aria-vrm.mjs in.vrm assets/avatars/humgen-aria-03.vrm
 *
 * All of it comes out of that file or is drawn here: nothing else of Human Generator's is used.
 *
 * What was wrong in the file, and what this does about it:
 *
 * - Hair, brows, lashes: how solid they are was stored upside down, their nodes had been turned and moved along with the
 *   posed skeleton, and the picture of the strands had been shrunk until no strand was left. The meshes go back onto the
 *   head, and pictures of fine hairs are drawn for them.
 * - The "white tongue": the skin that lines the mouth mirrored the studio's ceiling, and one saw it because the lower
 *   teeth and the tongue did not follow the jaw. Now they do, and only the front teeth and gums still reflect.
 * - Shoes: the mask that tells suede, sole and laces apart was used as their colour. They are painted from it.
 * - Eyes: 2.5 mm too low and 2.2 mm too deep, the iris without its colour, no shapes to look around with, and a shell
 *   around them that drew nothing.
 * - Skin: equally glossy everywhere, so the rims of the lids, lips and nostrils shone white. A picture of the shade the
 *   head casts on itself, and one of pores, take the place of that.
 * - Dress: so light that its folds were lost, with the shoulders standing through a jagged neckline.
 * - Stripes: every material was drawn from both sides, for which the app's shadow map threw a pattern of stripes on the
 *   skin and the dress. Now only the hair and the lashes are; the dress has a real inside where one can look into it.
 * - Expressions: aa and ee added up four or five sounds, a closed mouth pushed the lips through each other, 19 of the 52
 *   ARKit names were missing, and brows, lashes and eyes stayed where they were when the face moved.
 *
 * The skeleton, the humanoid bones, the twist constraints and the licence data are copied as they are.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { crc32, deflateSync, inflateSync } from 'node:zlib'

const [source, destination] = process.argv.slice(2)
if (!source || !destination) {
  console.error('usage: node scripts/repair-aria-vrm.mjs <in.vrm> <out.vrm>')
  process.exit(1)
}

// ---------------------------------------------------------------- the look, in one place
/** sRGB bytes: a dark brown. */
const HAIR = [48, 35, 27]
const LASHES = [16, 12, 10]
const SUEDE = [74, 52, 40]
const SOLE = [36, 28, 24]
const LACES = [48, 34, 27]
/** Tints (linear). HumGen draws the iris and the dress in a neutral tone and colours them itself; the export lost that. */
const IRIS = [0.26, 0.155, 0.09]
const EYE_WHITE = [0.6, 0.565, 0.535]
const DRESS = [0.46, 0.44, 0.41]
/** Height above the floor, in metres, from which the open skin is drawn as finely as the face. */
const CHEST = 1.36
/** The eyeballs sat 2.5 mm too low and 2.2 mm too deep behind the lids. Any further and a blink would not cover them. */
const EYE_MOVE = [0, 0.0025, 0.0022]

// ---------------------------------------------------------------- vectors
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const length = (a) => Math.hypot(a[0], a[1], a[2])
const unit = (a) => scale(a, 1 / Math.max(length(a), 1e-12))
const mix = (a, b, t) => a + (b - a) * t
const clamp = (x, low = 0, high = 1) => Math.min(high, Math.max(low, x))
const smooth = (low, high, x) => {
  const t = clamp((x - low) / (high - low))
  return t * t * (3 - 2 * t)
}
const at = (array, i) => [array[3 * i], array[3 * i + 1], array[3 * i + 2]]
const put = (array, i, v) => {
  array[3 * i] = v[0]
  array[3 * i + 1] = v[1]
  array[3 * i + 2] = v[2]
}
/** Turn `v` by `angle` about a unit axis. */
const turn = (v, axis, angle) => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return add(add(scale(v, c), scale(cross(axis, v), s)), scale(axis, dot(axis, v) * (1 - c)))
}
const linear = (byte) => (byte <= 10.31475 ? byte / 3294.6 : ((byte / 255 + 0.055) / 1.055) ** 2.4)
const toSrgb = (x) => 255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)
/** The same numbers on every run. */
const randomFrom = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// ---------------------------------------------------------------- reading the file
function readGlb(path) {
  const buffer = readFileSync(path)
  if (buffer.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path}: not a GLB`)
  const jsonLength = buffer.readUInt32LE(12)
  const start = 20 + jsonLength + 8
  return { json: JSON.parse(buffer.subarray(20, 20 + jsonLength).toString('utf8')), bin: buffer.subarray(start, start + buffer.readUInt32LE(20 + jsonLength)) }
}
const { json, bin } = readGlb(source)
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
const WIDTHS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

function readRun(view, offset, Type, width, count) {
  const { byteOffset = 0, byteStride = width * Type.BYTES_PER_ELEMENT } = json.bufferViews[view]
  const out = new Type(width * count)
  const bytes = new Uint8Array(out.buffer)
  const row = width * Type.BYTES_PER_ELEMENT
  for (let i = 0; i < count; i++) bytes.set(bin.subarray(byteOffset + offset + i * byteStride, byteOffset + offset + i * byteStride + row), i * row)
  return out
}
/** An accessor's numbers, sparse values filled in and normalised integers turned into fractions. */
function read(index) {
  const { bufferView, byteOffset = 0, componentType, type, count, sparse, normalized } = json.accessors[index]
  const Type = TYPES[componentType]
  const width = WIDTHS[type]
  const values = bufferView === undefined ? new Type(width * count) : readRun(bufferView, byteOffset, Type, width, count)
  if (sparse) {
    const places = readRun(sparse.indices.bufferView, sparse.indices.byteOffset ?? 0, TYPES[sparse.indices.componentType], 1, sparse.count)
    const rows = readRun(sparse.values.bufferView, sparse.values.byteOffset ?? 0, Type, width, sparse.count)
    places.forEach((place, i) => values.set(rows.subarray(i * width, (i + 1) * width), place * width))
  }
  return normalized ? Float32Array.from(values, (x) => x / (2 ** (8 * Type.BYTES_PER_ELEMENT) - 1)) : values
}
const imageBytes = (index) => {
  const { byteOffset = 0, byteLength } = json.bufferViews[json.images[index].bufferView]
  return bin.subarray(byteOffset, byteOffset + byteLength)
}

/** One primitive with its numbers: attributes, triangles, and face shapes by name. */
function readPart(meshIndex, primitiveIndex) {
  const mesh = json.meshes[meshIndex]
  const primitive = mesh.primitives[primitiveIndex]
  const names = mesh.extras?.targetNames ?? []
  return {
    attributes: Object.fromEntries(Object.entries(primitive.attributes).map(([name, accessor]) => [name, read(accessor)])),
    triangles: Uint32Array.from(read(primitive.indices)),
    shapes: new Map((primitive.targets ?? []).map(({ POSITION, NORMAL }, i) => [names[i], { move: read(POSITION), turn: NORMAL === undefined ? new Float32Array(3 * json.accessors[POSITION].count) : read(NORMAL) }])),
    weights: new Map(names.map((name, i) => [name, mesh.weights?.[i] ?? 0])),
    material: primitive.material
  }
}
const nodeNamed = (name) => {
  const index = json.nodes.findIndex((node) => node.name === name)
  if (index < 0) throw new Error(`${source}: no node called ${name}`)
  return index
}
const NODES = Object.fromEntries(
  Object.entries({
    head: 'head', leftEye: 'eyeball.L', rightEye: 'eyeball.R', body: 'HG_Body', hair: 'Haircards', eyes: 'HG_Eyes', brows: 'HG_Haircap_Brows',
    lashes: 'HG_Haircap_Eyelashes', lowerTeeth: 'HG_TeethLower', upperTeeth: 'HG_TeethUpper', dress: 'HG_Dress.001', shoes: 'HG_Suede_Dress_Shoe_Female.001'
  }).map(([key, name]) => [key, nodeNamed(name)])
)
const part = (node, primitive = 0) => readPart(json.nodes[node].mesh, primitive)

/** Where a joint is at rest, in metres. The joints above the head are only ever turned and moved, never scaled. */
const parents = new Map(json.nodes.flatMap((node, i) => (node.children ?? []).map((child) => [child, i])))
function placeOf(node) {
  const rotate = ([x, y, z, w], v) => {
    const q = [x, y, z]
    const t = scale(cross(q, v), 2)
    return add(add(v, scale(t, w)), cross(q, t))
  }
  let point = [0, 0, 0]
  for (let i = node; i !== undefined; i = parents.get(i)) {
    const { translation = [0, 0, 0], rotation = [0, 0, 0, 1] } = json.nodes[i]
    point = add(rotate(rotation, point), translation)
  }
  return point
}

// ---------------------------------------------------------------- PNG
function readPng(bytes) {
  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  const channels = { 0: 1, 2: 3, 4: 2, 6: 4 }[bytes[25]]
  if (bytes[24] !== 8 || !channels || bytes[28]) throw new Error('only plain 8-bit PNGs are read here')
  const data = []
  for (let p = 8; p < bytes.length; p += 12 + bytes.readUInt32BE(p)) {
    if (bytes.toString('latin1', p + 4, p + 8) === 'IDAT') data.push(bytes.subarray(p + 8, p + 8 + bytes.readUInt32BE(p)))
  }
  const raw = inflateSync(Buffer.concat(data))
  const row = width * channels
  const pixels = new Uint8Array(row * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (row + 1)]
    for (let i = 0; i < row; i++) {
      const left = i >= channels ? pixels[y * row + i - channels] : 0
      const up = y ? pixels[(y - 1) * row + i] : 0
      const corner = y && i >= channels ? pixels[(y - 1) * row + i - channels] : 0
      const guess = [0, left, up, (left + up) >> 1, paeth(left, up, corner)][filter]
      pixels[y * row + i] = raw[y * (row + 1) + 1 + i] + guess
    }
  }
  return { width, height, channels, pixels }
}
function paeth(left, up, corner) {
  const p = left + up - corner
  const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)]
  return a <= b && a <= c ? left : b <= c ? up : corner
}
function writePng({ width, height, channels, pixels }) {
  const row = width * channels
  const rows = Buffer.alloc(height * (row + 1))
  const tries = [0, 1, 2, 3, 4].map(() => Buffer.alloc(row))
  for (let y = 0; y < height; y++) {
    const cost = [0, 0, 0, 0, 0]
    for (let i = 0; i < row; i++) {
      const here = pixels[y * row + i]
      const left = i >= channels ? pixels[y * row + i - channels] : 0
      const up = y ? pixels[(y - 1) * row + i] : 0
      const corner = y && i >= channels ? pixels[(y - 1) * row + i - channels] : 0
      const guesses = [0, left, up, (left + up) >> 1, paeth(left, up, corner)]
      for (let f = 0; f < 5; f++) {
        const byte = (here - guesses[f]) & 255
        tries[f][i] = byte
        cost[f] += byte < 128 ? byte : 256 - byte
      }
    }
    const best = cost.indexOf(Math.min(...cost))
    rows[y * (row + 1)] = best
    tries[best].copy(rows, y * (row + 1) + 1)
  }
  const chunk = (name, body) => {
    const out = Buffer.alloc(12 + body.length)
    out.writeUInt32BE(body.length, 0)
    out.write(name, 4, 'latin1')
    body.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length)
    return out
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, { 1: 0, 3: 2, 4: 6 }[channels], 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

// ---------------------------------------------------------------- drawing hair
/** A picture of hairs: `level` is a hair's brightness and `cover` how much of the pixel is hair. */
function newCanvas(width, height, level = 0.7) {
  return { width, height, level: new Float32Array(width * height).fill(level), cover: new Float32Array(width * height) }
}
/** Draw one hair along `points` ([x, y, half width] in pixels), brighter along its middle, and only inside `box`. */
function drawHair(canvas, points, { level = 1, opacity = 1, box = [0, 0, canvas.width, canvas.height] } = {}) {
  const reach = Math.max(...points.map(([, , w]) => w)) + 1
  const x0 = Math.max(box[0], Math.floor(Math.min(...points.map(([x]) => x)) - reach))
  const x1 = Math.min(box[2] - 1, Math.ceil(Math.max(...points.map(([x]) => x)) + reach))
  const y0 = Math.max(box[1], Math.floor(Math.min(...points.map(([, y]) => y)) - reach))
  const y1 = Math.min(box[3] - 1, Math.ceil(Math.max(...points.map(([, y]) => y)) + reach))
  const wide = x1 - x0 + 1
  if (wide <= 0 || y1 < y0) return
  // Where this hair is, and how bright, before it goes over what is there: its pieces overlap at their ends
  const cover = new Float32Array(wide * (y1 - y0 + 1))
  const shade = new Float32Array(cover.length)
  for (let k = 0; k + 1 < points.length; k++) {
    const [ax, ay, aw] = points[k]
    const [bx, by, bw] = points[k + 1]
    const [dx, dy] = [bx - ax, by - ay]
    const far = Math.max(aw, bw) + 1
    for (let y = Math.max(y0, Math.floor(Math.min(ay, by) - far)); y <= Math.min(y1, Math.max(ay, by) + far); y++)
      for (let x = Math.max(x0, Math.floor(Math.min(ax, bx) - far)); x <= Math.min(x1, Math.max(ax, bx) + far); x++) {
        const t = clamp(((x + 0.5 - ax) * dx + (y + 0.5 - ay) * dy) / Math.max(dx * dx + dy * dy, 1e-9))
        const w = mix(aw, bw, t)
        const [ex, ey] = [x + 0.5 - ax - t * dx, y + 0.5 - ay - t * dy]
        const d = Math.sqrt(ex * ex + ey * ey)
        const here = clamp(w + 0.5 - d) * Math.min(1, w / 0.5)
        const spot = (y - y0) * wide + x - x0
        if (here <= cover[spot]) continue
        cover[spot] = here
        shade[spot] = 1 - 0.35 * Math.min(1, d / Math.max(w, 0.5)) ** 2
      }
  }
  cover.forEach((here, spot) => {
    if (!here) return
    const i = (y0 + Math.floor(spot / wide)) * canvas.width + x0 + (spot % wide)
    const over = here * opacity
    const total = over + canvas.cover[i] * (1 - over)
    canvas.level[i] = (level * shade[spot] * over + canvas.level[i] * canvas.cover[i] * (1 - over)) / Math.max(total, 1e-6)
    canvas.cover[i] = total
  })
}
/** Fill the pixels without hair with their neighbours' brightness, so a smaller copy has no dark rim. */
function bleed(canvas, rounds = 8) {
  const { width, height, level, cover } = canvas
  let known = Uint8Array.from(cover, (c) => (c > 0.02 ? 1 : 0))
  for (let round = 0; round < rounds; round++) {
    const next = Uint8Array.from(known)
    for (let i = 0; i < level.length; i++) {
      if (known[i]) continue
      let sum = 0
      let count = 0
      for (const j of [i - 1, i + 1, i - width, i + width]) {
        if (j < 0 || j >= width * height || !known[j]) continue
        sum += level[j]
        count++
      }
      if (!count) continue
      level[i] = sum / count
      next[i] = 1
    }
    known = next
  }
}
/** The canvas as an RGBA picture of one hair colour, given as sRGB bytes. */
function paint(canvas, colour) {
  const pixels = new Uint8Array(canvas.level.length * 4)
  const base = colour.map(linear)
  canvas.level.forEach((level, i) => {
    for (let c = 0; c < 3; c++) pixels[4 * i + c] = Math.round(clamp(toSrgb(base[c] * level), 0, 255))
    pixels[4 * i + 3] = Math.round(255 * canvas.cover[i])
  })
  return { width: canvas.width, height: canvas.height, channels: 4, pixels }
}

// ---------------------------------------------------------------- the skin of the head as a surface
/** Finds the nearest point of a triangle mesh: which triangle, where in it, and how far outside the skin. */
function surface(positions, normals, triangles, cell = 0.01) {
  const grid = new Map()
  const key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512)
  const count = triangles.length / 3
  for (let t = 0; t < count; t++) {
    const corners = [0, 1, 2].map((k) => at(positions, triangles[3 * t + k]))
    const low = [0, 1, 2].map((c) => Math.floor(Math.min(...corners.map((p) => p[c])) / cell))
    const high = [0, 1, 2].map((c) => Math.floor(Math.max(...corners.map((p) => p[c])) / cell))
    for (let x = low[0]; x <= high[0]; x++)
      for (let y = low[1]; y <= high[1]; y++)
        for (let z = low[2]; z <= high[2]; z++) {
          const k = key(x, y, z)
          if (!grid.has(k)) grid.set(k, [])
          grid.get(k).push(t)
        }
  }
  const nearestIn = (p, t) => {
    const [a, b, c] = [0, 1, 2].map((k) => at(positions, triangles[3 * t + k]))
    const [ab, ac, ap] = [sub(b, a), sub(c, a), sub(p, a)]
    const [d1, d2] = [dot(ab, ap), dot(ac, ap)]
    if (d1 <= 0 && d2 <= 0) return [1, 0, 0]
    const bp = sub(p, b)
    const [d3, d4] = [dot(ab, bp), dot(ac, bp)]
    if (d3 >= 0 && d4 <= d3) return [0, 1, 0]
    const vc = d1 * d4 - d3 * d2
    if (vc <= 0 && d1 >= 0 && d3 <= 0) return [1 - d1 / (d1 - d3), d1 / (d1 - d3), 0]
    const cp = sub(p, c)
    const [d5, d6] = [dot(ab, cp), dot(ac, cp)]
    if (d6 >= 0 && d5 <= d6) return [0, 0, 1]
    const vb = d5 * d2 - d1 * d6
    if (vb <= 0 && d2 >= 0 && d6 <= 0) return [1 - d2 / (d2 - d6), 0, d2 / (d2 - d6)]
    const va = d3 * d6 - d5 * d4
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6))
      return [0, 1 - w, w]
    }
    const total = 1 / (va + vb + vc)
    return [1 - (vb + vc) * total, vb * total, vc * total]
  }
  const blend = (values, t, share) => [0, 1, 2].reduce((sum, k) => add(sum, scale(at(values, triangles[3 * t + k]), share[k])), [0, 0, 0])
  return {
    blend,
    nearest(p) {
      const home = p.map((x) => Math.floor(x / cell))
      let best = null
      for (let ring = 0; ring < 12; ring++) {
        for (let x = -ring; x <= ring; x++)
          for (let y = -ring; y <= ring; y++)
            for (let z = -ring; z <= ring; z++) {
              if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) !== ring) continue
              for (const t of grid.get(key(home[0] + x, home[1] + y, home[2] + z)) ?? []) {
                const share = nearestIn(p, t)
                const point = blend(positions, t, share)
                const distance = length(sub(p, point))
                if (!best || distance < best.distance) best = { triangle: t, share, point, distance }
              }
            }
        if (best && best.distance <= ring * cell) break
      }
      if (!best) throw new Error('nothing near this point')
      best.normal = unit(blend(normals, best.triangle, best.share))
      best.height = Math.sign(dot(sub(p, best.point), best.normal)) * best.distance
      return best
    }
  }
}

/** Tells whether anything stands within `reach` of a point in a direction: all the triangles, in a tree of boxes. */
function tracer(parts) {
  const corners = []
  for (const { attributes: { POSITION }, triangles } of parts) for (const i of triangles) corners.push(POSITION[3 * i], POSITION[3 * i + 1], POSITION[3 * i + 2])
  const place = Float64Array.from(corners)
  const order = Uint32Array.from({ length: place.length / 9 }, (_, i) => i)
  const boxes = []
  const links = [] // two numbers a box: its triangles (first, count), or its halves (-first box, second box)
  const build = (first, count) => {
    const box = links.length / 2
    const low = [Infinity, Infinity, Infinity]
    const high = [-Infinity, -Infinity, -Infinity]
    for (let k = first; k < first + count; k++)
      for (let c = 0; c < 9; c++) {
        const x = place[9 * order[k] + c]
        if (x < low[c % 3]) low[c % 3] = x
        if (x > high[c % 3]) high[c % 3] = x
      }
    boxes.push(...low, ...high)
    links.push(first, count)
    if (count <= 6) return box
    const axis = [0, 1, 2].reduce((a, b) => (high[b] - low[b] > high[a] - low[a] ? b : a))
    order.subarray(first, first + count).sort((a, b) => place[9 * a + axis] + place[9 * a + 3 + axis] + place[9 * a + 6 + axis] - place[9 * b + axis] - place[9 * b + 3 + axis] - place[9 * b + 6 + axis])
    const half = count >> 1
    links[2 * box] = -build(first, half)
    links[2 * box + 1] = build(first + half, count - half)
    return box
  }
  build(0, order.length)
  const tree = Float64Array.from(boxes)
  const stack = new Int32Array(64)
  return ([px, py, pz], [dx, dy, dz], reach) => {
    const [ix, iy, iz] = [1 / dx, 1 / dy, 1 / dz]
    let top = 0
    stack[top++] = 0
    while (top) {
      const box = stack[--top]
      const [x0, x1] = [(tree[6 * box] - px) * ix, (tree[6 * box + 3] - px) * ix]
      const [y0, y1] = [(tree[6 * box + 1] - py) * iy, (tree[6 * box + 4] - py) * iy]
      const [z0, z1] = [(tree[6 * box + 2] - pz) * iz, (tree[6 * box + 5] - pz) * iz]
      const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0)
      const far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), reach)
      if (near > far) continue
      const [a, b] = [links[2 * box], links[2 * box + 1]]
      if (a < 0) {
        stack[top++] = -a
        stack[top++] = b
        continue
      }
      for (let k = a; k < a + b; k++) {
        const t = 9 * order[k]
        const [ax, ay, az] = [place[t], place[t + 1], place[t + 2]]
        const [ux, uy, uz] = [place[t + 3] - ax, place[t + 4] - ay, place[t + 5] - az]
        const [vx, vy, vz] = [place[t + 6] - ax, place[t + 7] - ay, place[t + 8] - az]
        const [hx, hy, hz] = [dy * vz - dz * vy, dz * vx - dx * vz, dx * vy - dy * vx]
        const det = ux * hx + uy * hy + uz * hz
        if (Math.abs(det) < 1e-18) continue
        const [sx, sy, sz] = [px - ax, py - ay, pz - az]
        const u = (sx * hx + sy * hy + sz * hz) / det
        if (u < 0 || u > 1) continue
        const [qx, qy, qz] = [sy * uz - sz * uy, sz * ux - sx * uz, sx * uy - sy * ux]
        const v = (dx * qx + dy * qy + dz * qz) / det
        if (v < 0 || u + v > 1) continue
        const distance = (vx * qx + vy * qy + vz * qz) / det
        if (distance > 0 && distance < reach) return true
      }
    }
    return false
  }
}
/** An even spread of directions over a ball. */
const DIRECTIONS = Array.from({ length: 180 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 180
  const r = Math.sqrt(1 - y * y)
  return [r * Math.cos(i * 2.39996323), y, r * Math.sin(i * 2.39996323)]
})
/** How much of the sky each vertex sees, from 0 (none) to 1 (all of its half). */
function openness({ attributes: { POSITION, NORMAL } }, blocked, reach, start = 0.0004) {
  return Float32Array.from({ length: POSITION.length / 3 }, (_, i) => {
    const normal = at(NORMAL, i)
    const from = add(at(POSITION, i), scale(normal, start))
    let [seen, all] = [0, 0]
    for (const direction of DIRECTIONS) {
      const weight = dot(direction, normal)
      if (weight <= 0.02) continue
      all += weight
      if (!blocked(from, direction, reach)) seen += weight
    }
    return seen / all
  })
}
/** A part with some of its shapes switched on; those it does not have are passed over. */
function posed(whole, pose) {
  const POSITION = Float32Array.from(whole.attributes.POSITION)
  const NORMAL = Float32Array.from(whole.attributes.NORMAL)
  for (const [name, weight] of Object.entries(pose)) {
    if (!whole.shapes.has(name)) continue
    const { move, turn: turned } = whole.shapes.get(name)
    for (let i = 0; i < POSITION.length; i++) {
      POSITION[i] += weight * move[i]
      NORMAL[i] += weight * turned[i]
    }
  }
  for (let i = 0; i < NORMAL.length / 3; i++) put(NORMAL, i, unit(at(NORMAL, i)))
  return { ...whole, attributes: { ...whole.attributes, POSITION, NORMAL } }
}
/** Paint numbers that belong to vertices over a square picture, by the part's own picture coordinates, and past its edges. */
function spread({ triangles }, uv, values, size, width, margin = 6) {
  const out = new Float32Array(size * size * width)
  let known = new Uint8Array(size * size)
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = triangles.subarray(t, t + 3)
    const [ax, ay, bx, by, cx, cy] = [a, a, b, b, c, c].map((i, k) => uv[2 * i + (k % 2)] * size - 0.5)
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (Math.abs(det) < 1e-9) continue
    for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)); y <= Math.min(size - 1, Math.max(ay, by, cy) + 0.5); y++)
      for (let x = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)); x <= Math.min(size - 1, Math.max(ax, bx, cx) + 0.5); x++) {
        const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / det
        const v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / det
        if (u < -0.02 || v < -0.02 || u + v > 1.02) continue
        for (let k = 0; k < width; k++) out[(y * size + x) * width + k] = values[a * width + k] * (1 - u - v) + values[b * width + k] * u + values[c * width + k] * v
        known[y * size + x] = 1
      }
  }
  for (let round = 0; round < margin; round++) {
    const next = Uint8Array.from(known)
    for (let i = 0; i < known.length; i++) {
      if (known[i]) continue
      const near = [i - 1, i + 1, i - size, i + size].filter((j) => j >= 0 && j < known.length && known[j])
      if (!near.length) continue
      for (let k = 0; k < width; k++) out[i * width + k] = near.reduce((sum, j) => sum + out[j * width + k], 0) / near.length
      next[i] = 1
    }
    known = next
  }
  return { values: out, known }
}

// ---------------------------------------------------------------- 1. the body: head apart from the rest, and the mouth's lining
const body = part(NODES.body)
const headPlace = placeOf(NODES.head)
/** Every shape the head needs. The export's viseme_*, mouthSmile and eyesClosed were sums of these (see step 8). */
const FACE_SHAPES = [...body.shapes.keys()].filter((name) => !/^viseme_|^mouthSmile$|^eyesClosed$|^mouthClose$/.test(name))
for (const name of [...body.shapes.keys()]) if (!FACE_SHAPES.includes(name)) body.shapes.delete(name)

/**
 * Give each vertex the number of the connected piece it belongs to. Triangles join vertices, and so do vertices at
 * one place that also share their spot in the picture.
 */
function pieces({ attributes: { POSITION, TEXCOORD_0 }, triangles }) {
  const parent = Uint32Array.from({ length: POSITION.length / 3 }, (_, i) => i)
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]]
    return i
  }
  const seen = new Map()
  for (let i = 0; i < parent.length; i++) {
    const place = [...at(POSITION, i).map((x) => Math.round(x * 1e6)), Math.round(TEXCOORD_0[2 * i] * 1e5), Math.round(TEXCOORD_0[2 * i + 1] * 1e5)].join()
    if (seen.has(place)) parent[find(i)] = find(seen.get(place))
    else seen.set(place, i)
  }
  for (let t = 0; t < triangles.length; t += 3) {
    parent[find(triangles[t])] = find(triangles[t + 1])
    parent[find(triangles[t + 1])] = find(triangles[t + 2])
  }
  return parent.map((_, i) => find(i))
}
/** For each vertex, the first one that stands at the same place (to a hundredth of a millimetre). */
function weld(positions) {
  const first = new Map()
  return Array.from({ length: positions.length / 3 }, (_, i) => {
    const place = at(positions, i).map((x) => Math.round(x * 1e5)).join()
    if (!first.has(place)) first.set(place, i)
    return first.get(place)
  })
}
/** The open edges of a part, those of one triangle only, as pairs of welded vertices. */
function openEdges({ attributes: { POSITION }, triangles }, same = weld(POSITION)) {
  const uses = new Map()
  for (let t = 0; t < triangles.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const key = [same[triangles[t + k]], same[triangles[t + ((k + 1) % 3)]]].sort((a, b) => a - b).join()
      uses.set(key, (uses.get(key) ?? 0) + 1)
    }
  return [...uses].filter(([, times]) => times === 1).map(([key]) => key.split(',').map(Number))
}
/** Where the open edges of a part run. */
const borderOf = (whole) => [...new Set(openEdges(whole).flat())].map((i) => at(whole.attributes.POSITION, i))
/** The triangles for which `keep` is true, with only the vertices they use. */
function cut(whole, keep, material = whole.material) {
  const triangles = []
  for (let t = 0; t < whole.triangles.length; t += 3) {
    const corners = whole.triangles.subarray(t, t + 3)
    if (keep(corners)) triangles.push(...corners)
  }
  const used = [...new Set(triangles)].sort((a, b) => a - b)
  const renumber = new Map(used.map((old, i) => [old, i]))
  const vertices = whole.attributes.POSITION.length / 3
  const pick = (values) => {
    const width = values.length / vertices
    const out = new values.constructor(used.length * width)
    used.forEach((old, i) => out.set(values.subarray(old * width, (old + 1) * width), i * width))
    return out
  }
  return {
    attributes: Object.fromEntries(Object.entries(whole.attributes).map(([name, values]) => [name, pick(values)])),
    triangles: Uint32Array.from(triangles, (i) => renumber.get(i)),
    shapes: new Map([...whole.shapes].map(([name, { move, turn: turned }]) => [name, { move: pick(move), turn: pick(turned) }])),
    material
  }
}
delete body.attributes.COLOR_0 // white everywhere
delete body.attributes.COLOR_1
const bodyPieces = pieces(body)
const bodyPlaces = body.attributes.POSITION
/** The vertices that any shape of the face moves. */
const moved = new Uint8Array(bodyPieces.length)
for (const { move } of body.shapes.values()) for (let i = 0; i < moved.length; i++) if (Math.abs(move[3 * i]) + Math.abs(move[3 * i + 1]) + Math.abs(move[3 * i + 2]) > 1e-5) moved[i] = 1
const pieceSizes = new Map()
bodyPieces.forEach((piece) => pieceSizes.set(piece, (pieceSizes.get(piece) ?? 0) + 1))
const boxOf = (piece) => {
  const low = [Infinity, Infinity, Infinity]
  const high = [-Infinity, -Infinity, -Infinity]
  bodyPieces.forEach((p, i) => {
    if (p !== piece) return
    at(bodyPlaces, i).forEach((x, c) => {
      low[c] = Math.min(low[c], x)
      high[c] = Math.max(high[c], x)
    })
  })
  return { low, high }
}
/** The lining of the mouth is a small piece of its own, as wide as the mouth and wholly inside the head. */
const liningPiece = [...pieceSizes.keys()].find((piece) => {
  const { low, high } = boxOf(piece)
  return pieceSizes.get(piece) < 1000 && low[1] > headPlace[1] - 0.06 && high[1] < headPlace[1] + 0.05 && high[2] > 0.08 && low[2] < 0.03 && high[0] - low[0] > 0.05
})
if (liningPiece === undefined) throw new Error('the lining of the mouth was not found')
const inHead = (corners) => corners.some((i) => moved[i])
const lining = cut(body, ([a]) => bodyPieces[a] === liningPiece)
const head = cut(body, (corners) => bodyPieces[corners[0]] !== liningPiece && inHead(corners))
/** The neck and chest: the skin that the dress leaves open below the head. Its lower border is under the dress. */
const inChest = (corners) => corners.every((i) => bodyPlaces[3 * i + 1] > CHEST && Math.abs(bodyPlaces[3 * i]) < 0.24)
const chest = cut(body, (corners) => bodyPieces[corners[0]] !== liningPiece && !inHead(corners) && inChest(corners))
const limbs = cut(body, (corners) => bodyPieces[corners[0]] !== liningPiece && !inHead(corners) && !inChest(corners))
chest.shapes.clear()
limbs.shapes.clear()
/**
 * Some of the export's shapes are faint. Pucker and funnel hardly round the lips: the corners of the mouth come in by 3
 * and 2 mm a side, and the funnel bares the teeth instead. A smile moves them by 9 mm, where the app's other heads move
 * by 22 for the same weight, and a frown by 4. These factors, sideways, up and forwards, make them plain to see.
 */
const STRONGER = {
  mouthPucker: [2.4, 1.3, 1.3],
  mouthFunnel: [2.2, 0.6, 1.1],
  ...Object.fromEntries(['Left', 'Right'].flatMap((side) => [[`mouthSmile${side}`, [1.5, 1.5, 1.3]], [`mouthFrown${side}`, [1.6, 1.6, 1.6]]]))
}
/** In these the lips came apart by up to a millimetre, and the teeth shone through the slit. */
const LIPS_STAY_SHUT = ['Smile', 'Frown', 'Dimple', 'Stretch'].flatMap((name) => [`mouth${name}Left`, `mouth${name}Right`])
/** The normals of a mesh, each point taken once: the sum of its triangles' own. */
function normalsOf(positions, triangles, same) {
  const sums = new Float32Array(positions.length)
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = [0, 1, 2].map((k) => same[triangles[t + k]])
    const [a, b, c] = corners.map((i) => at(positions, i))
    const facing = cross(sub(b, a), sub(c, a))
    for (const i of corners) put(sums, i, add(at(sums, i), facing))
  }
  return (i) => unit(at(sums, same[i]))
}
{
  const { POSITION, NORMAL } = head.attributes
  const same = weld(POSITION)
  const before = normalsOf(POSITION, head.triangles, same)
  // Where the lips touch: points that look up, each with the points that look down on it from less than 2.5 mm away
  const pucker = head.shapes.get('mouthPucker').move
  const lips = [...new Set(same)].filter((i) => length(at(pucker, i)) > 0.0005)
  const above = lips.filter((i) => at(NORMAL, i)[1] < -0.2)
  const touching = new Map()
  for (const i of lips) {
    if (at(NORMAL, i)[1] < 0.2) continue
    const near = above.map((j) => [j, length(sub(at(POSITION, j), at(POSITION, i)))]).filter(([, far]) => far < 0.0025)
    if (near.length) touching.set(i, near)
  }
  // From there the lower lip gives way over 1 cm: how far each of its points is, along the skin, and from which of them
  const upper = new Set([...touching.values()].flatMap((near) => near.map(([j]) => j)))
  const beside = new Map(lips.map((i) => [i, new Set()]))
  for (let t = 0; t < head.triangles.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [same[head.triangles[t + k]], same[head.triangles[t + ((k + 1) % 3)]]]
      if (a !== b && beside.has(a) && beside.has(b) && !upper.has(a) && !upper.has(b)) {
        beside.get(a).add(b)
        beside.get(b).add(a)
      }
    }
  const reached = new Map([...touching.keys()].map((i) => [i, { from: i, far: 0 }]))
  for (const [i, { from, far }] of reached)
    for (const j of beside.get(i)) {
      const along = far + length(sub(at(POSITION, i), at(POSITION, j)))
      if (along < Math.min(0.01, reached.get(j)?.far ?? 1)) {
        reached.delete(j) // to the end of the queue, so that its own neighbours are looked at again
        reached.set(j, { from, far: along })
      }
    }
  let widest = 0
  for (const name of new Set([...Object.keys(STRONGER), ...LIPS_STAY_SHUT])) {
    const factors = STRONGER[name] ?? [1, 1, 1]
    for (const whole of [head, lining]) {
      const { move } = whole.shapes.get(name)
      for (let i = 0; i < move.length; i++) move[i] *= factors[i % 3]
    }
    const { move, turn: turned } = head.shapes.get(name)
    if (LIPS_STAY_SHUT.includes(name)) {
      const follow = new Map()
      for (const [i, near] of touching) {
        const total = near.reduce((sum, [, far]) => sum + 1 / (far + 1e-4), 0)
        const goes = near.reduce((sum, [j, far]) => add(sum, scale(at(move, j), 1 / (far + 1e-4) / total)), [0, 0, 0])
        const apart = Math.max(0, dot(sub(goes, at(move, i)), at(NORMAL, i)))
        widest = Math.max(widest, apart)
        follow.set(i, scale(at(NORMAL, i), apart))
      }
      const extra = new Map([...reached].map(([i, { from, far }]) => [i, scale(follow.get(from), smooth(0.01, 0, far))]))
      same.forEach((home, i) => extra.has(home) && put(move, i, add(at(move, i), extra.get(home))))
      // The mouth's lining hangs on the same edge
      const inside = lining.shapes.get(name).move
      for (let i = 0; i < inside.length / 3; i++) {
        const place = at(lining.attributes.POSITION, i)
        const [home, far] = [...extra.keys()].reduce((best, j) => { const d = length(sub(place, at(POSITION, j))); return d < best[1] ? [j, d] : best }, [-1, 0.004])
        if (home >= 0) put(inside, i, add(at(inside, i), scale(extra.get(home), smooth(0.004, 0, far))))
      }
    }
    const after = normalsOf(Float32Array.from(POSITION, (x, i) => x + move[i]), head.triangles, same)
    for (let i = 0; i < NORMAL.length / 3; i++) {
      const [from, to] = [before(i), after(i)]
      const axis = cross(from, to)
      const normal = at(NORMAL, i)
      put(turned, i, length(axis) < 1e-5 ? [0, 0, 0] : sub(turn(normal, unit(axis), Math.atan2(length(axis), dot(from, to))), normal))
    }
  }
  console.log(`lips: ${touching.size} points touch; smiles and the like opened them by up to ${(1000 * widest).toFixed(1)} mm`)
}
/**
 * The export's shapes for looking sideways moved the lids of both eyes at once, and those for up and down moved the
 * floor of the mouth and no lid at all. Each keeps to its own eye now, and the lids go up and down with it: by a part of
 * a widened eye, or of a blink.
 */
const LIDS = { Up: ['eyeWide', 0.7], Down: ['eyeBlink', 0.35] }
for (const side of ['Left', 'Right']) {
  const eye = placeOf(side === 'Left' ? NODES.leftEye : NODES.rightEye)
  for (const way of ['In', 'Out']) {
    const { move, turn: turned } = head.shapes.get(`eyeLook${way}${side}`)
    for (let i = 0; i < move.length / 3; i++) {
      const place = at(head.attributes.POSITION, i)
      const share = smooth(0.042, 0.03, length(sub(place, eye))) * smooth(-0.004, 0.008, place[0] * Math.sign(eye[0]))
      for (const values of [move, turned]) put(values, i, scale(at(values, i), share))
    }
  }
  for (const [way, [name, share]] of Object.entries(LIDS)) {
    const { move, turn: turned } = head.shapes.get(name + side)
    head.shapes.set(`eyeLook${way}${side}`, { move: move.map((x) => share * x), turn: turned.map((x) => share * x) })
  }
}
for (const name of [...lining.shapes.keys()]) if (/^eye/.test(name)) lining.shapes.delete(name)
const skin = surface(head.attributes.POSITION, head.attributes.NORMAL, head.triangles)

// ---------------------------------------------------------------- 2. hair, brows and lashes: back onto the head
// Their nodes had been turned by 2 degrees and moved 5 cm when the export posed the skeleton. The eyes and teeth
// beside them had not, and their transform is the right one.
for (const node of [NODES.hair, NODES.brows, NODES.lashes]) {
  const { rotation, translation } = json.nodes[NODES.eyes]
  Object.assign(json.nodes[node], { rotation, translation })
}
/** The small move that brings a surface closest to the skin: least squares along the skin's normals, a few rounds. */
function settle(points) {
  let total = [0, 0, 0]
  for (let round = 0; round < 6; round++) {
    const m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
    const v = [0, 0, 0]
    for (const point of points) {
      const { normal, height } = skin.nearest(add(point, total))
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) m[r][c] += normal[r] * normal[c]
        v[r] -= normal[r] * height
      }
    }
    const inverse = [cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1])]
    const determinant = dot(m[0], inverse[0])
    total = add(total, [0, 1, 2].map((c) => dot(v, inverse.map((row) => row[c])) / determinant))
  }
  return total
}
const cap = part(NODES.hair, 0)
const cards = part(NODES.hair, 1)
const capPlaces = cap.attributes.POSITION
const capPoints = Array.from({ length: capPlaces.length / 3 }, (_, i) => at(capPlaces, i))
const hairMove = settle(capPoints)
console.log(`hair moved by ${hairMove.map((x) => (1000 * x).toFixed(2)).join(', ')} mm to fit the scalp`)

/** The scalp, half a millimetre above the skin. */
const CAP_HEIGHT = 0.0005
capPoints.forEach((point, i) => {
  const { point: onSkin, normal } = skin.nearest(add(point, hairMove))
  put(capPlaces, i, add(onSkin, scale(normal, CAP_HEIGHT)))
  put(cap.attributes.NORMAL, i, normal)
})

// ---------------------------------------------------------------- 3. the scalp: short hair that fades at the hairline
/**
 * One picture holds all of the hair. For the cards there are cells of three forms: much wider than long, about as wide
 * as long, and the long ones on top. The scalp has a square that repeats, drawn with a margin around it.
 */
const ATLAS = {
  size: 1024,
  wide: { width: 256, height: 96, top: 0, count: 8, hairs: 300, clumps: 9, thickness: 0.95 },
  tuft: { width: 256, height: 176, top: 192, count: 8, hairs: 300, clumps: 8, thickness: 0.95 },
  lock: { width: 256, height: 472, top: 544, count: 2, hairs: 330, clumps: 12, thickness: 0.9 }
}
/** Below this fullness of the scalp's hair there are no cards. */
const FULL = 0.55
const SCALP = { left: 520, top: 548, tile: 356, margin: 1 / 6 }
/** The crown, where the hair starts from, is a little behind the top of the head. */
const crown = unit([0, 0.92, -0.4])
const middle = add(headPlace, [0, 0.085, 0.0])
const side = [1, 0, 0]
const front = cross(side, crown)
/** The picture of the scalp repeats every 4 cm: 12 times round the head. */
const ROUND = 12
/** How full the scalp's hair is near a point: 1 on top, running out to 0 at the nape and the temples. */
let fullness
{
  const fade = cap.attributes.COLOR_1
  const width = fade.length / capPoints.length
  // In places the picture had been full right up to the edge of the mesh, which showed as a line
  const border = borderOf(cap)
  for (let i = 0; i < capPoints.length; i++) {
    const distance = border.reduce((least, point) => Math.min(least, length(sub(at(capPlaces, i), point))), 1)
    fade[i * width] *= smooth(0, 0.007, distance)
  }
  const onCap = surface(capPlaces, cap.attributes.NORMAL, cap.triangles)
  const fades = Float32Array.from({ length: 3 * capPoints.length }, (_, i) => (i % 3 ? 0 : fade[(i / 3) * width]))
  fullness = (point) => {
    const { triangle, share, distance } = onCap.nearest(point)
    return distance > 0.02 ? 0 : onCap.blend(fades, triangle, share)[0]
  }
  const spots = capPoints.map((_, i) => {
    const direction = unit(sub(at(capPlaces, i), middle))
    return [(Math.atan2(dot(direction, side), -dot(direction, front)) / (2 * Math.PI) + 0.5) * ROUND, (Math.acos(clamp(dot(direction, crown), -1, 1)) * 0.095) / 0.04]
  })
  // Each triangle takes its hair from the one drawn repeat, so its corners get their own vertices where two repeats meet
  const made = new Map()
  const [from, uv, colour, triangles] = [[], [], [], []]
  for (let t = 0; t < cap.triangles.length; t += 3) {
    const corners = [...cap.triangles.subarray(t, t + 3)]
    const us = corners.map((i) => spots[i][0])
    const across = Math.max(...us) - Math.min(...us) > ROUND / 2 // the triangle lies over the seam at the back
    const at2 = corners.map((i, k) => [across && us[k] < ROUND / 2 ? us[k] + ROUND : us[k], spots[i][1]])
    const home = [0, 1].map((c) => Math.floor((at2[0][c] + at2[1][c] + at2[2][c]) / 3))
    corners.forEach((i, k) => {
      const spot = at2[k].map((x, c) => clamp(x - home[c], -SCALP.margin, 1 + SCALP.margin))
      const key = [i, ...spot.map((x) => x.toFixed(4))].join()
      if (!made.has(key)) {
        made.set(key, from.length)
        from.push(i)
        uv.push((SCALP.left + (spot[0] + SCALP.margin) * SCALP.tile) / ATLAS.size, (SCALP.top + (spot[1] + SCALP.margin) * SCALP.tile) / ATLAS.size)
        colour.push(1, 1, 1, smooth(0.02, 0.9, fade[i * width]))
      }
      triangles.push(made.get(key))
    })
  }
  const pick = (values) => Float32Array.from(from.flatMap((i) => at(values, i)))
  cap.attributes = { POSITION: pick(capPlaces), NORMAL: pick(cap.attributes.NORMAL), TEXCOORD_0: Float32Array.from(uv), COLOR_0: Float32Array.from(colour) }
  cap.triangles = Uint32Array.from(triangles)
}
/** Short hair lying down over a darker ground, and once more around the edges, so that a triangle may reach past them. */
function drawScalp(canvas) {
  const { left, top, tile, margin } = SCALP
  const size = Math.round(tile * (1 + 2 * margin))
  const box = [left, top, left + size, top + size]
  const random = randomFrom(7)
  for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) canvas.cover[y * canvas.width + x] = 0.7
  for (let i = 0; i < 3800; i++) {
    const [x, y] = [random() * tile, random() * tile]
    const reach = 24 + 30 * random()
    const lean = (random() - 0.5) * 0.3
    const w = 0.5 + 0.4 * random()
    const level = 0.4 + 0.9 * random() ** 1.6
    for (let across = -1; across <= 1; across++)
      for (let down = -1; down <= 1; down++) {
        const [a, b] = [left + (margin + across) * tile + x, top + (margin + down) * tile + y]
        if (a < box[0] - 60 || a > box[2] + 60 || b < box[1] - 60 || b > box[3]) continue
        drawHair(canvas, [[a, b, w * 0.7], [a + lean * reach * 0.5, b + reach * 0.5, w], [a + lean * reach * 1.3, b + reach, 0.3]], { level, opacity: 0.8, box })
      }
  }
}

// ---------------------------------------------------------------- 4. the hair cards
/** Where cell `k` of a form begins. */
const cellAt = ({ width, height, top }, k) => [(k % 4) * width, top + Math.floor(k / 4) * height]
/** Each cell holds separate hairs from their roots (top) to their tips. Some lean together, and towards the tips they thin out. */
function drawTufts(canvas) {
  const random = randomFrom(11)
  for (const form of [ATLAS.wide, ATLAS.tuft, ATLAS.lock])
    for (let k = 0; k < form.count; k++) {
      const { width, hairs, thickness } = form
      const height = form.height - 10 // a gap below, so that a smaller copy does not mix the tips with the next roots
      const [left, top] = cellAt(form, k)
      const box = [left + 2, top, left + width - 2, top + height]
      const clumps = Array.from({ length: form.clumps }, () => ({ x: width * (0.06 + 0.88 * random()), size: width * (0.03 + 0.06 * random()), pull: 0.3 + 0.6 * random(), reach: 0.7 + 0.3 * random() }))
      const slant = (random() - 0.5) * 26
      for (let i = 0; i < hairs; i++) {
        const early = i < hairs * 0.45 // the first ones lie underneath: darker and shorter
        const start = 8 + ((i * 0.61803 + random() * 0.1) % 1) * (width - 16)
        const clump = clumps.find(({ x, size }) => Math.abs(x - start) < size * 1.6)
        const edge = Math.abs((2 * start) / width - 1)
        const share = early ? 0.3 + 0.45 * random() : clump ? clump.reach * (0.78 + 0.22 * random()) : 0.45 + 0.5 * random()
        const reach = height * share * (1 - 0.35 * edge ** 4)
        const end = (clump ? mix(start, clump.x, clump.pull) : start + (random() - 0.5) * 22) + slant * share + (random() - 0.5) * 6
        const bow = (random() - 0.5) * 12
        const w = thickness * (0.75 + 0.5 * random())
        const from = height * 0.1 * random()
        const points = Array.from({ length: 9 }, (_, j) => {
          const t = j / 8
          return [clamp(mix(start, end, t ** 1.5) + bow * Math.sin(Math.PI * t), 4, width - 4) + left, top + from + (reach - from) * t, Math.max(0.32, w * (1 - 0.7 * t ** 2))]
        })
        drawHair(canvas, points, { level: early ? 0.35 + 0.25 * random() : 0.5 + 0.9 * random() ** 1.4, box })
      }
    }
}
/** Two parts as one, the first one drawn first. */
function join(a, b) {
  const attributes = Object.fromEntries(Object.entries(a.attributes).map(([name, values]) => [name, Float32Array.from([...values, ...b.attributes[name]])]))
  const count = a.attributes.POSITION.length / 3
  return { attributes, triangles: Uint32Array.from([...a.triangles, ...b.triangles.map((i) => i + count)]), shapes: new Map() }
}
/** Down and a little backwards. */
const COMBED = [0, -1, -0.6]
let hair
{
  const { POSITION, TEXCOORD_0: uv } = cards.attributes
  const pieceOf = pieces(cards)
  const members = new Map()
  pieceOf.forEach((piece, i) => (members.get(piece) ?? members.set(piece, []).get(piece)).push(i))
  const random = randomFrom(3)
  const places = new Float32Array(POSITION.length)
  const normals = new Float32Array(POSITION.length)
  const coordinates = new Float32Array(uv.length)
  const colour = new Float32Array((4 * POSITION.length) / 3)
  const dead = new Set()
  let thin = 0
  const heights = new Map()
  for (const [piece, card] of members) {
    const us = card.map((i) => uv[2 * i])
    const vs = card.map((i) => uv[2 * i + 1])
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]
    if (v1 - v0 < 1e-4) {
      dead.add(piece) // all its corners on one line of the picture: it never drew anything
      continue
    }
    const row = (v) => card.filter((_, k) => Math.abs(vs[k] - v) < 1e-3).map((i) => at(POSITION, i))
    const [roots, tips] = [row(v0), row(v1)]
    const middleOf = (list) => scale(list.reduce(add, [0, 0, 0]), 1 / list.length)
    const full = fullness(add(middleOf(roots), hairMove))
    if (full < FULL) {
      dead.add(piece) // loose strands on bare skin: here the short hair of the scalp runs out by itself
      thin++
      continue
    }
    const cover = mix(0.3, 1, smooth(FULL, FULL + 0.3, full)) // the last cards before that are half see-through
    const across = Math.max(...roots.map((p) => length(sub(p, roots[0]))))
    const form = v0 < 0.65 ? ATLAS.lock : across > 2.2 * length(sub(middleOf(tips), middleOf(roots))) ? ATLAS.wide : ATLAS.tuft
    const [left, top] = cellAt(form, Math.floor(random() * form.count))
    const mirror = random() < 0.5
    // Lift a card that reaches into the scalp, as a whole
    const near = card.map((i) => skin.nearest(add(at(POSITION, i), hairMove)))
    const lowest = near.reduce((a, b) => (b.height < a.height ? b : a))
    const lift = scale(lowest.normal, Math.max(0, 0.0009 - lowest.height))
    const shade = 0.82 + 0.3 * random()
    card.forEach((i, k) => {
      const place = add(add(at(POSITION, i), hairMove), lift)
      // Above the ears the cards stood straight out, in steps, like a comb. Lay them down: the lower on the head, the flatter.
      const { normal } = near[k]
      const height = Math.max(0, near[k].height + length(lift))
      const most = mix(0.0013, 0.05, smooth(0.08, 0.17, place[1] - headPlace[1]) ** 1.5)
      const lost = height - most * (1 - Math.exp(-height / most))
      const flow = unit(sub(COMBED, scale(normal, dot(COMBED, normal))))
      put(places, i, add(sub(place, scale(normal, lost)), scale(flow, 0.8 * lost)))
      const aside = (us[k] - u0) / (u1 - u0)
      const along = (vs[k] - v0) / (v1 - v0)
      coordinates[2 * i] = (left + 2 + (mirror ? 1 - aside : aside) * (form.width - 4)) / ATLAS.size
      coordinates[2 * i + 1] = (top + 1 + along * (form.height - 10)) / ATLAS.size
      const light = shade * mix(0.5, 1, smooth(0, 0.7, along))
      colour.set([light, light, light, cover], 4 * i)
    })
    // Light the hair as one round shape: mostly the scalp's own normals, a little of the card's
    card.forEach((i, k) => put(normals, i, near[k].normal))
    heights.set(piece, near.reduce((sum, { height }) => sum + height, 0) / near.length)
  }
  const triangles = []
  for (let t = 0; t < cards.triangles.length; t += 3) {
    const corners = [...cards.triangles.subarray(t, t + 3)]
    if (dead.has(pieceOf[corners[0]])) continue
    const [a, b, c] = corners.map((i) => at(places, i))
    const facing = cross(sub(b, a), sub(c, a))
    const outward = corners.reduce((sum, i) => add(sum, at(normals, i)), [0, 0, 0])
    if (dot(facing, outward) < 0) corners.reverse() // the outside of every card is its front
    triangles.push({ corners, height: heights.get(pieceOf[corners[0]]) })
  }
  const facings = new Float32Array(POSITION.length)
  for (const { corners } of triangles) {
    const [a, b, c] = corners.map((i) => at(places, i))
    const facing = unit(cross(sub(b, a), sub(c, a)))
    for (const i of corners) put(facings, i, add(at(facings, i), facing))
  }
  for (let i = 0; i < places.length / 3; i++) put(normals, i, unit(add(scale(at(normals, i), 0.8), scale(unit(at(facings, i)), 0.2))))
  // Soft-edged cards are drawn in the order they are stored. From the scalp outwards is right from every side of a head.
  triangles.sort((a, b) => a.height - b.height)
  Object.assign(cards, cut({ attributes: { POSITION: places, NORMAL: normals, TEXCOORD_0: coordinates, COLOR_0: colour }, triangles: Uint32Array.from(triangles.flatMap(({ corners }) => corners)), shapes: new Map() }, () => true))
  hair = join(cap, cards)
  console.log(`hair cards: ${members.size - dead.size} kept, ${dead.size - thin} that could draw nothing and ${thin} on bare skin dropped`)
}
// ---------------------------------------------------------------- 5. brows
const brows = part(NODES.brows)
const scalpMap = readPng(imageBytes(json.textures[json.materials[brows.material].pbrMetallicRoughness.baseColorTexture.index].source))
/** How much hair the file's own map has at a spot. The export stored it upside down: no hair was opaque. */
function hairAt(u, v) {
  const { width, height, channels, pixels } = scalpMap
  const x = clamp(u * width - 0.5, 0, width - 1.001)
  const y = clamp(v * height - 0.5, 0, height - 1.001)
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const value = (a, b) => 1 - pixels[(b * width + a) * channels + 3] / 255
  return mix(mix(value(i, j), value(i + 1, j), x - i), mix(value(i, j + 1), value(i + 1, j + 1), x - i), y - j)
}
const BROW = { width: 512, height: 176 }
let browPicture
{
  const { POSITION, NORMAL, TEXCOORD_0: uv } = brows.attributes
  const count = POSITION.length / 3
  const box = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity }
  for (let i = 0; i < count; i++) {
    if (POSITION[3 * i] < 0) continue
    box.u0 = Math.min(box.u0, uv[2 * i])
    box.u1 = Math.max(box.u1, uv[2 * i])
    box.v0 = Math.min(box.v0, uv[2 * i + 1])
    box.v1 = Math.max(box.v1, uv[2 * i + 1])
  }
  // The other brow is this one's mirror image, in the mesh and in the map: both use one picture
  const others = Array.from({ length: count }, (_, i) => i).filter((i) => POSITION[3 * i] < 0).map((i) => uv[2 * i])
  const [m0, m1] = [Math.min(...others), Math.max(...others)]
  for (let i = 0; i < count; i++) {
    const { point, normal } = skin.nearest(at(POSITION, i))
    put(POSITION, i, add(point, scale(normal, 0.0008))) // any less, and a frown pushes the skin through
    put(NORMAL, i, normal)
    const u = POSITION[3 * i] < 0 ? (m1 - uv[2 * i]) / (m1 - m0) : (uv[2 * i] - box.u0) / (box.u1 - box.u0)
    uv.set([mix(0.02, 0.98, u), mix(0.03, 0.97, (uv[2 * i + 1] - box.v0) / (box.v1 - box.v0))], 2 * i)
  }
  brows.attributes = { POSITION, NORMAL, TEXCOORD_0: uv }
  // Keep the hairs off the mesh's own border, so that no hair is cut along a straight line
  const { known } = spread(brows, Float32Array.from(uv, (x, i) => (i % 2 ? (x * BROW.height) / BROW.width : x)), new Float32Array(count), BROW.width, 1, 0)
  const inside = (x, y, r) => {
    let hits = 0
    for (let k = 0; k < 12; k++) {
      const [a, b] = [Math.round(x + r * Math.cos((k * Math.PI) / 6)), Math.round(y + r * Math.sin((k * Math.PI) / 6))]
      if (a >= 0 && b >= 0 && a < BROW.width && b < BROW.height && known[b * BROW.width + a]) hits++
    }
    return hits / 12
  }
  browPicture = drawBrow((x, y) => hairAt(mix(box.u0, box.u1, (x - 0.02) / 0.96), mix(box.v0, box.v1, (y - 0.03) / 0.94)), inside)
}
/** Hairs placed where the map has hair: upright at the nose, then lying back along the brow. */
function drawBrow(density, inside) {
  const { width, height } = BROW
  const canvas = newCanvas(width, height, 0.7)
  const random = randomFrom(5)
  let peak = 0
  for (let x = 0; x < width; x += 4) for (let y = 0; y < height; y += 4) peak = Math.max(peak, density(x / width, y / height))
  const soft = (x, y) => {
    let sum = 0
    for (const [dx, dy] of [[0, 0], [14, 0], [-14, 0], [0, 10], [0, -10]]) sum += density((x + dx) / width, (y + dy) / height)
    return clamp(sum / 5 / (0.5 * peak))
  }
  let drawn = 0
  for (let tries = 0; tries < 24000 && drawn < 640; tries++) {
    const x = random() * width
    const y = random() * height
    if (random() > soft(x, y) || inside(x, y, 9) < 1) continue
    const along = x / width
    const lean = mix(1.15, 0.12, smooth(0.0, 0.55, along)) + (random() - 0.5) * 0.35 - 0.3 * smooth(0.6, 1, along)
    const reach = mix(58, 46, along) * (0.7 + 0.5 * random())
    const [dx, dy] = [Math.cos(lean) * reach, -Math.sin(lean) * reach]
    const w = 0.85 + 0.5 * random()
    const hair = [[x - dx * 0.5, y - dy * 0.5, w * 0.8], [x + dx * 0.05, y + dy * 0.08, w], [x + dx * 0.5, y + dy * 0.42, 0.35]]
    if (hair.some(([a, b]) => inside(a, b, 3) < 1)) continue
    drawHair(canvas, hair, { level: 0.6 + 0.6 * random(), opacity: 0.8 })
    drawn++
  }
  // A soft shadow of the brow's shape under the hairs
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const under = 0.3 * smooth(0.25, 1, soft(x, y)) * smooth(0.6, 1, inside(x + 0.5, y + 0.5, 10))
      const total = canvas.cover[i] + under * (1 - canvas.cover[i])
      if (total > 0) canvas.level[i] = (canvas.level[i] * canvas.cover[i] + 0.8 * under * (1 - canvas.cover[i])) / total
      canvas.cover[i] = total
    }
  bleed(canvas)
  return paint(canvas, HAIR.map((c) => c * 0.85))
}

// ---------------------------------------------------------------- 6. lashes
const lashes = part(NODES.lashes)
const LASH_CELLS = 8
function drawLashes() {
  const [cellWidth, height] = [64, 256]
  const canvas = newCanvas(cellWidth * LASH_CELLS, height, 1)
  const random = randomFrom(9)
  for (let k = 0; k < LASH_CELLS; k++) {
    const left = k * cellWidth
    const hairs = 2 + (k % 3)
    const tip = cellWidth * (0.4 + 0.2 * random())
    for (let h = 0; h < hairs; h++) {
      const start = cellWidth * (0.18 + (0.64 * (h + 0.5)) / hairs)
      const reach = height * (h === 1 ? 0.97 : 0.7 + 0.24 * random())
      const points = Array.from({ length: 9 }, (_, j) => {
        const t = j / 8
        return [left + mix(start, tip + (h - hairs / 2) * 2, t ** 1.3), 1 + reach * t, Math.max(0.5, 5 * (1 - t) ** 0.7)]
      })
      drawHair(canvas, points, { level: 1, box: [left, 0, left + cellWidth, height] })
    }
  }
  bleed(canvas, 24)
  return paint(canvas, LASHES)
}
/**
 * The edge of the upper lid at a distance `x` from the middle of the face, and where a blink takes it: the point of the
 * skin's cross-section that a blink moves the most.
 */
function lidEdge(x) {
  const { move } = head.shapes.get(x > 0 ? 'eyeBlinkLeft' : 'eyeBlinkRight')
  const places = head.attributes.POSITION
  let best = { size: 0 }
  for (let t = 0; t < head.triangles.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [head.triangles[t + k], head.triangles[t + ((k + 1) % 3)]]
      const [ax, bx] = [places[3 * a] - x, places[3 * b] - x]
      if (ax * bx > 0 || ax === bx) continue
      const along = ax / (ax - bx)
      const by = [0, 1, 2].map((c) => mix(move[3 * a + c], move[3 * b + c], along))
      if (length(by) <= best.size) continue
      best = { size: length(by), point: [0, 1, 2].map((c) => mix(places[3 * a + c], places[3 * b + c], along)), by }
    }
  return best
}
let lashCards
{
  const { POSITION, NORMAL, TEXCOORD_0: uv } = lashes.attributes
  const pieceOf = pieces(lashes)
  const members = new Map()
  pieceOf.forEach((piece, i) => (members.get(piece) ?? members.set(piece, []).get(piece)).push(i))
  const random = randomFrom(13)
  const colour = new Float32Array((4 * POSITION.length) / 3)
  lashCards = [...members.values()].map((card) => {
    const us = card.map((i) => uv[2 * i])
    const vs = card.map((i) => uv[2 * i + 1])
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)]
    const roots = card.filter((_, k) => vs[k] < v0 + 1e-3)
    const tips = card.filter((_, k) => vs[k] > v1 - 1e-3)
    const centre = (list) => scale(list.reduce((sum, i) => add(sum, at(POSITION, i)), [0, 0, 0]), 1 / list.length)
    const root = centre(roots)
    const upper = centre(tips)[1] > root[1]
    const variant = Math.floor(random() * LASH_CELLS)
    // The lashes stood 3 mm behind and below the lids. Root each on the lid's edge, and the lower ones where a blink ends.
    const edge = lidEdge(root[0])
    const onLid = upper ? edge.point : skin.nearest(add(edge.point, edge.by)).point
    const size = upper ? 0.85 : 0.7
    card.forEach((i, k) => {
      put(POSITION, i, add(onLid, scale(sub(at(POSITION, i), root), size)))
      uv.set([(variant + 0.04 + (0.92 * (us[k] - u0)) / (u1 - u0)) / LASH_CELLS, mix(0.004, 0.996, (vs[k] - v0) / (v1 - v0))], 2 * i)
      colour.set([1, 1, 1, upper ? 1 : 0.6], 4 * i)
      // No part of a lash runs through the lid
      const free = 0.0002 + 0.0009 * smooth(0, 0.5, (vs[k] - v0) / (v1 - v0))
      const { normal, height } = skin.nearest(at(POSITION, i))
      if (height < free) put(POSITION, i, add(at(POSITION, i), scale(normal, free - height)))
    })
    return { card, root: onLid }
  })
  lashes.attributes = { POSITION, NORMAL, TEXCOORD_0: uv, COLOR_0: colour }
}

// ---------------------------------------------------------------- 7. shapes for the brows, lashes, eyes and lower teeth
/** The skin's own move at a point of it. */
const carried = (values, { triangle, share }) => skin.blend(values, triangle, share)
/** A shape that moves a brow or a lash by less than this, in metres, is left out there. */
const MOVES = 3e-4
for (const [name, { move, turn: turned }] of head.shapes) {
  // Brows: each corner goes with the skin under it
  {
    const places = brows.attributes.POSITION
    const out = { move: new Float32Array(places.length), turn: new Float32Array(places.length) }
    let most = 0
    for (let i = 0; i < places.length / 3; i++) {
      const spot = skin.nearest(at(places, i))
      const by = carried(move, spot)
      const normal = unit(add(spot.normal, carried(turned, spot)))
      put(out.move, i, add(by, scale(sub(normal, spot.normal), spot.height)))
      put(out.turn, i, sub(normal, spot.normal))
      most = Math.max(most, length(by))
    }
    if (most > MOVES) brows.shapes.set(name, out)
  }
  // Lashes: each lash keeps its form, and turns as the lid under its root turns
  {
    const { POSITION: places, NORMAL: normals } = lashes.attributes
    const out = { move: new Float32Array(places.length), turn: new Float32Array(places.length) }
    let most = 0
    for (const { card, root } of lashCards) {
      const spot = skin.nearest(root)
      const by = carried(move, spot)
      const before = spot.normal
      const after = unit(add(before, carried(turned, spot)))
      const axis = cross(before, after)
      const sine = length(axis)
      const angle = Math.atan2(sine, dot(before, after))
      for (const i of card) {
        const arm = sub(at(places, i), root)
        const swung = sine > 1e-6 ? turn(arm, unit(axis), angle) : arm
        put(out.move, i, add(by, sub(swung, arm)))
        const normal = at(normals, i)
        put(out.turn, i, sine > 1e-6 ? sub(turn(normal, unit(axis), angle), normal) : [0, 0, 0])
      }
      most = Math.max(most, length(by))
    }
    if (most > MOVES) lashes.shapes.set(name, out)
  }
}

/** Fold shapes that the export left switched on into the mesh itself, so that nothing can switch them off. */
function bake(whole) {
  for (const [name, { move, turn: turned }] of whole.shapes) {
    const weight = whole.weights.get(name)
    if (!(Math.abs(weight) > 1e-3)) continue
    const { POSITION, NORMAL } = whole.attributes
    for (let i = 0; i < POSITION.length; i++) POSITION[i] += weight * move[i]
    for (let i = 0; i < NORMAL.length / 3; i++) put(NORMAL, i, unit(add(at(NORMAL, i), scale(at(turned, i), weight))))
    whole.shapes.delete(name)
  }
  return whole
}
const eyes = bake(part(NODES.eyes, 1)) // part 0 was a shell with no colour at all: 5,056 triangles that drew nothing
eyes.shapes.clear()
/** How far each eye turns at full weight, in degrees. */
const LOOK = { side: 25, up: 20, down: 25 }
/** The middle of each eyeball, from its box: from the back, because the iris in front is a dish. */
const eyePlaces = {}
for (const [eye, outward] of [['Left', 1], ['Right', -1]]) {
  const points = Array.from({ length: eyes.attributes.POSITION.length / 3 }, (_, i) => at(eyes.attributes.POSITION, i)).filter(([x]) => x * outward > 0)
  const [low, high] = [Math.min, Math.max].map((pick) => [0, 1, 2].map((c) => points.reduce((best, p) => pick(best, p[c]), points[0][c])))
  eyePlaces[eye] = add([(low[0] + high[0]) / 2, (low[1] + high[1]) / 2, low[2] + (high[1] - low[1]) / 2], EYE_MOVE)
}
{
  const { POSITION, NORMAL, TEXCOORD_0: uv } = eyes.attributes
  const degrees = Math.PI / 180
  for (let i = 0; i < POSITION.length / 3; i++) {
    const place = add(at(POSITION, i), EYE_MOVE)
    put(POSITION, i, place)
    // The iris is a dish, which mirrored the light in rings. In a real eye a clear, even dome lies over it.
    put(NORMAL, i, unit(sub(place, eyePlaces[place[0] > 0 ? 'Left' : 'Right'])))
  }
  // The iris gets its colour, the hole behind the pupil none, and the white the shadow of the lids
  const lit = openness(eyes, tracer([head]), 0.03)
  const colour = new Float32Array((4 * POSITION.length) / 3)
  for (let i = 0; i < POSITION.length / 3; i++) {
    const depth = length(sub(at(POSITION, i), eyePlaces[POSITION[3 * i] > 0 ? 'Left' : 'Right']))
    const shade = mix(0.3, 1, smooth(0, 0.8, lit[i])) * smooth(0.0085, 0.0095, depth)
    const radius = Math.hypot(uv[2 * i] - 0.5, uv[2 * i + 1] - 0.5)
    const iris = 1 - smooth(0.097, 0.117, radius)
    const corner = smooth(0.15, 0.3, radius)
    colour.set([...IRIS.map((tint, c) => shade * mix(EYE_WHITE[c] * mix(1, [0.6, 0.42, 0.36][c], corner), tint, iris)), 1], 4 * i)
  }
  eyes.attributes = { POSITION, NORMAL, TEXCOORD_0: uv, COLOR_0: colour }
  for (const eye of ['Left', 'Right']) {
    const outward = eye === 'Left' ? 1 : -1
    const turns = {
      [`eyeLookUp${eye}`]: [[1, 0, 0], -LOOK.up],
      [`eyeLookDown${eye}`]: [[1, 0, 0], LOOK.down],
      [`eyeLookOut${eye}`]: [[0, 1, 0], outward * LOOK.side],
      [`eyeLookIn${eye}`]: [[0, 1, 0], -outward * LOOK.side]
    }
    for (const [name, [axis, angle]] of Object.entries(turns)) {
      const out = { move: new Float32Array(POSITION.length), turn: new Float32Array(POSITION.length) }
      for (let i = 0; i < POSITION.length / 3; i++) {
        if (POSITION[3 * i] * outward < 0) continue
        const arm = sub(at(POSITION, i), eyePlaces[eye])
        put(out.move, i, sub(turn(arm, axis, angle * degrees), arm))
        const normal = at(NORMAL, i)
        put(out.turn, i, sub(turn(normal, axis, angle * degrees), normal))
      }
      eyes.shapes.set(name, out)
    }
  }
}

const lower = part(NODES.lowerTeeth)
const upperTeeth = part(NODES.upperTeeth)
{
  // The teeth sit in the same bone as the chin, so they move as the skin of the chin does: one turn and one shift that
  // fit the skin that moves the most
  const places = head.attributes.POSITION
  const { POSITION, NORMAL } = lower.attributes
  for (const [name, { move }] of head.shapes) {
    if (!/^jaw/.test(name)) continue
    const far = Array.from({ length: places.length / 3 }, (_, i) => length(at(move, i)))
    const most = far.reduce((a, b) => Math.max(a, b))
    const chin = far.flatMap((by, i) => (by > 0.9 * most ? [i] : []))
    const centre = scale(chin.reduce((sum, i) => add(sum, at(places, i)), [0, 0, 0]), 1 / chin.length)
    const shift = scale(chin.reduce((sum, i) => add(sum, at(move, i)), [0, 0, 0]), 1 / chin.length)
    let [sine, cosine] = [0, 0]
    for (const i of chin) {
      const [before, after] = [sub(at(places, i), centre), sub(add(at(places, i), at(move, i)), add(centre, shift))]
      sine += before[1] * after[2] - before[2] * after[1]
      cosine += before[1] * after[1] + before[2] * after[2]
    }
    const angle = name === 'jawOpen' ? Math.atan2(sine, cosine) : 0
    if (angle) console.log(`the jaw opens by ${((angle * 180) / Math.PI).toFixed(1)} degrees`)
    const out = { move: new Float32Array(POSITION.length), turn: new Float32Array(POSITION.length) }
    for (let i = 0; i < POSITION.length / 3; i++) {
      const arm = sub(at(POSITION, i), centre)
      put(out.move, i, add(sub(turn(arm, [1, 0, 0], angle), arm), shift))
      put(out.turn, i, sub(turn(at(NORMAL, i), [1, 0, 0], angle), at(NORMAL, i)))
    }
    lower.shapes.set(name, out)
  }
}
const tonguePart = (() => {
  const pieceOf = pieces(lower)
  const { move } = lower.shapes.get('tongue_out')
  const found = new Set()
  for (let i = 0; i < pieceOf.length; i++) if (length(at(move, i)) > 1e-3) found.add(pieceOf[i])
  return (i) => found.has(pieceOf[i])
})()
/**
 * The inside of the mouth is in shadow, which the app does not work out: how much light each part gets in an open mouth.
 * Nor does the app know that a mouth has a roof. It mirrored the studio's ceiling in the lining and on the tongue, both
 * seen at a flat angle, and that is what looked like a white tongue. A small mask takes the reflections off everything
 * but the front teeth and gums.
 */
const TONGUE = [1, 0.72, 0.72]
const TEETH = [0.86, 0.83, 0.77]
/** What light is left at the back has come off red walls. On the teeth less of that red: it made the back ones look brown. */
const DEEP = [0.2, 0.11, 0.09]
const DEEP_TEETH = [0.16, 0.128, 0.11]
/** The bake sees a wide open mouth. Speech opens it less, and then the light on the teeth fades from 1.2 to 4 cm behind the front ones. */
const DARK_BACK = [0.04, 0.012, 0.3]
const GLEAM = 128
const gleam = { width: GLEAM, height: GLEAM, channels: 4, pixels: new Uint8Array(4 * GLEAM * GLEAM).fill(255) }
for (let i = 0; i < GLEAM * GLEAM; i++) gleam.pixels[4 * i + 3] = 0
{
  const open = { jawOpen: 0.6, mouthLowerDownLeft: 0.4, mouthLowerDownRight: 0.4, mouthUpperUpLeft: 0.4, mouthUpperUpRight: 0.4 }
  const inside = [lining, lower, upperTeeth]
  const blocked = tracer([head, ...inside].map((whole) => posed(whole, open)))
  for (const whole of inside) {
    const lit = openness(posed(whole, open), blocked, 0.08)
    const colour = new Float32Array(4 * lit.length)
    const isTongue = whole === lower ? tonguePart : () => false
    const own = whole === lining ? [1, 1, 1] : TEETH
    const back = (i) => (whole === lining || isTongue(i) ? DEEP : DEEP_TEETH)
    if (whole !== lining) {
      const depth = Float32Array.from(lit, (_, i) => whole.attributes.POSITION[3 * i + 2])
      const front = depth.reduce((most, z) => Math.max(most, z))
      depth.forEach((z, i) => isTongue(i) || (lit[i] *= mix(DARK_BACK[2], 1, smooth(front - DARK_BACK[0], front - DARK_BACK[1], z))))
    }
    lit.forEach((share, i) => colour.set([...back(i).map((deep, c) => mix(deep, 1, smooth(0, whole === lining ? 0.4 : 0.5, share)) * (isTongue(i) ? TONGUE : own)[c]), 1], 4 * i))
    whole.attributes.COLOR_0 = colour
    delete whole.attributes.COLOR_1
    if (whole === lining) continue
    const shine = Float32Array.from(lit, (share, i) => (isTongue(i) ? 0 : smooth(0.12, 0.4, share)))
    const { values, known } = spread(whole, whole.attributes.TEXCOORD_0, shine, GLEAM, 1, 1)
    known.forEach((is, i) => is && (gleam.pixels[4 * i + 3] = Math.round(255 * values[i])))
  }
}

// ---------------------------------------------------------------- clothes
const dress = bake(part(NODES.dress))
const shoes = bake(part(NODES.shoes))
for (const whole of [dress, shoes]) for (const name of Object.keys(whole.attributes)) if (/^COLOR_|^TEXCOORD_[1-9]/.test(name)) delete whole.attributes[name]
/** The neckline: each of its points, welded, with the two beside it. */
function neckline(whole, same) {
  const { POSITION } = whole.attributes
  const beside = new Map()
  for (const ends of openEdges(whole, same)) {
    if (ends.some((i) => POSITION[3 * i + 1] < CHEST + 0.05 || Math.abs(POSITION[3 * i]) > 0.15)) continue
    ends.forEach((i, k) => (beside.get(i) ?? beside.set(i, []).get(i)).push(ends[1 - k]))
  }
  return beside
}
/**
 * Round off the neckline, which had corners 16 mm apart: split the edges within `reach` of it. A new point on the border
 * lies on the curve through the four points around it, any other one on the curve its two ends' normals describe.
 */
function roundNeck(whole, reach) {
  const { attributes, triangles } = whole
  const { POSITION, NORMAL, JOINTS_0, WEIGHTS_0 } = attributes
  const count = POSITION.length / 3
  const same = weld(POSITION)
  const pair = (a, b) => (a < b ? a * count + b : b * count + a)
  const sides = (t) => [0, 1, 2].map((k) => [triangles[t + k], triangles[t + ((k + 1) % 3)]])
  const border = neckline(whole, same)
  const line = [...border.keys()].map((i) => at(POSITION, i))
  const close = same.map((_, i) => POSITION[3 * i + 1] > CHEST && line.some((p) => length(sub(p, at(POSITION, i))) < reach))
  const normals = new Float32Array(3 * count)
  same.forEach((home, i) => put(normals, home, add(at(normals, home), at(NORMAL, i))))
  const between = (a, b) => {
    const [p, q] = [at(POSITION, a), at(POSITION, b)]
    const middle = scale(add(p, q), 0.5)
    if (border.get(a)?.includes(b)) {
      const beyond = (i, other) => at(POSITION, border.get(i).find((j) => j !== other) ?? i)
      return sub(scale(middle, 1.125), scale(add(beyond(a, b), beyond(b, a)), 0.0625))
    }
    const onto = (corner, normal) => sub(middle, scale(normal, dot(sub(middle, corner), normal)))
    return add(scale(middle, 0.5), scale(add(onto(p, unit(at(normals, a))), onto(q, unit(at(normals, b)))), 0.25))
  }
  const values = Object.fromEntries(Object.entries(attributes).map(([name, list]) => [name, [...list]]))
  const made = new Map()
  const split = (a, b) => {
    if (!close[a] || !close[b]) return undefined
    if (!made.has(pair(a, b))) {
      made.set(pair(a, b), values.POSITION.length / 3)
      const [low, high] = same[a] < same[b] ? [same[a], same[b]] : [same[b], same[a]]
      values.POSITION.push(...between(low, high))
      values.NORMAL.push(...unit(add(at(NORMAL, a), at(NORMAL, b))))
      values.TEXCOORD_0.push(...[0, 1].map((c) => (attributes.TEXCOORD_0[2 * a + c] + attributes.TEXCOORD_0[2 * b + c]) / 2))
      const shares = new Map()
      for (const i of [a, b]) for (let k = 0; k < 4; k++) if (WEIGHTS_0[4 * i + k]) shares.set(JOINTS_0[4 * i + k], (shares.get(JOINTS_0[4 * i + k]) ?? 0) + WEIGHTS_0[4 * i + k])
      const four = [...shares].sort((x, y) => y[1] - x[1]).slice(0, 4)
      const total = four.reduce((sum, [, share]) => sum + share, 0)
      for (let k = 0; k < 4; k++) {
        values.JOINTS_0.push(four[k]?.[0] ?? 0)
        values.WEIGHTS_0.push((four[k]?.[1] ?? 0) / total)
      }
    }
    return made.get(pair(a, b))
  }
  const out = []
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = [...triangles.subarray(t, t + 3)]
    const middles = sides(t).map(([a, b]) => split(a, b))
    const splits = middles.filter((m) => m !== undefined).length
    // Turn the triangle so that the odd side out comes first: the only one split, or the only one not split
    const turnBy = splits === 1 ? middles.findIndex((m) => m !== undefined) : splits === 2 ? middles.indexOf(undefined) : 0
    const [a, b, c] = [0, 1, 2].map((k) => corners[(k + turnBy) % 3])
    const [ab, bc, ca] = [0, 1, 2].map((k) => middles[(k + turnBy) % 3])
    if (splits === 0) out.push(a, b, c)
    else if (splits === 1) out.push(a, ab, c, ab, b, c)
    else if (splits === 2) out.push(a, b, bc, a, bc, ca, ca, bc, c)
    else out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca)
  }
  whole.attributes = Object.fromEntries(Object.entries(values).map(([name, list]) => [name, attributes[name].constructor.from(list)]))
  whole.triangles = Uint32Array.from(out)
}
roundNeck(dress, 0.03)
roundNeck(dress, 0.01)
/**
 * The skin under the dress had been cut away, but in front the cut lay up to 6 mm above the neckline: one looked through
 * the slit at the inside of the back. Draw the cut down until it lies 18 mm under the cloth's edge.
 */
{
  const { POSITION, TEXCOORD_0: uv } = chest.attributes
  const isFront = ([x, y, z]) => y > CHEST + 0.05 && Math.abs(x) < 0.1 && z > 0
  const cloth = borderOf(dress).filter(isFront)
  const ends = new Set(borderOf(body).filter(isFront).map((p) => p.map((x) => Math.round(x * 1e5)).join()))
  const isEnd = Array.from({ length: POSITION.length / 3 }, (_, i) => ends.has(at(POSITION, i).map((x) => Math.round(x * 1e5)).join()))
  const inner = new Map()
  for (let t = 0; t < chest.triangles.length; t += 3) {
    const corners = [...chest.triangles.subarray(t, t + 3)]
    for (const i of corners) if (isEnd[i]) (inner.get(i) ?? inner.set(i, []).get(i)).push(...corners.filter((j) => !isEnd[j]))
  }
  const same = weld(POSITION)
  const news = new Map()
  let most = 0
  isEnd.forEach((is, i) => {
    if (!is) return
    const near = isEnd.flatMap((_, j) => (same[j] === same[i] ? inner.get(j) ?? [] : []))
    if (!near.length) return
    const place = at(POSITION, i)
    const from = scale(near.reduce((sum, j) => add(sum, at(POSITION, j)), [0, 0, 0]), 1 / near.length)
    const along = sub(place, from)
    const edge = cloth.reduce((a, b) => (Math.abs(b[0] - place[0]) < Math.abs(a[0] - place[0]) ? b : a))
    const factor = Math.max(0, place[1] - edge[1] + 0.018) / Math.max(-along[1], 0.3 * length(along))
    if (!factor) return
    most = Math.max(most, factor * length(along))
    const own = inner.get(i) ?? near
    const uvFrom = [0, 1].map((c) => own.reduce((sum, j) => sum + uv[2 * j + c], 0) / own.length)
    news.set(i, { place: add(place, scale(along, factor)), spot: [0, 1].map((c) => uv[2 * i + c] + (inner.has(i) ? factor * (uv[2 * i + c] - uvFrom[c]) : 0)) })
  })
  for (const [i, { place, spot }] of news) {
    put(POSITION, i, place)
    uv.set(spot, 2 * i)
  }
  console.log(`${news.size} points of the skin's edge drawn under the dress, by up to ${(1000 * most).toFixed(0)} mm`)
}
/** The skin of the shoulders stood through the dress round the neck. Lift the dress off it, with the cloth around. */
{
  const CLEAR = 0.004
  const { POSITION, NORMAL } = dress.attributes
  const count = POSITION.length / 3
  const under = join(join(head, chest), limbs)
  const upperBody = surface(under.attributes.POSITION, under.attributes.NORMAL, under.triangles, 0.015)
  const lift = new Float32Array(count)
  const away = new Float32Array(3 * count)
  for (let i = 0; i < count; i++) {
    const place = at(POSITION, i)
    put(away, i, at(NORMAL, i))
    if (place[1] < CHEST) continue
    const spot = upperBody.nearest(place)
    const straight = Math.abs(spot.height) > 0.0005 ? Math.abs(dot(unit(sub(place, spot.point)), spot.normal)) : 1
    if (straight < 0.8 || spot.distance > 0.03) continue
    lift[i] = Math.max(0, CLEAR - spot.height)
    put(away, i, spot.normal)
  }
  const needed = Float32Array.from(lift)
  // Cloth within 1 cm goes along by as much, so that a hem keeps its thickness; from there the lift runs out
  for (let i = 0; i < count; i++) {
    if (POSITION[3 * i + 1] < CHEST - 0.03) continue
    for (let j = 0; j < count; j++) if (needed[j] > lift[i] && length(sub(at(POSITION, i), at(POSITION, j))) < 0.01) lift[i] = needed[j]
  }
  const welded = weld(POSITION)
  const neighbours = Array.from({ length: count }, () => new Set())
  for (let t = 0; t < dress.triangles.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [welded[dress.triangles[t + k]], welded[dress.triangles[t + ((k + 1) % 3)]]]
      neighbours[a].add(b)
      neighbours[b].add(a)
    }
  const floor = Float32Array.from(lift)
  for (let i = 0; i < count; i++) floor[welded[i]] = Math.max(floor[welded[i]], floor[i])
  let field = Float32Array.from(floor)
  for (let round = 0; round < 14; round++) {
    const next = Float32Array.from(field)
    for (let i = 0; i < count; i++) {
      if (welded[i] !== i || !neighbours[i].size) continue
      let sum = 0
      for (const j of neighbours[i]) sum += field[j]
      next[i] = Math.max(floor[i], (0.97 * sum) / neighbours[i].size)
    }
    field = next
  }
  let most = 0
  for (let i = 0; i < count; i++) {
    const by = field[welded[i]]
    most = Math.max(most, by)
    put(POSITION, i, add(at(POSITION, i), scale(at(away, welded[i]), by)))
  }
  // The lift starts and ends in small steps: even them out along the neckline
  const beside = neckline(dress, welded)
  for (let round = 0; round < 12; round++) {
    const next = [...beside].map(([i, [a, b]]) => [i, add(scale(at(POSITION, i), 0.5), scale(add(at(POSITION, a), at(POSITION, b)), 0.25))])
    for (const [i, place] of next) put(POSITION, i, place)
  }
  for (let i = 0; i < count; i++) if (beside.has(welded[i])) put(POSITION, i, at(POSITION, welded[i]))
  console.log(`dress lifted off the shoulders by up to ${(1000 * most).toFixed(1)} mm`)
}
/**
 * Every material had been marked as double-sided. For those the app draws the lit side of a surface into the shadow map
 * as well, and the skin and the dress threw a pattern of stripes on themselves. Now only outsides are drawn. Cloth needs
 * its inside too where one can look at it, round the neck, the arms and under the skirt: those triangles come a second
 * time, turned over. From the edge on they run inwards, to 8 mm under the outside, which is deep enough for the shadow
 * map to tell the two apart (one of its pixels covers 5 mm).
 */
{
  const { attributes, triangles } = dress
  const { POSITION, NORMAL } = attributes
  const count = POSITION.length / 3
  const edge = borderOf(dress)
  const far = Float32Array.from({ length: count }, (_, i) => edge.reduce((least, point) => Math.min(least, length(sub(at(POSITION, i), point))), 1))
  const inner = []
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = [...triangles.subarray(t, t + 3)]
    if (corners.some((i) => far[i] < (POSITION[3 * i + 1] < 0.95 ? 0.35 : 0.07))) inner.push(...corners.reverse())
  }
  const used = [...new Set(inner)]
  const renumber = new Map(used.map((i, k) => [i, count + k]))
  /** The way out of the cloth, evened out over 15 mm: in the crease of a hem the points' own normals cross each other. */
  const outward = (i) => {
    let sum = [0, 0, 0]
    for (let j = 0; j < count; j++) if (Math.abs(POSITION[3 * i] - POSITION[3 * j]) < 0.015 && length(sub(at(POSITION, i), at(POSITION, j))) < 0.015) sum = add(sum, at(NORMAL, j))
    return unit(sum)
  }
  for (const [name, values] of Object.entries(attributes)) {
    const width = values.length / count
    const out = new values.constructor(values.length + used.length * width)
    out.set(values)
    used.forEach((i, k) => {
      let own = values.subarray(i * width, (i + 1) * width)
      if (name === 'NORMAL') own = own.map((x) => -x)
      if (name === 'POSITION') own = sub(own, scale(outward(i), Math.min(0.008, far[i])))
      out.set(own, values.length + k * width)
    })
    attributes[name] = out
  }
  dress.triangles = Uint32Array.from([...triangles, ...inner.map((i) => renumber.get(i))])
  console.log(`the inside of the dress: ${inner.length / 3} triangles`)
}
/** The shoes' colour, painted from the mask the export used as if it were the colour. */
function paintShoes() {
  const mask = readPng(imageBytes(json.textures[json.materials[shoes.material].pbrMetallicRoughness.baseColorTexture.index].source))
  const pixels = new Uint8Array(mask.width * mask.height * 3)
  const colours = [LACES, SOLE, SUEDE].map((colour) => colour.map(linear))
  for (let i = 0; i < mask.width * mask.height; i++) {
    const shares = [0, 1, 2].map((c) => mask.pixels[i * mask.channels + c] / 255)
    const total = shares[0] + shares[1] + shares[2]
    for (let c = 0; c < 3; c++) {
      const value = total > 0.05 ? (shares[0] * colours[0][c] + shares[1] * colours[1][c] + shares[2] * colours[2][c]) / total : colours[1][c] * 0.6
      pixels[3 * i + c] = Math.round(toSrgb(value))
    }
  }
  return { width: mask.width, height: mask.height, channels: 3, pixels }
}

// ---------------------------------------------------------------- the skin of the face and chest
/**
 * The skin's normal map has one pixel for 2 mm of face. Its broad forms are kept by turning the vertices' own normals
 * by it, which leaves the material's one normal map free for a small repeating picture of pores.
 */
const relief = readPng(imageBytes(json.textures[json.materials[body.material].normalTexture.index].source))
function foldIn({ attributes: { POSITION, NORMAL, TEXCOORD_0: uv }, triangles }) {
  const { width, height, channels, pixels } = relief
  const sample = (u, v, c) => {
    let sum = 0
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = clamp(Math.floor(u * width) + dx, 0, width - 1)
      const y = clamp(Math.floor(v * height) + dy, 0, height - 1)
      sum += pixels[(y * width + x) * channels + c] / 127.5 - 1
    }
    return sum / 5
  }
  const right = new Float32Array(POSITION.length)
  const down = new Float32Array(POSITION.length)
  for (let t = 0; t < triangles.length; t += 3) {
    const [a, b, c] = triangles.subarray(t, t + 3)
    const [p, q] = [sub(at(POSITION, b), at(POSITION, a)), sub(at(POSITION, c), at(POSITION, a))]
    const [u1, v1, u2, v2] = [uv[2 * b] - uv[2 * a], uv[2 * b + 1] - uv[2 * a + 1], uv[2 * c] - uv[2 * a], uv[2 * c + 1] - uv[2 * a + 1]]
    const det = u1 * v2 - u2 * v1
    if (Math.abs(det) < 1e-14) continue
    const along = scale(sub(scale(p, v2), scale(q, v1)), Math.sign(det))
    const across = scale(sub(scale(q, u1), scale(p, u2)), Math.sign(det))
    for (const i of [a, b, c]) {
      put(right, i, add(at(right, i), along))
      put(down, i, add(at(down, i), across))
    }
  }
  const turned = new Float32Array(NORMAL.length)
  const together = new Map()
  for (let i = 0; i < NORMAL.length / 3; i++) {
    const normal = at(NORMAL, i)
    const flat = (v) => unit(sub(v, scale(normal, dot(v, normal))))
    const [x, y] = [sample(uv[2 * i], uv[2 * i + 1], 0), sample(uv[2 * i], uv[2 * i + 1], 1)]
    const bent = unit(add(normal, add(scale(flat(at(right, i)), x), scale(flat(at(down, i)), -y))))
    put(turned, i, bent)
    const place = [...at(POSITION, i), ...normal].map((value, k) => Math.round(value * (k < 3 ? 1e5 : 20))).join()
    ;(together.get(place) ?? together.set(place, []).get(place)).push(i)
  }
  for (const group of together.values()) {
    const mean = unit(group.reduce((sum, i) => add(sum, at(turned, i)), [0, 0, 0]))
    for (const i of group) put(NORMAL, i, mean)
  }
}
foldIn(head)
foldIn(chest)
/** Pores and fine lines on 4 cm of skin, as a normal map that repeats. */
const PORES = { size: 512, repeats: 22 }
function drawPores() {
  const { size } = PORES
  const random = randomFrom(21)
  const high = new Float32Array(size * size)
  // Small irregular fields with fine lines between them (0.8 mm), on wider, softer unevenness (3 mm)
  const fields = 56
  const step = size / fields
  const seeds = Array.from({ length: fields * fields }, (_, k) => [((k % fields) + random()) * step, (Math.floor(k / fields) + random()) * step])
  const coarse = 16
  const waves = Array.from({ length: coarse * coarse }, () => random())
  const wave = (x, y) => {
    const [i, j] = [Math.floor(x), Math.floor(y)]
    const [s, t] = [smooth(0, 1, x - i), smooth(0, 1, y - j)]
    const w = (a, b) => waves[(b % coarse) * coarse + (a % coarse)]
    return mix(mix(w(i, j), w(i + 1, j), s), mix(w(i, j + 1), w(i + 1, j + 1), s), t)
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      let [first, second] = [Infinity, Infinity]
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const [cx, cy] = [Math.floor(x / step) + i, Math.floor(y / step) + j]
          const [hx, hy] = [(cx + fields) % fields, (cy + fields) % fields]
          const seed = seeds[hy * fields + hx]
          const d = Math.hypot(seed[0] + (cx - hx) * step - x, seed[1] + (cy - hy) * step - y)
          if (d < first) [first, second] = [d, first]
          else if (d < second) second = d
        }
      high[y * size + x] = 0.55 * smooth(0, 3.5, second - first) + 3 * wave((x * coarse) / size, (y * coarse) / size)
    }
  for (let k = 0; k < 1500; k++) {
    const [px, py] = [random() * size, random() * size]
    const r = 1.5 + 1.3 * random()
    const depth = 0.5 + 0.6 * random()
    for (let y = Math.floor(py - r); y <= py + r; y++)
      for (let x = Math.floor(px - r); x <= px + r; x++) {
        const d = Math.hypot(x - px, y - py) / r
        if (d < 1) high[((y + size) % size) * size + ((x + size) % size)] -= depth * (1 - d * d) ** 2
      }
  }
  const pixels = new Uint8Array(size * size * 3)
  const h = (x, y) => high[((y + size) % size) * size + ((x + size) % size)]
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const normal = unit([-(h(x + 1, y) - h(x - 1, y)) / 2, (h(x, y + 1) - h(x, y - 1)) / 2, 1])
      normal.forEach((value, c) => (pixels[3 * (y * size + x) + c] = Math.round(127.5 * (value + 1))))
    }
  return { width: size, height: size, channels: 3, pixels }
}
/** The head in three poses: as it is, with the lids shut, and with the mouth open. */
const POSES = [{}, { eyeBlinkLeft: 1, eyeBlinkRight: 1 }, { jawOpen: 0.5, mouthLowerDownLeft: 0.5, mouthLowerDownRight: 0.5, mouthUpperUpLeft: 0.5, mouthUpperUpRight: 0.5 }]
/** How sharply the skin bends at each vertex: the cosine of the largest angle to a neighbour's normal, passed on once. */
function bends({ attributes: { POSITION, NORMAL }, triangles }) {
  const same = weld(POSITION)
  const over = (combine) => {
    for (let t = 0; t < triangles.length; t += 3)
      for (let k = 0; k < 3; k++) combine(triangles[t + k], triangles[t + ((k + 1) % 3)])
  }
  const own = new Float32Array(same.length).fill(1)
  over((a, b) => {
    const cosine = dot(at(NORMAL, a), at(NORMAL, b))
    for (const i of [same[a], same[b]]) own[i] = Math.min(own[i], cosine)
  })
  const out = Float32Array.from(own)
  over((a, b) => {
    out[same[a]] = Math.min(out[same[a]], mix(own[same[b]], 1, 0.4))
    out[same[b]] = Math.min(out[same[b]], mix(own[same[a]], 1, 0.4))
  })
  return same.map((i) => out[i])
}
/** Where the skin is smoother than elsewhere, as ovals in its picture: middle, radii, roughness. After the file's own map. */
const SKIN_ROUGHNESS = 0.6
const SMOOTHER = [
  [0.2505, 0.274, 0.045, 0.019, 0.42], // lips
  [0.25, 0.222, 0.036, 0.034, 0.5], // nose
  [0.25, 0.107, 0.11, 0.045, 0.52] // forehead
]
const roughnessAt = (u, v) => SMOOTHER.reduce((rough, [x, y, rx, ry, least]) => mix(rough, least, 1 - smooth(0.6, 1, Math.hypot((u - x) / rx, (v - y) / ry))), SKIN_ROUGHNESS)
/**
 * The shade the head casts on itself (nostrils, lids, lips, ears, under the chin and the hair), worked out once from the
 * meshes. Red is how much light arrives, green the roughness, and alpha how much of a gleam is left: without that, the
 * edges of the lids, lips and nostrils shone white, as if nothing stood in the light's way.
 */
let shadePicture
{
  const SIZE = 1024
  // Hair shades the forehead and temples. At the back the last cards only left dark blots on the short hair beneath them
  const fringe = cut(cards, (corners) => corners.some((i) => cards.attributes.POSITION[3 * i + 2] > headPlace[2]))
  const near = [chest, eyes, upperTeeth, lower, fringe, dress]
  const seen = POSES.map((pose) => {
    const whole = posed(head, pose)
    return openness(whole, tracer([whole, ...near]), 0.06)
  })
  const chestSeen = openness(chest, tracer([head, ...near]), 0.06)
  const values = new Float32Array(SIZE * SIZE * 3).fill(1)
  const layOut = (whole, top, height, arrives, open) => {
    const bend = bends(whole)
    const uv = whole.attributes.TEXCOORD_0
    const count = uv.length / 2
    const [us, vs] = [0, 1].map((c) => Array.from({ length: count }, (_, i) => uv[2 * i + c]))
    const box = [us, vs].map((list) => [list.reduce((a, b) => Math.min(a, b)), list.reduce((a, b) => Math.max(a, b))])
    const second = new Float32Array(2 * count)
    for (let i = 0; i < count; i++) {
      second[2 * i] = mix(0.01, 0.99, (us[i] - box[0][0]) / (box[0][1] - box[0][0]))
      second[2 * i + 1] = top + height * mix(0.01, 0.99, (vs[i] - box[1][0]) / (box[1][1] - box[1][0]))
    }
    whole.attributes.TEXCOORD_1 = second
    const threes = new Float32Array(3 * count)
    const { POSITION, NORMAL } = whole.attributes
    for (let i = 0; i < count; i++) {
      const [x, y, z] = at(NORMAL, i)
      // Less below the chin, on the sides, underneath and behind, where the studio's ceiling and rear light lay on it like oil
      const place = mix(0.6, 1, smooth(-0.15, -0.03, POSITION[3 * i + 1] - headPlace[1])) * mix(0.4, 1, smooth(0.95, 0.5, Math.abs(x))) * mix(0.3, 1, smooth(-0.6, 0.2, y)) * mix(0.3, 1, smooth(-0.4, 0.3, z))
      threes.set([arrives(i), roughnessAt(us[i], vs[i]), place * smooth(0.05, 0.9, open[i]) * smooth(0.72, 0.95, bend[i])], 3 * i)
    }
    const { values: painted, known } = spread(whole, second, threes, SIZE, 3)
    for (let i = 0; i < known.length; i++) if (known[i]) values.set(painted.subarray(3 * i, 3 * i + 3), 3 * i)
  }
  layOut(head, 0, 0.76, (i) => 0.45 * seen[0][i] + 0.55 * Math.max(...seen.map((list) => list[i])), seen[0])
  layOut(chest, 0.78, 0.22, (i) => chestSeen[i], chestSeen)
  const pixels = new Uint8Array(SIZE * SIZE * 4).fill(255)
  for (let i = 0; i < SIZE * SIZE; i++) {
    pixels.set([values[3 * i], values[3 * i + 1], 0, Math.max(0.05, values[3 * i + 2])].map((x) => Math.round(255 * clamp(x))), 4 * i)
  }
  shadePicture = { width: SIZE, height: SIZE, channels: 4, pixels }
}

// ---------------------------------------------------------------- 8. expressions
const both = (name, weight) => ({ [`${name}Left`]: weight, [`${name}Right`]: weight })
/** The app's own recipe for each sound (packages/engine/src/face/rigs/visemeFold.ts), with a real closure for p, b and m. */
const LIPS_SHUT = { ...both('mouthPress', 0.45), mouthRollLower: 0.12, mouthRollUpper: 0.12 }
const SOUNDS = {
  sil: {},
  PP: LIPS_SHUT,
  FF: { jawOpen: 0.1, mouthFunnel: 0.1, ...both('mouthUpperUp', 0.25), mouthRollLower: 0.45 },
  TH: { jawOpen: 0.18, tongueOut: 0.35, ...both('mouthLowerDown', 0.15) },
  DD: { jawOpen: 0.2, ...both('mouthStretch', 0.1), mouthShrugUpper: 0.15 },
  kk: { jawOpen: 0.18, mouthShrugLower: 0.1, mouthShrugUpper: 0.1 },
  CH: { jawOpen: 0.15, mouthFunnel: 0.4, mouthPucker: 0.2, mouthShrugUpper: 0.1 },
  SS: { jawOpen: 0.06, ...both('mouthStretch', 0.25), ...both('mouthSmile', 0.1), ...both('mouthLowerDown', 0.2) },
  nn: { jawOpen: 0.12, ...both('mouthStretch', 0.08), mouthShrugUpper: 0.1 },
  RR: { jawOpen: 0.18, mouthFunnel: 0.25, mouthPucker: 0.1 },
  aa: { jawOpen: 0.6, ...both('mouthLowerDown', 0.2), ...both('mouthStretch', 0.1) },
  E: { jawOpen: 0.25, ...both('mouthSmile', 0.3), ...both('mouthStretch', 0.2), ...both('mouthLowerDown', 0.15) },
  I: { jawOpen: 0.2, ...both('mouthSmile', 0.2), ...both('mouthStretch', 0.15), ...both('mouthLowerDown', 0.1) },
  O: { jawOpen: 0.35, mouthFunnel: 0.1, mouthPucker: 0.8 },
  U: { jawOpen: 0.09, mouthFunnel: 0.08, mouthPucker: 1 }
}
const LOOKS = {
  lookUp: both('eyeLookUp', 1),
  lookDown: both('eyeLookDown', 1),
  lookLeft: { eyeLookOutLeft: 1, eyeLookInRight: 1 },
  lookRight: { eyeLookInLeft: 1, eyeLookOutRight: 1 }
}
const PRESETS = {
  neutral: {},
  aa: SOUNDS.aa,
  ih: SOUNDS.I,
  ou: SOUNDS.U,
  ee: SOUNDS.E,
  oh: SOUNDS.O,
  blink: both('eyeBlink', 1),
  blinkLeft: { eyeBlinkLeft: 1 },
  blinkRight: { eyeBlinkRight: 1 },
  ...LOOKS
}
const CUSTOM = {
  ...Object.fromEntries(FACE_SHAPES.map((name) => [name, { [name]: 1 }])),
  tongueOut: { tongueOut: 1, tongueDown: 0.35 }, // straight out, it ran into the upper lip
  mouthClose: LIPS_SHUT,
  mouthSmile: both('mouthSmile', 1),
  eyesClosed: both('eyeBlink', 1),
  ...Object.fromEntries(Object.entries(SOUNDS).filter(([name]) => name !== 'aa'))
}
lower.shapes.set('tongueOut', lower.shapes.get('tongue_out'))
lower.shapes.set('tongueDown', lower.shapes.get('tongue_down'))
for (const name of [...lower.shapes.keys()]) if (/^tongue_/.test(name)) lower.shapes.delete(name)
function emptyShape({ attributes: { POSITION } }) {
  return { move: new Float32Array(POSITION.length), turn: new Float32Array(POSITION.length) }
}

// ---------------------------------------------------------------- writing
const chunks = []
let written = 0
const views = []
const accessors = []
function addView(bytes, extra = {}) {
  const padding = (4 - (written % 4)) % 4
  chunks.push(Buffer.alloc(padding), bytes)
  views.push({ buffer: 0, byteOffset: written + padding, byteLength: bytes.length, ...extra })
  written += padding + bytes.length
  return views.length - 1
}
const bytesOf = (typed) => Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength)
const bounds = (values, width) => {
  const min = new Array(width).fill(Infinity)
  const max = new Array(width).fill(-Infinity)
  values.forEach((x, i) => {
    min[i % width] = Math.min(min[i % width], x)
    max[i % width] = Math.max(max[i % width], x)
  })
  return { min, max }
}
const COMPONENTS = new Map([[Int8Array, 5120], [Uint8Array, 5121], [Int16Array, 5122], [Uint16Array, 5123], [Uint32Array, 5125], [Float32Array, 5126]])
function addAccessor(values, type, { normalized, withBounds, target } = {}) {
  const width = WIDTHS[type]
  const accessor = { bufferView: addView(bytesOf(values), target ? { target } : {}), componentType: COMPONENTS.get(values.constructor), count: values.length / width, type }
  if (normalized) accessor.normalized = true
  if (withBounds) Object.assign(accessor, bounds(values, width))
  return accessors.push(accessor) - 1
}
const ATTRIBUTE_TYPES = { POSITION: 'VEC3', NORMAL: 'VEC3', TEXCOORD_0: 'VEC2', TEXCOORD_1: 'VEC2', JOINTS_0: 'VEC4', WEIGHTS_0: 'VEC4', COLOR_0: 'VEC4' }
/** A shape's numbers, only where they are not zero, as 16-bit fractions of a metre (steps of 0.03 mm). */
function addSparse(values, least, withBounds) {
  const places = []
  for (let i = 0; i < values.length / 3; i++) if (Math.max(Math.abs(values[3 * i]), Math.abs(values[3 * i + 1]), Math.abs(values[3 * i + 2])) > least) places.push(i)
  const accessor = { componentType: 5122, normalized: true, count: values.length / 3, type: 'VEC3' }
  const rows = new Int16Array(3 * places.length)
  places.forEach((place, i) => {
    for (let c = 0; c < 3; c++) rows[3 * i + c] = Math.round(32767 * clamp(values[3 * place + c], -1, 1))
  })
  if (places.length) {
    const indices = values.length / 3 > 65535 ? Uint32Array.from(places) : Uint16Array.from(places)
    accessor.sparse = {
      count: places.length,
      indices: { bufferView: addView(bytesOf(indices)), componentType: COMPONENTS.get(indices.constructor) },
      values: { bufferView: addView(bytesOf(rows)) }
    }
  }
  if (withBounds) {
    const { min, max } = places.length ? bounds(rows, 3) : { min: [0, 0, 0], max: [0, 0, 0] }
    const full = places.length === values.length / 3
    Object.assign(accessor, { min: full ? min : min.map((x) => Math.min(0, x)), max: full ? max : max.map((x) => Math.max(0, x)) })
  }
  return accessors.push(accessor) - 1
}
/** Each joint once for a vertex (the body named some twice, which glTF forbids), the strongest first, adding up to 1. */
function tidyWeights({ JOINTS_0, WEIGHTS_0 }) {
  for (let i = 0; i < (JOINTS_0?.length ?? 0); i += 4) {
    const shares = new Map()
    for (let k = i; k < i + 4; k++) if (WEIGHTS_0[k] > 0) shares.set(JOINTS_0[k], (shares.get(JOINTS_0[k]) ?? 0) + WEIGHTS_0[k])
    const list = [...shares].sort((a, b) => b[1] - a[1])
    const total = list.reduce((sum, [, share]) => sum + share, 0)
    for (let k = 0; k < 4; k++) {
      JOINTS_0[i + k] = list[k]?.[0] ?? 0
      WEIGHTS_0[i + k] = (list[k]?.[1] ?? 0) / total
    }
  }
}
const shapeNames = new Map()
function addMesh(node, name, parts) {
  const names = [...new Set(parts.flatMap((p) => [...p.shapes.keys()]))]
  const primitives = parts.map((p) => {
    tidyWeights(p.attributes)
    const vertices = p.attributes.POSITION.length / 3
    const attributes = {}
    for (const [attribute, values] of Object.entries(p.attributes)) {
      const type = ATTRIBUTE_TYPES[attribute]
      if (!type) continue
      const packed = attribute === 'COLOR_0' ? Uint8Array.from(values, (x) => Math.round(255 * clamp(x))) : values
      attributes[attribute] = addAccessor(packed, type, { normalized: attribute === 'COLOR_0', withBounds: attribute === 'POSITION', target: 34962 })
    }
    const triangles = vertices > 65535 ? p.triangles : Uint16Array.from(p.triangles)
    const primitive = { attributes, indices: addAccessor(triangles, 'SCALAR', { target: 34963 }), material: p.material }
    if (names.length) primitive.targets = names.map((shape) => {
      const { move, turn: turned } = p.shapes.get(shape) ?? emptyShape(p)
      return { POSITION: addSparse(move, 1.5e-5, true), NORMAL: addSparse(turned, 1e-3, false) }
    })
    return primitive
  })
  const mesh = { name, primitives }
  if (names.length) Object.assign(mesh, { extras: { targetNames: names }, weights: names.map(() => 0) })
  json.nodes[node].mesh = meshes.push(mesh) - 1
  shapeNames.set(node, names)
}
const images = []
const textures = []
const addImage = (name, bytes, mimeType) => images.push({ name, mimeType, bufferView: addView(bytes) }) - 1
const addTexture = (image, sampler = 0) => textures.push({ sampler, source: image }) - 1
const kept = new Map()
/** One of the file's own textures, copied once. */
const keep = (texture) => {
  const image = json.textures[texture.index].source
  if (!kept.has(image)) kept.set(image, addTexture(addImage(json.images[image].name, imageBytes(image), json.images[image].mimeType)))
  return { index: kept.get(image) }
}
const drawn = (name, picture, sampler) => {
  const bytes = writePng(picture)
  console.log(`drew ${name}: ${picture.width} x ${picture.height}, ${(bytes.length / 1024).toFixed(0)} KB`)
  return { index: addTexture(addImage(name, bytes, 'image/png'), sampler) }
}
const old = (whole) => json.materials[whole.material]
const materials = []
const addMaterial = (material) => materials.push(material) - 1
const specular = (specularFactor) => ({ extensions: { KHR_materials_specular: { specularFactor } } })

const oldSkin = old(body)
const skinColour = keep(oldSkin.pbrMetallicRoughness.baseColorTexture)
const oldTeeth = old(upperTeeth)
const oldDress = old(dress)
const oldShoes = old(shoes)
const oldEyes = old(eyes)
const shade = { index: drawn('Aria_Shade', shadePicture).index, texCoord: 1 }
head.material = chest.material = addMaterial({
  name: '.Human_Face',
  doubleSided: false,
  normalTexture: { ...drawn('Aria_Pores', drawPores()), scale: 0.4, extensions: { KHR_texture_transform: { scale: [PORES.repeats, PORES.repeats] } } },
  occlusionTexture: shade,
  pbrMetallicRoughness: { baseColorTexture: skinColour, metallicRoughnessTexture: shade, metallicFactor: 0 },
  extensions: { KHR_materials_specular: { specularFactor: 0.4, specularTexture: shade } }
})
limbs.material = addMaterial({ name: '.Human', doubleSided: false, normalTexture: keep(oldSkin.normalTexture), pbrMetallicRoughness: { baseColorTexture: skinColour, metallicFactor: 0, roughnessFactor: SKIN_ROUGHNESS }, ...specular(0.25) })
lining.material = addMaterial({ name: '.Human_Mouth', doubleSided: false, pbrMetallicRoughness: { baseColorTexture: skinColour, baseColorFactor: [0.8, 0.5, 0.5, 1], metallicFactor: 0, roughnessFactor: 0.8 }, ...specular(0) })
const hairCanvas = newCanvas(ATLAS.size, ATLAS.size, 0.6)
drawTufts(hairCanvas)
drawScalp(hairCanvas)
bleed(hairCanvas)
hair.material = addMaterial({ name: 'HG_Hair', doubleSided: true, alphaMode: 'BLEND', pbrMetallicRoughness: { baseColorTexture: drawn('Aria_Hair', paint(hairCanvas, HAIR)), metallicFactor: 0, roughnessFactor: 0.8 }, ...specular(0) })
brows.material = addMaterial({ name: 'HG_Brows', doubleSided: false, alphaMode: 'BLEND', pbrMetallicRoughness: { baseColorTexture: drawn('Aria_Brow', browPicture), metallicFactor: 0, roughnessFactor: 0.8 }, ...specular(0.05) })
lashes.material = addMaterial({ name: 'HG_Lashes', doubleSided: true, alphaMode: 'BLEND', pbrMetallicRoughness: { baseColorTexture: drawn('Aria_Lashes', drawLashes()), metallicFactor: 0, roughnessFactor: 0.9 }, ...specular(0.02) })
eyes.material = addMaterial({ name: '.HG_Eyes_Inner', doubleSided: false, pbrMetallicRoughness: { baseColorTexture: keep(oldEyes.pbrMetallicRoughness.baseColorTexture), metallicFactor: 0, roughnessFactor: 0.12 }, ...specular(0.42) })
upperTeeth.material = lower.material = addMaterial({
  name: '.HG_Teeth',
  doubleSided: false,
  normalTexture: keep(oldTeeth.normalTexture),
  pbrMetallicRoughness: { baseColorTexture: keep(oldTeeth.pbrMetallicRoughness.baseColorTexture), metallicFactor: 0, roughnessFactor: 0.3 },
  extensions: { KHR_materials_specular: { specularFactor: 0.4, specularTexture: drawn('Aria_Mouth_Gleam', gleam) } }
})
dress.material = addMaterial({ name: '.HG_Dress_1', doubleSided: false, normalTexture: keep(oldDress.normalTexture), pbrMetallicRoughness: { baseColorTexture: keep(oldDress.pbrMetallicRoughness.baseColorTexture), baseColorFactor: [...DRESS, 1], metallicRoughnessTexture: keep(oldDress.pbrMetallicRoughness.metallicRoughnessTexture), metallicFactor: 0 } })
shoes.material = addMaterial({ name: '.HG_Suede_Dress_Shoe', doubleSided: false, normalTexture: keep(oldShoes.normalTexture), pbrMetallicRoughness: { baseColorTexture: drawn('Aria_Shoes', paintShoes()), metallicRoughnessTexture: keep(oldShoes.pbrMetallicRoughness.metallicRoughnessTexture), metallicFactor: 0 }, ...specular(0.05) })

const meshes = []
const bodyNode = json.nodes[NODES.body]
json.nodes.push({ name: 'HG_Body_Below', skin: bodyNode.skin })
const below = json.nodes.length - 1
const root = json.nodes[parents.get(NODES.body)]
root.children.splice(root.children.indexOf(NODES.body) + 1, 0, below)
addMesh(NODES.body, 'Aria_Head', [head, lining])
addMesh(below, 'Aria_Body', [chest, limbs])
addMesh(NODES.hair, 'Aria_Hair', [hair])
addMesh(NODES.eyes, 'Aria_Eyes', [eyes])
addMesh(NODES.brows, 'Aria_Brows', [brows])
addMesh(NODES.lashes, 'Aria_Lashes', [lashes])
addMesh(NODES.lowerTeeth, 'Aria_LowerTeeth', [lower])
addMesh(NODES.upperTeeth, 'Aria_UpperTeeth', [upperTeeth])
addMesh(NODES.dress, 'Aria_Dress', [dress])
addMesh(NODES.shoes, 'Aria_Shoes', [shoes])

const vrm = json.extensions.VRMC_vrm
/** Bind an expression to every mesh that has the shapes it is made of. */
function bindsFor(recipe) {
  const binds = []
  for (const [shape, weight] of Object.entries(recipe)) {
    const before = binds.length
    for (const [node, names] of shapeNames) if (names.includes(shape)) binds.push({ node, index: names.indexOf(shape), weight })
    if (binds.length === before) throw new Error(`no mesh has the shape ${shape}`)
  }
  return binds
}
const expression = (recipe, before = {}, change = {}) => {
  const morphTargetBinds = bindsFor(recipe)
  const made = { isBinary: false, overrideBlink: 'none', overrideLookAt: 'none', overrideMouth: 'none', ...before, morphTargetBinds, ...change }
  if (!morphTargetBinds.length) delete made.morphTargetBinds
  return made
}
{
  const { preset, custom } = vrm.expressions
  const oldNames = json.meshes[0].extras.targetNames
  const recipeOf = ({ morphTargetBinds = [] }) => Object.fromEntries(morphTargetBinds.map(({ index, weight }) => [oldNames[index], weight]))
  vrm.expressions = {
    preset: Object.fromEntries(Object.entries(preset).map(([name, before]) => [name, expression(PRESETS[name] ?? recipeOf(before), before)])),
    // While the app turns an eye itself, the look-at steps back by as much, so that the two do not add up
    custom: Object.fromEntries(Object.entries(CUSTOM).map(([name, recipe]) => [name, expression(recipe, custom[name], /^eyeLook/.test(name) ? { overrideLookAt: 'blend' } : {})]))
  }
}
/** Look from between the eyes, not from the joint at the base of the skull, and turn as far as the eyes really turn. */
vrm.lookAt = {
  ...vrm.lookAt,
  offsetFromHeadBone: ['Left', 'Right'].reduce((sum, eye) => {
    const joint = eye === 'Left' ? NODES.leftEye : NODES.rightEye
    return add(sum, scale(add(json.nodes[joint].translation, sub(eyePlaces[eye], placeOf(joint))), 0.5))
  }, [0, 0, 0]),
  rangeMapHorizontalInner: { inputMaxValue: LOOK.side, outputScale: 1 },
  rangeMapHorizontalOuter: { inputMaxValue: LOOK.side, outputScale: 1 },
  rangeMapVerticalUp: { inputMaxValue: LOOK.up, outputScale: 1 },
  rangeMapVerticalDown: { inputMaxValue: LOOK.down, outputScale: 1 }
}

for (const skinned of json.skins) skinned.inverseBindMatrices = addAccessor(read(skinned.inverseBindMatrices), 'MAT4')
for (const thing of [...json.nodes, ...json.scenes]) delete thing.extras
const bytes = Buffer.concat(chunks)
Object.assign(json, {
  meshes,
  materials,
  images,
  textures,
  accessors,
  bufferViews: views,
  samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
  buffers: [{ byteLength: bytes.length + ((4 - (bytes.length % 4)) % 4) }],
  extensionsUsed: ['VRMC_vrm', 'VRMC_node_constraint', 'KHR_materials_specular', 'KHR_texture_transform', 'KHR_mesh_quantization'],
  extensionsRequired: ['KHR_mesh_quantization']
})
const padded = (buffer, fill) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4, fill)])
const text = padded(Buffer.from(JSON.stringify(json)), 0x20)
const binary = padded(bytes, 0)
const header = Buffer.alloc(20)
header.write('glTF', 0, 'latin1')
header.writeUInt32LE(2, 4)
header.writeUInt32LE(28 + text.length + binary.length, 8)
header.writeUInt32LE(text.length, 12)
header.write('JSON', 16, 'latin1')
const second = Buffer.alloc(8)
second.writeUInt32LE(binary.length, 0)
second.write('BIN\0', 4, 'latin1')
writeFileSync(destination, Buffer.concat([header, text, second, binary]))

const triangleTotal = meshes.flatMap((mesh) => mesh.primitives).reduce((sum, p) => sum + accessors[p.indices].count / 3, 0)
console.log(`${destination}: ${((28 + text.length + binary.length) / 1048576).toFixed(2)} MiB, ${triangleTotal} triangles, ${meshes.flatMap((m) => m.primitives).length} draw calls`)
