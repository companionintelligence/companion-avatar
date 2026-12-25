/**
 * companion-clothes.mjs: puts clothes in Companion's colours, and its logo on them. rocketbox-hd.mjs uses it on the Microsoft
 * Rocketbox avatars and rpm-materials.mjs on the Ready Player Me ones, whose licences allow that. WARDROBE says what changes
 * on whom.
 *
 * Paint keeps the cloth: a pixel stays as light or as dark as it was, so folds, seams and weave stay, and gets the new
 * colour. Which pixels are cloth is told by their colour, so skin, buttons and other clothes beside it stay as they are.
 */
import { readFileSync } from 'node:fs'
import { at, toMetres, turn } from './avatar-mesh.mjs'
import { sharp } from './sharp.mjs'

const LOGO = readFileSync(new URL('../apps/web/public/assets/2024_CI__Logo_Banner_Color.svg', import.meta.url), 'utf8')
const [, LOGO_WIDTH, LOGO_HEIGHT] = LOGO.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).map(Number)
/** The round mark is the left part of the logo. */
const MARK_WIDTH = 292

/** A cloth's colour on the picture: its hue in degrees, how strong its colour is for its lightness, and its lightness. */
const PINK = { hue: [340, 32], strength: [0.12, 1], light: [0, 1] }
const WOOL = { hue: [70, 165], strength: [0, 0.05], light: [0.35, 1] }
const LEATHER = { hue: [22, 60], strength: [0.07, 0.3], light: [0, 0.56] }
const TAUPE = { hue: [48, 98], strength: [0.03, 0.09], light: [0.2, 0.62] }
const GREY_CLOTH = { hue: [0, 360], strength: [0, 0.05], light: [0.27, 0.62] }
const STRIPES = { hue: [0, 360], strength: [0, 0.3], light: [0, 0.6] }
const BLUE = { hue: [200, 245], strength: [0.1, 1], light: [0, 1] }
const MAGENTA = { hue: [305, 355], strength: [0.07, 1], light: [0, 1] }
const OLIVE = { hue: [100, 140], strength: [0.05, 1], light: [0, 0.6] }
const SALMON = { hue: [25, 48], strength: [0.08, 0.3], light: [0, 0.62] }
const NAVY = { hue: [262, 325], strength: [0, 0.2], light: [0, 0.5] }
const WHITE = { hue: [0, 360], strength: [0, 0.03], light: [0.68, 1] }
const GREY = { hue: [0, 360], strength: [0, 0.03], light: [0.3, 0.6] }

const everywhere = [[0, 0, 1, 1]]
/**
 * By the name of a body's colour picture:
 *   clear: prints that go. The cloth around `box` is drawn together over it, with the weave of the place `weave` below it.
 *   turn:  prints that read backwards on the body: the same box and weave, but the print comes back the other way round.
 *   paint: cloth of the colour `cloth` in the boxes `on` becomes `to`, with `lighter` times its lightness.
 *   logo:  the logo or its round mark, `width` metres wide, `x` metres to the wearer's left and `y` above the floor, on the
 *          front or the `back`.
 *   matt:  places where the picture of gloss and metal still shows an emblem that is not on the cloth any more.
 * Boxes are [left, top, right, bottom] on the picture, from 0 to 1.
 */
