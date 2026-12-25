/**
 * Pictures as numbers: { w, h, c, d }, where d holds c values from 0 to 1 for each pixel, row by row. Reading, writing, blur,
 * scaling, and the small sums that every step uses.
 */
import { sharp } from '../sharp.mjs'

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v),
  mix = (a, b, t) => a + (b - a) * t,
  ss = (a, b, v) => {
    const t = clamp((v - a) / (b - a))
    return t * t * (3 - 2 * t)
  }
export const rng = (seed) => () => {
  seed |= 0
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
/** Decodes to floats 0..1, `channels` wide. */
export async function decode(bytes, channels = 3) {
  let s = sharp(bytes)
  s = channels === 4 ? s.ensureAlpha() : s.removeAlpha()
  const { data, info } = await s.toColourspace('srgb').raw().toBuffer({ resolveWithObject: true })
  const c = info.channels,
    out = new Float32Array(info.width * info.height * channels)
  for (let i = 0, n = info.width * info.height; i < n; i++)
    for (let k = 0; k < channels; k++) out[i * channels + k] = data[i * c + Math.min(k, c - 1)] / 255
  return { w: info.width, h: info.height, c: channels, d: out }
}
export const to8 = (img) => {
  const b = Buffer.alloc(img.d.length)
  for (let i = 0; i < b.length; i++) b[i] = Math.max(0, Math.min(255, Math.round(img.d[i] * 255)))
  return b
}
export const encode = (img, kind = 'png', o = {}) => {
  const s = sharp(to8(img), { raw: { width: img.w, height: img.h, channels: img.c } })
  return kind === 'png'
    ? s.png({ compressionLevel: 9, palette: false, ...o }).toBuffer()
    : kind === 'webp'
      ? s.webp({ quality: 90, smartSubsample: true, effort: 6, ...o }).toBuffer()
      : s.jpeg({ quality: 88, chromaSubsampling: '4:4:4', mozjpeg: true, ...o }).toBuffer()
}
export const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
export const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)
export const make = (w, h, c, f) => {
  const d = new Float32Array(w * h * c)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = f((x + 0.5) / w, (y + 0.5) / h, x, y)
      for (let k = 0; k < c; k++) d[(y * w + x) * c + k] = Array.isArray(v) ? v[k] : v
    }
  return { w, h, c, d }
}
export function gauss(img, sigma, wrap = false) {
  const { w, h, c, d } = img,
    r = Math.ceil(sigma * 3),
    k = new Float32Array(2 * r + 1)
  let s = 0
  for (let i = -r; i <= r; i++) s += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma))
  for (let i = 0; i < k.length; i++) k[i] /= s
  const at = wrap ? (i, n) => ((i % n) + n) % n : (i, n) => (i < 0 ? 0 : i >= n ? n - 1 : i)
  const t = new Float32Array(d.length),
    o = new Float32Array(d.length)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let i = -r; i <= r; i++) {
        const q = (y * w + at(x + i, w)) * c,
          p = (y * w + x) * c,
          f = k[i + r]
        for (let e = 0; e < c; e++) t[p + e] += d[q + e] * f
      }
  for (let y = 0; y < h; y++)
    for (let i = -r; i <= r; i++) {
      const yy = at(y + i, h),
        f = k[i + r]
      for (let x = 0; x < w; x++) {
        const q = (yy * w + x) * c,
          p = (y * w + x) * c
        for (let e = 0; e < c; e++) o[p + e] += t[q + e] * f
      }
    }
  return { w, h, c, d: o }
}
/** Takes the dither pattern out of a picture that was cut down to a handful of colours, and keeps its edges. */
export function undither(img, { radius = 6, space = 3, range = 0.035, guide = 1.5, passes = 2 } = {}) {
  const { w, h, c, d } = img
  let g = gauss(img, guide),
    out
  const offs = []
  for (let j = -radius; j <= radius; j++)
    for (let i = -radius; i <= radius; i++)
      if (i * i + j * j <= radius * radius + 1) offs.push([i, j, Math.exp(-(i * i + j * j) / (2 * space * space))])
  const f = -1 / (2 * range * range)
  for (let p = 0; p < passes; p++) {
    const o = new Float32Array(d.length),
      G = g.d
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const a = (y * w + x) * c
        let sum = 0,
          r0 = 0,
          r1 = 0,
          r2 = 0
        for (let n = 0; n < offs.length; n++) {
          const xx = x + offs[n][0],
            yy = y + offs[n][1]
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
          const b = (yy * w + xx) * c,
            e0 = G[a] - G[b],
            e1 = G[a + 1] - G[b + 1],
            e2 = G[a + 2] - G[b + 2],
            q = (e0 * e0 + e1 * e1 + e2 * e2) * f
          if (q < -9) continue
          const wt = offs[n][2] * Math.exp(q)
          sum += wt
          r0 += d[b] * wt
          r1 += d[b + 1] * wt
          r2 += d[b + 2] * wt
        }
        o[a] = r0 / sum
        o[a + 1] = r1 / sum
        o[a + 2] = r2 / sum
      }
    out = { w, h, c, d: o }
    g = out
  }
  return out
}
/** Bicubic (Catmull-Rom) resampling to a new size. */
export function resize(img, W, H) {
  const { w, h, c, d } = img,
    o = new Float32Array(W * H * c),
    cub = (t) => [
      -0.5 * t + t * t - 0.5 * t ** 3,
      1 - 2.5 * t * t + 1.5 * t ** 3,
      0.5 * t + 2 * t * t - 1.5 * t ** 3,
      -0.5 * t * t + 0.5 * t ** 3
    ],
    cl = (i, n) => (i < 0 ? 0 : i >= n ? n - 1 : i)
  for (let y = 0; y < H; y++) {
    const fy = ((y + 0.5) * h) / H - 0.5,
      y0 = Math.floor(fy),
      ky = cub(fy - y0)
    for (let x = 0; x < W; x++) {
      const fx = ((x + 0.5) * w) / W - 0.5,
        x0 = Math.floor(fx),
        kx = cub(fx - x0)
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < 4; i++) {
          const q = (cl(y0 + j - 1, h) * w + cl(x0 + i - 1, w)) * c,
            f = ky[j] * kx[i]
          for (let e = 0; e < c; e++) o[(y * W + x) * c + e] += d[q + e] * f
        }
    }
  }
  return { w: W, h: H, c, d: o }
}
