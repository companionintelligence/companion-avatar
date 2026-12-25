/** Teeth, gums and tongue, painted again: the picture they came with is 128 px and nearly white. All thirteen heads share its
 * layout, so one picture serves them all. */
import { clamp, gauss, make, mix, rng, ss, toLinear, toSrgb } from './picture.mjs'

const lin = (c) => c.map((v) => toLinear(v / 255)),
  times = (c, k) => c.map((v, i) => v * (Array.isArray(k) ? k[i] : k)),
  blend = (a, b, t) => a.map((v, i) => mix(v, b[i], t))
// corner points of each row: UV of the biting edge, UV of the gum edge, millimetres along the arch, strip height in mm
const ROW = {
  upper: {
    edge: [
      [0.053, 0.773],
      [0.11, 0.764],
      [0.16, 0.746],
      [0.274, 0.686],
      [0.374, 0.56],
      [0.419, 0.45]
    ],
    gum: [
      [0.058, 0.979],
      [0.175, 0.966],
      [0.253, 0.939],
      [0.391, 0.858],
      [0.494, 0.716],
      [0.567, 0.578]
    ],
    mm: [0, 7.8, 16.3, 25.1, 34.4, 45.1],
    high: 15.5,
    w: [8.6, 6.7, 7.8, 7, 6.9, 10, 9.6],
    h: [10.4, 9, 10.2, 8.4, 7.8, 7.2, 6.8]
  },
  lower: {
    edge: [
      [0.051, 0.352],
      [0.106, 0.338],
      [0.143, 0.323],
      [0.18, 0.297],
      [0.265, 0.22],
      [0.329, 0.122]
    ],
    gum: [
      [0.054, 0.574],
      [0.152, 0.56],
      [0.25, 0.53],
      [0.356, 0.454],
      [0.458, 0.353],
      [0.551, 0.191]
    ],
    mm: [0, 8.8, 19.2, 29.2, 40.1, 51.2],
    high: 17,
    w: [5.4, 6, 7, 7.1, 7.2, 11, 10.5],
    h: [8.4, 8.6, 9.6, 8.2, 7.8, 7, 6.6]
  }
}
const cross = (a, b) => a[0] * b[1] - a[1] * b[0]
function locate(row, u, v) {
  // inverse bilinear in each quad; slightly outside counts too, so that the borders are painted
  let best = null
  for (let i = 0; i < 5; i++) {
    const a = row.edge[i],
      b = row.edge[i + 1],
      c = row.gum[i + 1],
      d = row.gum[i],
      e = [b[0] - a[0], b[1] - a[1]],
      f = [d[0] - a[0], d[1] - a[1]],
      g = [a[0] - b[0] + c[0] - d[0], a[1] - b[1] + c[1] - d[1]],
      h = [u - a[0], v - a[1]],
      k2 = cross(g, f),
      k1 = cross(e, f) + cross(h, g),
      k0 = cross(h, e)
    let q
    for (const r of Math.abs(k2) < 1e-9
      ? [-k0 / k1]
      : [
          (-k1 - Math.sqrt(Math.max(0, k1 * k1 - 4 * k0 * k2))) / (2 * k2),
          (-k1 + Math.sqrt(Math.max(0, k1 * k1 - 4 * k0 * k2))) / (2 * k2)
        ]) {
      const dx = e[0] + g[0] * r,
        dy = e[1] + g[1] * r,
        p = Math.abs(dx) > Math.abs(dy) ? (h[0] - f[0] * r) / dx : (h[1] - f[1] * r) / dy,
        over = Math.max(0, -p, p - 1) + Math.max(0, -r, r - 1)
      if (!q || over < q.over) q = { p, r, over }
    }
    if (!best || q.over < best.over) best = { i, ...q }
  }
  const p = clamp(best.p, -0.2, 1.2)
  return { s: mix(row.mm[best.i], row.mm[best.i + 1], p), t: best.r * row.high, over: best.over }
}
/** colour, roughness, and which part each pixel belongs to */
export function mouthPicture(
  n = 256,
  { tooth = [204, 189, 170], gum = [118, 52, 52], tongue = [158, 74, 72], back = 0.3, seed = 3 } = {}
) {
  const R = rng(seed),
    N = n * n,
    noise = (s) => {
      const g = gauss({ w: n, h: n, c: 1, d: Float32Array.from({ length: N }, R) }, s, true).d
      let m = 0,
        q = 0
      for (const v of g) m += v / N
      for (const v of g) q += (v - m) ** 2 / N
      return g.map((v) => (v - m) / Math.sqrt(q))
    },
    fine = noise(n / 340),
    wide = noise(n / 70)
  const T = lin(tooth),
    G = lin(gum),
    M = lin(tongue),
    dark = lin([26, 9, 9]),
    rough = new Float32Array(N),
    shine = new Float32Array(N).fill(0.1)
  for (const r of Object.values(ROW)) {
    const f = r.mm[5] / r.w.reduce((a, b) => a + b, 0)
    r.cut = [0]
    for (const w of r.w) r.cut.push(r.cut[r.cut.length - 1] + w * f)
    r.shade = r.w.map(() => 1 + (R() - 0.5) * 0.09)
  }
  const px = 46 / (0.5 * n)
  const colour = make(n, n, 3, (u, v, x, y) => {
    const i = y * n + x
    let o
    if (u > 0.69 && v < 0.77) {
      const d = clamp((0.746 - v) / 0.718),
        side = clamp((0.978 - u) / 0.258),
        mm = side * 19.8
      rough[i] = 0.7
      o = times(
        M,
        (1 + 0.07 * fine[i] + 0.06 * wide[i]) *
          (1 - 0.22 * Math.exp(-((mm / 1.6) ** 2)) * ss(0.02, 0.2, d)) *
          (1 - 0.25 * side ** 3) *
          mix(1, back, ss(0.12, 0.8, d))
      )
    } // tongue: tip bright, back dark, a soft middle line
    else if (u + v > 1.44 && v > 0.775) {
      rough[i] = 0.7
      o = times(M, times([0.62, 0.5, 0.5], mix(1, back, ss(0.6, 0.95, u))))
    } // underside of the tongue
    else {
      const a = locate(ROW.upper, u, v),
        b = locate(ROW.lower, u, v),
        up = a.over < b.over,
        r = up ? ROW.upper : ROW.lower,
        { s, t } = up ? a : b,
        S = clamp(s, 0, r.mm[5] - 0.01),
        q = Math.max(0, r.cut.findIndex((c) => c > S) - 1),
        wd = r.cut[q + 1] - r.cut[q],
        X = clamp(((S - r.cut[q]) / wd) * 2 - 1, -1, 1),
        aX = Math.abs(X)
      const low = q < 2 ? 0.25 + 0.9 * aX ** 5 : q === 2 ? 0.2 + 1.7 * aX ** 1.7 : 0.3 + 1.1 * aX ** 2.2,
        H = r.h[q] * 0.93,
        top = H * (1 - 0.17 * aX ** 2.4),
        inside = ss(low - px * 0.7, low + px * 0.7, t) * ss(top + px * 0.8, top - px * 0.6, t),
        gap = Math.exp(-(((1 - aX) * wd * 0.5) ** 2) / (2 * (0.24 + px * 0.25) ** 2))
      let c = times(T, r.shade[q] * (1 - 0.2 * aX ** 4))
      c = blend(c, times(c, [0.88, 0.8, 0.68]), ss(H * 0.45, H * 0.95, t))
      c = blend(c, times(c, [0.88, 0.93, 0.99]), ss(2.2, 0.4, t) * (q < 3 ? 1 : 0.3))
      c = blend(c, times(T, [0.3, 0.17, 0.13]), 0.78 * gap)
      const g = times(G, (1 + 0.05 * wide[i]) * (1 - 0.3 * Math.exp(-(((t - top) / 0.7) ** 2))))
      o = blend(t < low ? dark : g, c, inside)
      rough[i] = mix(0.6, 0.35, inside)
      shine[i] = mix(0.2, 0.7, inside)
      o = times(o, mix(1, back, ss(9, r.mm[5] * 0.85, S)))
    }
    return o.map((q) => toSrgb(clamp(q)))
  })
  return { colour, rough: { w: n, h: n, c: 1, d: rough }, shine: { w: n, h: n, c: 1, d: shine } }
}
