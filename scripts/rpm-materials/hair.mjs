/** Strands and depth for hair. The direction of the locks is read from the relief of the hair itself. */
import { gauss, resize, rng } from './picture.mjs'

/** normal map (RGB 0..1, green up) -> height gradient in image space (x right, y down) */
export function gradientOf(n) {
  const N = n.w * n.h,
    g = new Float32Array(N * 2)
  for (let i = 0; i < N; i++) {
    const x = n.d[3 * i] * 2 - 1,
      y = n.d[3 * i + 1] * 2 - 1,
      z = Math.max(0.25, n.d[3 * i + 2] * 2 - 1)
    g[2 * i] = -x / z
    g[2 * i + 1] = y / z
  }
  return { w: n.w, h: n.h, c: 2, d: g }
}
export function normalOf(g) {
  const N = g.w * g.h,
    o = new Float32Array(N * 3)
  for (let i = 0; i < N; i++) {
    const x = -g.d[2 * i],
      y = g.d[2 * i + 1],
      l = 1 / Math.hypot(x, y, 1)
    o[3 * i] = x * l * 0.5 + 0.5
    o[3 * i + 1] = y * l * 0.5 + 0.5
    o[3 * i + 2] = l * 0.5 + 0.5
  }
  return { w: g.w, h: g.h, c: 3, d: o }
}
/** unit vectors along the locks */
export function flowOf(
  g,
  scales = [
    [4, 1],
    [12, 0.12],
    [40, 0.012],
    [110, 0.0012]
  ]
) {
  const { w, h } = g,
    N = w * h,
    J = new Float32Array(N * 3)
  for (let i = 0; i < N; i++) {
    const x = Math.max(-1.5, Math.min(1.5, g.d[2 * i])),
      y = Math.max(-1.5, Math.min(1.5, g.d[2 * i + 1]))
    J[3 * i] = x * x
    J[3 * i + 1] = y * y
    J[3 * i + 2] = x * y
  }
  const T = new Float32Array(N * 3)
  for (const [s, f] of scales) {
    // large scales on a small copy
    const k = s > 16 ? 8 : s > 6 ? 4 : 1,
      small = k > 1 ? resizeBox({ w, h, c: 3, d: J }, k) : { w, h, c: 3, d: J },
      b = gauss(small, s / k),
      u = k > 1 ? resize(b, w, h) : b
    for (let i = 0; i < T.length; i++) T[i] += u.d[i] * f
  }
  const o = new Float32Array(N * 2),
    coh = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const a = T[3 * i],
      b = T[3 * i + 1],
      c = T[3 * i + 2],
      th = 0.5 * Math.atan2(2 * c, a - b) + Math.PI / 2
    o[2 * i] = Math.cos(th)
    o[2 * i + 1] = Math.sin(th)
    coh[i] = Math.hypot(a - b, 2 * c) / (a + b + 1e-9)
  }
  return { w, h, c: 2, d: o, coh }
}
export function resizeBox(img, k) {
  const { w, h, c, d } = img,
    W = w / k,
    H = h / k,
    o = new Float32Array(W * H * c)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      for (let e = 0; e < c; e++) o[(((y / k) | 0) * W + ((x / k) | 0)) * c + e] += d[(y * w + x) * c + e] / (k * k)
  return { w: W, h: H, c, d: o }
}
/** line integral convolution of noise along the flow; result has mean 0 and deviation 1 */
export function strands(flow, { width = 1, length = 28, seed = 7 } = {}) {
  const { w, h } = flow,
    N = w * h,
    R = rng(seed)
  let n = { w, h, c: 1, d: Float32Array.from({ length: N }, R) }
  if (width > 0) n = gauss(n, width, true)
  const o = new Float32Array(N),
    D = flow.d,
    S = n.d,
    W = Array.from({ length: length + 1 }, (_, i) => 0.5 + 0.5 * Math.cos((Math.PI * i) / (length + 1)))
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let sum = S[y * w + x],
        ws = 1
      for (const dir of [1, -1]) {
        let px = x + 0.5,
          py = y + 0.5,
          i = y * w + x,
          vx = D[2 * i] * dir,
          vy = D[2 * i + 1] * dir
        for (let k = 1; k <= length; k++) {
          px += vx
          py += vy
          const X = px | 0,
            Y = py | 0
          if (px < 0 || py < 0 || X >= w || Y >= h) break
          i = Y * w + X
          sum += S[i] * W[k]
          ws += W[k]
          let nx = D[2 * i],
            ny = D[2 * i + 1]
          if (nx * vx + ny * vy < 0) {
            nx = -nx
            ny = -ny
          }
          vx = nx
          vy = ny
        }
      }
      o[y * w + x] = sum / ws
    }
  let m = 0
  for (const v of o) m += v
  m /= N
  let s = 0
  for (const v of o) s += (v - m) ** 2
  s = Math.sqrt(s / N) || 1
  for (let i = 0; i < N; i++) o[i] = Math.max(-2.5, Math.min(2.5, (o[i] - m) / s))
  return { w, h, c: 1, d: o }
}
/** how deep a spot lies between the locks: > 0 in a groove, < 0 on a ridge */
export function cavity(
  g,
  scales = [
    [2.5, 1],
    [7, 1.6],
    [18, 2.4]
  ]
) {
  const { w, h, d } = g,
    N = w * h,
    div = new Float32Array(N)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const l = y * w + Math.max(0, x - 1),
        r = y * w + Math.min(w - 1, x + 1),
        u = Math.max(0, y - 1) * w + x,
        b = Math.min(h - 1, y + 1) * w + x
      const c = (d[2 * r] - d[2 * l]) / 2 + (d[2 * b + 1] - d[2 * u + 1]) / 2
      div[y * w + x] = Math.max(-1.2, Math.min(1.2, c))
    }
  const o = new Float32Array(N)
  for (const [s, f] of scales) {
    const b = gauss({ w, h, c: 1, d: div }, s)
    for (let i = 0; i < N; i++) o[i] += b.d[i] * s * f
  }
  return { w, h, c: 1, d: o }
}