const WARDROBE = {
  // Women
  f001_body_color: { paint: [{ cloth: PINK, on: [[0, 0.2, 1, 1], [0.3, 0, 0.7, 0.3]], to: '#168a88', lighter: 0.86 }] },
  f002_body_color: { paint: [{ cloth: WOOL, on: [[0, 0, 1, 0.8]], to: '#a0cdc6', lighter: 0.97 }], logo: [{ mark: true, width: 0.045, x: 0.105, y: 1.325 }] },
  f004_body_color: { paint: [{ cloth: LEATHER, on: [[0.3, 0, 0.7, 1], [0, 0.26, 1, 0.52]], to: '#0e5765', lighter: 1.1 }] },
  f007_body_color: { paint: [{ cloth: PINK, on: [[0.44, 0.5, 0.56, 0.68]], to: '#00a9a7', lighter: 1.05 }] },
  f009_body_color: { paint: [{ cloth: TAUPE, on: [[0, 0.26, 1, 0.52], [0.3, 0, 0.7, 0.96]], to: '#22606c', lighter: 0.95 }] },
  f019_body_color: { paint: [{ cloth: GREY_CLOTH, on: [[0.29, 0, 0.71, 0.78]], to: '#2a7a7c', lighter: 1.08 }] },
  // Men
  m002_body_color: {
    paint: [{ cloth: STRIPES, on: [[0.3, 0, 0.7, 0.93], [0, 0.43, 0.31, 0.63], [0.69, 0.43, 1, 0.63]], to: '#066c80', lighter: 1.15 }],
    logo: [{ mark: true, width: 0.055, x: 0.09, y: 1.4 }]
  },
  m006_body_color: { paint: [{ cloth: BLUE, on: everywhere, to: '#00a9a7', lighter: 1.05 }, { cloth: MAGENTA, on: everywhere, to: '#8ce6dd', lighter: 1.3 }] },
  m009_body_color: { paint: [{ cloth: OLIVE, on: everywhere, to: '#0b5a6a', lighter: 1.05 }], logo: [{ mark: true, width: 0.055, x: 0.147, y: 1.238 }] },
  m013_body_color: { paint: [{ cloth: SALMON, on: [[0.27, 0.02, 0.73, 0.66], [0.4, 0.6, 0.6, 0.93], [0.3, 0.76, 0.7, 0.845]], to: '#1c9391', lighter: 1.15 }] },
  m017_body_color: {
    clear: [{ box: [0.535, 0.775, 0.625, 0.838], weave: -0.06 }, { box: [0.438, 0.535, 0.592, 0.675], weave: 0.16 }],
    paint: [{ cloth: NAVY, on: [[0.3, 0, 0.7, 0.93], [0, 0.42, 0.31, 0.61], [0.69, 0.42, 1, 0.61]], to: '#0d4552', lighter: 1.12 }],
    logo: [{ width: 0.26, x: 0, y: 1.37 }]
  },
  m010_body_color: {
    paint: [
      { cloth: WHITE, on: [[0.355, 0.47, 0.64, 0.815], [0.2, 0.45, 0.235, 0.49]], to: '#8fe0d8', lighter: 0.98 },
      // The diamonds, which touch the collar, but not the collar: it is as grey as they are.
      {
        cloth: GREY,
        on: [
          [0.42, 0.48, 0.452, 0.497], [0.41, 0.497, 0.46, 0.51], [0.41, 0.51, 0.469, 0.53], [0.405, 0.53, 0.48, 0.805],
          [0.548, 0.47, 0.59, 0.49], [0.5435, 0.49, 0.59, 0.5], [0.5385, 0.5, 0.59, 0.51], [0.5345, 0.51, 0.59, 0.52], [0.531, 0.52, 0.595, 0.53], [0.52, 0.53, 0.595, 0.805]
        ],
        to: '#0c8587',
        lighter: 1.25
      }
    ]
  },
  // Ready Player Me. The sleeve hides half of the words on the jacket's chest, which are on its back as well: the mark stays.
  // A metal crown was there before, on the shirt as well.
  jacket: {
    clear: [{ box: [0.873, 0.6225, 0.9365, 0.6455], weave: 0.04 }],
    matt: [[0.868, 0.592, 0.927, 0.638], [0.71, 0.628, 0.757, 0.674]]
  },
  // The name on the left sleeve
  t_shirt: { turn: [{ box: [0.199, 0.209, 0.311, 0.251], weave: -0.05 }] },
  // The shirt of rpm-mixamo-t-posed, on which two ovals were left where logos had been.
  plain_shirt: {
    clear: [{ box: [0.3, 0.41, 0.455, 0.5], weave: 0.1 }, { box: [0.645, 0.365, 0.895, 0.54], weave: 0.18 }],
    paint: [{ cloth: NAVY, on: everywhere, to: '#0d4552', lighter: 1.25 }],
    logo: [{ mark: true, width: 0.055, x: 0.075, y: 1.36 }, { width: 0.2, x: 0, y: 1.38, back: true }]
  }
}

// ── colours: OKLab, in which lightness and colour are apart ──────────────────────────────────────────────────────────
const LINEAR = Float64Array.from({ length: 256 }, (_, v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
const encode = (v) => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)))

function toLab(r, g, b) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ]
}
function fromLab([L, A, B]) {
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
  ]
}
const labOf = (hex) => toLab(...[1, 3, 5].map((i) => LINEAR[parseInt(hex.slice(i, i + 2), 16)]))

/** How far a value is inside a range, from 0 to 1, with soft ends. */
const inside = (value, [from, to], soft) => Math.min(1, Math.max(0, (value - from) / soft + 0.5), Math.max(0, (to - value) / soft + 0.5))
const hueInside = (hue, [from, to]) => {
  if (to - from >= 360) return 1
  const width = (to - from + 360) % 360
  return inside((hue - from + 540) % 360 - 180 < -90 ? (hue - from + 360) % 360 : (hue - from + 540) % 360 - 180, [0, width], 6)
}

