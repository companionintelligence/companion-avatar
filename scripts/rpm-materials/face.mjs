/** The painted head: where brows, eyes, lips and hair are on the layout that all thirteen heads share. */
import { clamp, mix, ss, toLinear } from './picture.mjs'

export const colours = (img) => {
  const s = new Set()
  for (let i = 0; i < img.d.length; i += img.c) {
    s.add(Math.round(img.d[i] * 255) * 65536 + Math.round(img.d[i + 1] * 255) * 256 + Math.round(img.d[i + 2] * 255))
    if (s.size > 4096) break
  }
  return s.size
}
const lum = (d, i) => 0.2126 * toLinear(d[i]) + 0.7152 * toLinear(d[i + 1]) + 0.0722 * toLinear(d[i + 2])
// places on the shared head layout, in UV
const G = (u, v, cu, cv, su, sv) => Math.exp(-(((u - cu) / su) ** 2) / 2 - ((v - cv) / sv) ** 2 / 2),
  both = (u, v, du, cv, su, sv) => G(u, v, 0.5 - du, cv, su, sv) + G(u, v, 0.5 + du, cv, su, sv)
// lips outline, right half, from the corner to the middle: distance from the centre line -> top and bottom v
const LIP = [
  [0, 0.4605, 0.5215],
  [0.012, 0.459, 0.5215],
  [0.03, 0.4615, 0.52],
  [0.05, 0.4675, 0.514],
  [0.066, 0.4755, 0.5055],
  [0.077, 0.483, 0.497],
  [0.0825, 0.4895, 0.4905]
]
export const lips = (u, v, soft = 0.004) => {
  const x = Math.abs(u - 0.498)
  if (x > 0.0825 + soft) return 0
  let i = 1
  while (i < LIP.length - 1 && x > LIP[i][0]) i++
  const [a, b] = [LIP[i - 1], LIP[i]],
    t = clamp((x - a[0]) / (b[0] - a[0])),
    lo = mix(a[1], b[1], t),
    hi = mix(a[2], b[2], t)
  return ss(lo - soft, lo + soft, v) * ss(hi + soft, hi - soft, v) * ss(0.0825 + soft, 0.0825 - soft, x)
}
export const inMouth = (u, v) => (v > 0.7 && u < 0.43 && ((u < 0.2 && v > 0.715) || (u > 0.21 && v > 0.775)) ? 1 : 0) // the two islands of the mouth lining
const lash = (u) => mix(0.301, 0.286, ss(0.056, 0.078, Math.abs(u - 0.5))) // brows end above this line, the painted lashes start below it
export const brow = (u, v) => clamp(1.7 * both(u, v, 0.087, 0.268, 0.04, 0.017)) * ss(lash(u) + 0.007, lash(u), v),
  eyes = (u, v) => clamp(1.8 * both(u, v, 0.106, 0.315, 0.045, 0.028))
/** the strip above the eyes that holds the brows, with a flat top (1 inside) */
export const browBox = (u, v) => {
  const x = Math.abs(u - 0.5)
  return ss(0.02, 0.028, x) * ss(0.178, 0.165, x) * ss(0.238, 0.244, v) * ss(lash(u) + 0.006, lash(u), v)
}
/** how much of each pixel is brow: it differs from the forehead right above it. The painted strokes there are kept as they are */
export function browMask(img) {
  const { w, h, d } = img,
    o = new Float32Array(w * h),
    Y = Math.round(0.24 * h)
  for (let y = Y; y < 0.305 * h; y++)
    for (let x = Math.floor(0.31 * w); x < 0.69 * w; x++) {
      const b = browBox((x + 0.5) / w, (y + 0.5) / h)
      if (!b) continue
      let far = 0
      for (let e = 0; e < 3; e++) {
        const p = toLinear(d[(y * w + x) * 3 + e]),
          q = toLinear(d[(Y * w + x) * 3 + e])
        far = Math.max(far, Math.abs(p - q) / Math.max(q, 0.02))
      }
      o[y * w + x] = b * ss(0.1, 0.3, far)
    }
  return { w, h, c: 1, d: o }
}
/** where skin is a little oilier: middle of the forehead, bridge and tip of the nose, tops of the cheeks, chin */
export const tzone = (u, v) =>
  clamp(
    0.8 * G(u, v, 0.5, 0.22, 0.09, 0.045) +
      0.9 * G(u, v, 0.5, 0.34, 0.02, 0.05) +
      1.1 * G(u, v, 0.5, 0.4, 0.03, 0.022) +
      0.55 * both(u, v, 0.15, 0.37, 0.045, 0.025) +
      0.45 * G(u, v, 0.5, 0.56, 0.045, 0.025)
  )
/** painted hair, 0..1: far darker than the cheeks. Inside the face only a beard counts, and only if the chin is that dark */
export function hairMask(img) {
  const { w, h, d } = img,
    at = (u, v) => lum(d, (Math.floor(v * h) * w + Math.floor(u * w)) * 3),
    mid = (us, v0, v1) => {
      const l = []
      for (let v = v0; v < v1; v += 2 / h) for (const u of us) l.push(at(u, v))
      return l.sort((a, b) => a - b)[l.length >> 1]
    }
  const ref = mid([0.26, 0.3, 0.34, 0.66, 0.7, 0.74], 0.36, 0.42),
    beard = mid([0.47, 0.485, 0.5, 0.515, 0.53], 0.55, 0.585) < 0.3 * ref,
    o = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w,
        v = (y + 0.5) / h,
        i = y * w + x,
        X = Math.abs(u - 0.5)
      if (v > 0.7 && u < 0.45) continue
      const face = v > 0.232 && (X / 0.2) ** 2 + ((v - 0.4) / 0.2) ** 2 < 1,
        lipLine = X < 0.079 && v > 0.466 && v < 0.503,
        dark = lum(d, i * 3) / ref
      if (!face && !(beard && v > 0.4)) {
        o[i] = ss(0.36, 0.2, dark)
        continue
      }
      if (beard && !lipLine && v > 0.36 && ((X - 0.029) / 0.021) ** 2 + ((v - 0.4215) / 0.0125) ** 2 > 1)
        o[i] = ss(0.28, 0.17, dark)
    }
  return { w, h, c: 1, d: o, ref, beard }
}
/** the strip of the lips that touches the other lip: it turns inwards when the mouth opens */
export const innerRim = (u, v) => ss(0.0175, 0.0075, Math.abs(v - 0.4912)) * ss(0.095, 0.088, Math.abs(u - 0.498))
