/** Pictures drawn from nothing: pores, knit and twill, and the iris of an eye. */
import { normalOf } from './hair.mjs'
import { clamp, gauss, make, mix, rng, ss, toLinear, toSrgb } from './picture.mjs'

const wrapGrad = (h, n, k) => {
  const g = new Float32Array(n * n * 2)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      g[2 * (y * n + x)] = (k * (h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)])) / 2
      g[2 * (y * n + x) + 1] = (k * (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x])) / 2
    }
  return { w: n, h: n, c: 2, d: g }
}
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length)
/** Seamless skin relief: small bulging cells with grooves between them, plus soft bumps. One tile is 32 mm of skin. */
export function poreTile(n = 256, cells = 38, seed = 11) {
  const R = rng(seed),
    P = Array.from({ length: cells * cells }, () => [R(), R(), R()]),
    h = new Float32Array(n * n)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * cells,
        fy = (y / n) * cells,
        cx = Math.floor(fx),
        cy = Math.floor(fy)
      let a = 9,
        b = 9,
        k = 0
      for (let j = -2; j <= 2; j++)
        for (let i = -2; i <= 2; i++) {
          const p = P[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)],
            d = Math.hypot(cx + i + p[0] - fx, cy + j + p[1] - fy)
          if (d < a) {
            b = a
            a = d
            k = p[2]
          } else if (d < b) b = d
        }
      h[y * n + x] = 0.55 * Math.min(0.5, b - a) - (k > 0.72 ? 0.5 * Math.exp(-(a * a) / 0.05) : 0)
    }
  const soft = gauss({ w: n, h: n, c: 1, d: Float32Array.from({ length: n * n }, R) }, n / 60, true).d,
    m = soft.reduce((s, v) => s + v, 0) / soft.length,
    q = rms(soft.map((v) => v - m)),
    f = gauss({ w: n, h: n, c: 1, d: h }, 0.8, true).d
  for (let i = 0; i < h.length; i++) h[i] = f[i] + (0.16 * (soft[i] - m)) / q
  const g = wrapGrad(h, n, 1),
    s = rms(g.d)
  return normalOf({ ...g, d: g.d.map((v) => (v * 0.3) / s) })
}
/** Seamless cloth: how much light reaches each spot of a knit or a twill. One tile is 24 mm of cloth. */
export function clothTile(kind, n = 256, count = 16) {
  return make(n, n, 1, (u, v) => {
    if (kind === 'knit') {
      const x = u * count,
        y = v * count * 1.25,
        col = x - Math.floor(x),
        leg = Math.abs(col - 0.5) * 2,
        w = (y + 0.55 * (1 - leg)) % 1,
        along = 0.5 + 0.5 * Math.cos(2 * Math.PI * (w - 0.5)),
        across = Math.sin(Math.PI * clamp((leg - 0.02) / 0.9))
      return clamp(0.32 + 0.68 * Math.pow(clamp(across), 0.55) * (0.62 + 0.38 * along))
    }
    const x = u * count * 1.5,
      y = v * count * 1.5,
      d = (x + y * 0.5) % 1,
      r = Math.pow(Math.sin(Math.PI * d), 0.6),
      s = 0.5 + 0.5 * Math.cos(2 * Math.PI * (x - y * 1))
    return clamp(0.35 + 0.65 * r * (0.78 + 0.22 * s))
  })
}
export const level = (img, mean) => {
  const m = img.d.reduce((s, v) => s + v, 0) / img.d.length
  return { ...img, d: img.d.map((v) => clamp(1 - ((1 - v) * (1 - mean)) / (1 - m))) }
}
const sample = (img, u, v) => {
  const { w, h, c, d } = img,
    x = clamp(u * w - 0.5, 0, w - 1.001),
    y = clamp(v * h - 0.5, 0, h - 1.001),
    X = Math.floor(x),
    Y = Math.floor(y),
    a = x - X,
    b = y - Y
  return Array.from({ length: c }, (_, e) =>
    mix(
      mix(d[(Y * w + X) * c + e], d[(Y * w + X + 1) * c + e], a),
      mix(d[((Y + 1) * w + X) * c + e], d[((Y + 1) * w + X + 1) * c + e], a),
      b
    )
  )
}
/** The 64 px eye picture drawn again at `n` px: same colours, round edges, fibres, softer painted lights. */
export function iris(
  src,
  n = 256,
  { cx = 0.503, cy = 0.494, R = 0.203, pupil = 0.083, glint = 0.6, white = 0.64, seed = 5 } = {}
) {
  const lin = { ...src, d: src.d.map(toLinear) },
    soft = gauss(lin, 0.9),
    rand = rng(seed),
    A = 96,
    B = 14
  // the painted window sits in the upper left quarter and a dot at the lower right: read those from the mirrored side
  const clean = (r, a) => {
    let x = Math.cos(a) * r
    const y = Math.sin(a) * r
    if ((x < 0.012 && y < 0.02) || Math.hypot(x - 0.067, y - 0.066) < 0.045) x = -x
    return sample(soft, cx + x, cy + y)
  }
  const tab = Array.from({ length: A }, (_, i) =>
      Array.from({ length: B }, (_, j) => clean(mix(pupil + 0.022, R - 0.026, j / (B - 1)), (i / A) * 2 * Math.PI))
    ),
    blur = tab.map((_, i) =>
      tab[0].map((_, j) => {
        const o = [0, 0, 0]
        let s = 0
        for (let k = -9; k <= 9; k++) {
          const f = Math.exp(-(k * k) / 32)
          s += f
          for (let e = 0; e < 3; e++) o[e] += f * tab[(i + k + A) % A][j][e]
        }
        return o.map((v) => v / s)
      })
    )
  const at = (r, a) => {
    const i = ((((a / (2 * Math.PI)) * A) % A) + A) % A,
      j = clamp((r - pupil - 0.022) / (R - 0.048 - pupil)) * (B - 1),
      i0 = Math.floor(i),
      j0 = Math.min(B - 2, Math.floor(j)),
      p = i - i0,
      q = j - j0
    return [0, 1, 2].map((e) =>
      mix(mix(blur[i0][j0][e], blur[(i0 + 1) % A][j0][e], p), mix(blur[i0][j0 + 1][e], blur[(i0 + 1) % A][j0 + 1][e], p), q)
    )
  }
  const wave = Array.from({ length: 46 }, () => [
      Math.round(14 + rand() * 86),
      rand() * 6.283,
      0.5 + rand(),
      (rand() - 0.5) * 26
    ]),
    ws = Math.sqrt(wave.reduce((s, w) => s + w[2] * w[2], 0) / 2),
    fibre = (r, a) => wave.reduce((s, [f, p, k, t]) => s + k * Math.sin(f * a + p + t * r * 3), 0) / ws
  const mean = [0, 0, 0]
  for (const row of blur) for (const q of row) for (let e = 0; e < 3; e++) mean[e] += q[e] / (A * B)
  const lum = 0.2126 * mean[0] + 0.7152 * mean[1] + 0.0722 * mean[2],
    lift = Math.max(1, Math.min(3.2, 0.035 / Math.max(lum, 0.004))) // very dark irises keep their hue but can be told from the pupil
  const px = 1 / n
  return make(n, n, 3, (u, v) => {
    const x = u - cx,
      y = v - cy,
      r = Math.hypot(x, y),
      a = Math.atan2(y, x),
      rs = Math.max(r, R + 0.03),
      w = sample(soft, cx + (x / (r || 1)) * rs, cy + (y / (r || 1)) * rs).map((q) => q * white * (1 - 0.18 * ss(0.05, -0.32, y)))
    let c = at(clamp(r, pupil, R), a).map((q) => q * lift)
    const f = fibre(r, a),
      t = clamp((r - pupil) / (R - pupil))
    const k =
      (1 + 0.2 * f * ss(0, 0.2, t) * ss(1, 0.7, t)) *
      (1 + 0.45 * Math.exp(-(((t - 0.2) / 0.13) ** 2))) *
      (1 - 0.62 * ss(0.72, 1, t))
    c = c.map((q) => clamp(q * k))
    const hole = ss(pupil - 1.2 * px, pupil + 2.2 * px, r)
    c = c.map((q) => mix(0.0025, q, hole))
    const edge = ss(R - 2.2 * px, R + 2.6 * px, r)
    let o = c.map((q, e) => mix(q, w[e], edge))
    const g = glint * ss(0.048, 0.03, Math.hypot((x - 0.064) * 0.92, y + 0.062)) // the catch light: a soft disc of 1.3 mm at the upper right edge of the pupil, the side of the app's main light
    o = o.map((q) => toSrgb(clamp(q + g * 0.75 * (1 - q))))
    return o
  })
}