function paint({ data, size }, { cloth, on, to, lighter }) {
  const [light, a, b] = labOf(to)
  const done = new Uint8Array(size * size)
  for (const [left, top, right, bottom] of on) {
    for (let y = Math.floor(top * size); y < bottom * size; y++) {
      for (let x = Math.floor(left * size); x < right * size; x++) {
        const i = y * size + x
        if (done[i]) continue
        done[i] = 1
        const old = toLab(LINEAR[data[3 * i]], LINEAR[data[3 * i + 1]], LINEAR[data[3 * i + 2]])
        const strength = Math.hypot(old[1], old[2]) / Math.max(old[0], 0.05)
        const hue = ((Math.atan2(old[2], old[1]) * 180) / Math.PI + 360) % 360
        const share = inside(old[0], cloth.light, 0.1) * inside(strength, cloth.strength, 0.02) * hueInside(hue, cloth.hue)
        if (!share) continue
        // The same colour in more or less light: OKLab then grows and shrinks in all three directions alike.
        const L = old[0] * lighter
        const fresh = [L, (a / light) * L, (b / light) * L]
        const mixed = fromLab(old.map((v, k) => v + (fresh[k] - v) * share))
        for (let k = 0; k < 3; k++) data[3 * i + k] = encode(mixed[k])
      }
    }
  }
}

/** Draws the cloth around a box together over it, and lays the weave of another place on it. */
function clear({ data, size }, { box, weave }) {
  const [left, top, right, bottom] = box.map((v) => Math.round(v * size))
  const [width, height] = [right - left, bottom - top]
  const shift = Math.round(weave * size)
  // Fine cloth: a place less its own surroundings
  const detail = (x, y, k) => {
    let sum = 0
    for (let dy = -6; dy <= 6; dy += 3) for (let dx = -6; dx <= 6; dx += 3) sum += data[3 * ((y + dy) * size + x + dx) + k]
    return data[3 * (y * size + x) + k] - sum / 25
  }
  const edge = (x, y, k) => {
    let sum = 0
    for (let d = -4; d <= 4; d++) sum += x === left || x === right ? data[3 * ((y + d) * size + x) + k] : data[3 * (y * size + x + d) + k]
    return sum / 9
  }
  const fill = new Float64Array(3 * width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const near = [1 / (x + 1), 1 / (width - x), 1 / (y + 1), 1 / (height - y)].map((v) => v * v)
      const all = near.reduce((sum, v) => sum + v)
      for (let k = 0; k < 3; k++) {
        const smooth = (near[0] * edge(left, top + y, k) + near[1] * edge(right, top + y, k) + near[2] * edge(left + x, top, k) + near[3] * edge(left + x, bottom, k)) / all
        fill[3 * (y * width + x) + k] = smooth + detail(left + x, top + y + shift, k)
      }
    }
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) for (let k = 0; k < 3; k++) data[3 * ((top + y) * size + left + x) + k] = Math.min(255, Math.max(0, Math.round(fill[3 * (y * width + x) + k])))
  }
}

/** Takes a print off the cloth and puts it back the other way round, on the light and dark that is there. */
function turnPrint(picture, change) {
  const { data, size } = picture
  const printed = Uint8Array.from(data)
  clear(picture, change)
  const cloth = Uint8Array.from(data)
  const [left, top, right, bottom] = change.box.map((v) => Math.round(v * size))
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const [to, from] = [3 * (y * size + x), 3 * (y * size + left + right - 1 - x)]
      for (let k = 0; k < 3; k++) data[to + k] = Math.min(255, Math.max(0, cloth[to + k] + printed[from + k] - cloth[from + k]))
    }
  }
}

/**
 * Where a place on the body is on its picture: u and v as a + b·right + c·up, in metres from there, for the piece of cloth
 * that somebody in front of the wearer sees, or behind them.
 */
function placeOnPicture({ bind, position, normal, triangles, others: { TEXCOORD_0: uv } }, { x, y, back }, reach) {
  const seen = ([px, py, pz]) => (back ? [x - px, py - y, -pz] : [px - x, py - y, pz])
  const spots = Array.from({ length: position.length / 3 }, (_, i) => seen(toMetres(bind, at(position, i))))
  const piece = spots.map((_, i) => i)
  const pieceOf = (i) => {
    while (piece[i] !== i) i = piece[i] = piece[piece[i]]
    return i
  }
  let [front, nearest] = [undefined, -Infinity]
  for (let i = 0; i < triangles.length; i += 3) {
    const corners = [triangles[i], triangles[i + 1], triangles[i + 2]]
    piece[pieceOf(corners[1])] = pieceOf(corners[0])
    piece[pieceOf(corners[2])] = pieceOf(corners[0])
    const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = corners.map((corner) => spots[corner])
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    const p = (bx * cy - by * cx) / area
    const q = (cx * ay - cy * ax) / area
    const z = p * az + q * bz + (1 - p - q) * cz
    if (area > 0 && p >= 0 && q >= 0 && p + q <= 1 && z > nearest) [front, nearest] = [corners[0], z]
  }
  if (front === undefined) throw new Error(`no cloth at ${x}, ${y}`)
  const sums = [0, 1, 2].map(() => new Float64Array(5))
  spots.forEach(([right, up], i) => {
    const facing = turn(bind, at(normal, i))[2] * (back ? -1 : 1)
    if (pieceOf(i) !== pieceOf(front) || Math.abs(right) > reach || Math.abs(up) > reach || facing < 0.35) return
    const weight = Math.exp(-(right ** 2 + up ** 2) / (reach / 2) ** 2)
    const row = [1, right, up]
    row.forEach((v, r) => [...row, uv[2 * i], uv[2 * i + 1]].forEach((w, c) => (sums[r][c] += weight * v * w)))
  })
  for (let r = 0; r < 3; r++) {
    if (Math.abs(sums[r][r]) < 1e-9) throw new Error(`too few points around ${x}, ${y}`)
    for (let c = 4; c >= r; c--) sums[r][c] /= sums[r][r]
    for (let other = 0; other < 3; other++) {
      if (other !== r) for (let c = 4; c >= r; c--) sums[other][c] -= sums[other][r] * sums[r][c]
    }
  }
  return [sums.map((row) => row[3]), sums.map((row) => row[4])]
}

/** Prints the logo. It follows the light and dark of the cloth. */
async function print({ data, size }, { mark = false, width, ...place }, mesh) {
  const across = mark ? MARK_WIDTH : LOGO_WIDTH
  const metre = width / across
  const [u, v] = placeOnPicture(mesh, place, Math.max(width * 0.6, 0.09))
  const matrix = [u[1] * metre, v[1] * metre, -u[2] * metre, -v[2] * metre]
  const start = [u, v].map(([middle, right, up]) => middle - (right * metre * across) / 2 + (up * metre * LOGO_HEIGHT) / 2)
  const paths = [...LOGO.matchAll(/class="cls-(\d)" d="(M([\d.]+)[^"]+)"/g)].filter(([, , , from]) => !mark || Number(from) < MARK_WIDTH)
  const colours = { 1: '#066c80', 2: '#00a9a7', 3: '#72ddd4' }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><g transform="matrix(${[...matrix, ...start].map((n) => n * size)})">${paths.map(([, kind, d]) => `<path fill="${colours[kind]}" d="${d}"/>`).join('')}</g></svg>`
  const ink = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer()
  let [light, count] = [0, 0]
  const lightness = (i) => toLab(LINEAR[data[3 * i]], LINEAR[data[3 * i + 1]], LINEAR[data[3 * i + 2]])[0]
  for (let i = 0; i < size * size; i++) if (ink[4 * i + 3]) [light, count] = [light + lightness(i), count + 1]
  if (!count) throw new Error('the logo is not on the picture')
  for (let i = 0; i < size * size; i++) {
    const share = (0.94 * ink[4 * i + 3]) / 255
    if (!share) continue
    const shade = (lightness(i) / (light / count)) ** 3
    for (let k = 0; k < 3; k++) {
      const under = LINEAR[data[3 * i + k]]
      data[3 * i + k] = encode(under + (LINEAR[ink[4 * i + k]] * shade - under) * share)
    }
  }
}

/** Changes a picture as WARDROBE says under this name: `data` holds its pixels, three bytes each. */
export async function dress(name, picture, mesh) {
  const { clear: prints = [], turn: backwards = [], paint: cloths = [], logo: logos = [] } = WARDROBE[name]
  for (const change of prints) clear(picture, change)
  for (const change of backwards) turnPrint(picture, change)
  for (const change of cloths) paint(picture, change)
  for (const change of logos) await print(picture, change, mesh)
}

/** Changes the picture of gloss and metal: a box of `matt` becomes like the cloth on its edge. Three values each pixel. */
export function dressGloss(name, { data, size }) {
  for (const box of WARDROBE[name].matt ?? []) {
    const [left, top, right, bottom] = box.map((v) => Math.round(v * size))
    const pixels = []
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) pixels.push([x, y])
    const edge = pixels.filter(([x, y]) => x === left || x === right - 1 || y === top || y === bottom - 1)
    for (let k = 0; k < 3; k++) {
      const cloth = edge.reduce((sum, [x, y]) => sum + data[3 * (y * size + x) + k], 0) / edge.length
      for (const [x, y] of pixels) data[3 * (y * size + x) + k] = cloth
    }
  }
}

/** The same for a body's picture file. One that WARDROBE does not name stays as it is, byte for byte. */
export async function dressFile(name, bytes, mesh) {
  if (!WARDROBE[name]) return bytes
  const { data, info } = await sharp(bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  await dress(name, { data, size: info.width }, mesh)
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).webp({ quality: 88, effort: 6, smartSubsample: true }).toBuffer()
}
