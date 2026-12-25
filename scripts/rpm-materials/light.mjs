/** The geometry behind the pictures: reads meshes, follows rays to see how much light reaches a point, and paints values of the
 * vertices into a picture. */
const COMP = {
    5120: [Int8Array, 127],
    5121: [Uint8Array, 255],
    5122: [Int16Array, 32767],
    5123: [Uint16Array, 65535],
    5125: [Uint32Array, 1],
    5126: [Float32Array, 1]
  },
  NUM = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
export function accessor({ json, views }, i) {
  const a = json.accessors[i],
    [T, unit] = COMP[a.componentType],
    c = NUM[a.type],
    out = new Float64Array(a.count * c),
    s = T.BYTES_PER_ELEMENT,
    get = { 5120: 'getInt8', 5121: 'getUint8', 5122: 'getInt16', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[
      a.componentType
    ]
  if (a.bufferView !== undefined) {
    const b = views[a.bufferView],
      dv = new DataView(b.buffer, b.byteOffset, b.byteLength),
      st = json.bufferViews[a.bufferView].byteStride || c * s,
      o = a.byteOffset ?? 0
    for (let k = 0; k < a.count; k++) for (let e = 0; e < c; e++) out[k * c + e] = dv[get](o + k * st + e * s, true)
  }
  if (a.sparse) {
    const q = a.sparse,
      ib = views[q.indices.bufferView],
      vb = views[q.values.bufferView],
      di = new DataView(ib.buffer, ib.byteOffset + (q.indices.byteOffset ?? 0)),
      dv = new DataView(vb.buffer, vb.byteOffset + (q.values.byteOffset ?? 0)),
      [IT] = COMP[q.indices.componentType],
      ig = { 5121: 'getUint8', 5123: 'getUint16', 5125: 'getUint32' }[q.indices.componentType]
    for (let k = 0; k < q.count; k++) {
      const at = di[ig](k * IT.BYTES_PER_ELEMENT, true)
      for (let e = 0; e < c; e++) out[at * c + e] = dv[get]((k * c + e) * s, true)
    }
  }
  if (a.normalized && unit > 1) for (let k = 0; k < out.length; k++) out[k] = Math.max(-1, out[k] / unit)
  return out
}
export const meshes = (glb) =>
  glb.json.meshes.flatMap((m) =>
    m.primitives.map((p) => {
      const names = p.extras?.targetNames ?? m.extras?.targetNames ?? [],
        A = (k) => (p.attributes[k] === undefined ? null : accessor(glb, p.attributes[k]))
      return {
        name: m.name,
        material: glb.json.materials[p.material].name,
        prim: p,
        pos: A('POSITION'),
        nor: A('NORMAL'),
        uv: A('TEXCOORD_0'),
        idx: Uint32Array.from(accessor(glb, p.indices)),
        names,
        delta: (n) => {
          const i = names.indexOf(n)
          return i < 0 ? null : accessor(glb, p.targets[i].POSITION)
        }
      }
    })
  )
/** positions with some face shapes switched on */
export function pose(mesh, weights = {}) {
  const o = Float64Array.from(mesh.pos)
  for (const [n, w] of Object.entries(weights)) {
    const d = mesh.delta(n)
    if (d) for (let i = 0; i < o.length; i++) o[i] += d[i] * w
  }
  return o
}
export function normals(pos, idx, nor0) {
  // smooth normals of a pose; vertices that share a place share a normal unless their stored normals differ a lot
  const n = new Float64Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3],
      ux = pos[b] - pos[a],
      uy = pos[b + 1] - pos[a + 1],
      uz = pos[b + 2] - pos[a + 2],
      vx = pos[c] - pos[a],
      vy = pos[c + 1] - pos[a + 1],
      vz = pos[c + 2] - pos[a + 2],
      x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx
    for (const i of [a, b, c]) {
      n[i] += x
      n[i + 1] += y
      n[i + 2] += z
    }
  }
  const by = new Map()
  for (let i = 0; i < pos.length; i += 3) {
    const k = `${Math.round(pos[i] * 2e4)},${Math.round(pos[i + 1] * 2e4)},${Math.round(pos[i + 2] * 2e4)}`,
      l = by.get(k)
    if (l) l.push(i)
    else by.set(k, [i])
  }
  const o = new Float64Array(n.length)
  for (const l of by.values())
    for (const i of l) {
      let x = 0,
        y = 0,
        z = 0
      for (const j of l)
        if (!nor0 || nor0[i] * nor0[j] + nor0[i + 1] * nor0[j + 1] + nor0[i + 2] * nor0[j + 2] > 0.3) {
          x += n[j]
          y += n[j + 1]
          z += n[j + 2]
        }
      const q = Math.hypot(x, y, z) || 1
      o[i] = x / q
      o[i + 1] = y / q
      o[i + 2] = z / q
    }
  return o
}
/** A small bounding-box tree over triangles; `dist` gives the distance to the nearest hit, or `max`. */
export class Tree {
  constructor(parts) {
    let n = 0
    for (const p of parts) n += p.idx.length / 3
    const T = (this.T = new Float64Array(n * 9))
    let k = 0
    for (const { pos, idx } of parts)
      for (let t = 0; t < idx.length; t++) {
        const i = idx[t] * 3
        T[k++] = pos[i]
        T[k++] = pos[i + 1]
        T[k++] = pos[i + 2]
      }
    const C = new Float64Array(n * 3)
    for (let i = 0; i < n; i++)
      for (let e = 0; e < 3; e++) C[i * 3 + e] = (T[i * 9 + e] + T[i * 9 + 3 + e] + T[i * 9 + 6 + e]) / 3
    const order = Array.from({ length: n }, (_, i) => i),
      box = [],
      link = []
    this.O = null
    const build = (lo, hi) => {
      const id = link.length / 3,
        b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]
      link.push(0, 0, 0)
      for (let q = lo; q < hi; q++) {
        const i = order[q] * 9
        for (let e = 0; e < 9; e++) {
          const v = T[i + e],
            a = e % 3
          if (v < b[a]) b[a] = v
          if (v > b[a + 3]) b[a + 3] = v
        }
      }
      box.push(...b)
      if (hi - lo <= 4) {
        link[id * 3] = -1
        link[id * 3 + 1] = lo
        link[id * 3 + 2] = hi
        return id
      }
      const ax = [0, 1, 2].sort((p, q) => b[q + 3] - b[q] - (b[p + 3] - b[p]))[0],
        s = order.slice(lo, hi).sort((p, q) => C[p * 3 + ax] - C[q * 3 + ax])
      for (let q = lo; q < hi; q++) order[q] = s[q - lo]
      const m = (lo + hi) >> 1
      const l = build(lo, m),
        r = build(m, hi)
      link[id * 3] = 1
      link[id * 3 + 1] = l
      link[id * 3 + 2] = r
      return id
    }
    if (n) build(0, n)
    this.O = Uint32Array.from(order)
    this.B = Float64Array.from(box)
    this.L = Int32Array.from(link)
    this.st = new Int32Array(128)
    this.n = n
  }
  dist(ox, oy, oz, dx, dy, dz, max) {
    if (!this.n) return max
    const { T, O, B, L, st } = this,
      ix = 1 / dx,
      iy = 1 / dy,
      iz = 1 / dz
    let sp = 1,
      best = max
    st[0] = 0
    while (sp) {
      const id = st[--sp],
        b = id * 6,
        x0 = (B[b] - ox) * ix,
        x1 = (B[b + 3] - ox) * ix,
        y0 = (B[b + 1] - oy) * iy,
        y1 = (B[b + 4] - oy) * iy,
        z0 = (B[b + 2] - oz) * iz,
        z1 = (B[b + 5] - oz) * iz
      const near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)),
        far = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1))
      if (far < 0 || near > far || near > best) continue
      if (L[id * 3] === 1) {
        st[sp++] = L[id * 3 + 1]
        st[sp++] = L[id * 3 + 2]
        continue
      }
      for (let q = L[id * 3 + 1]; q < L[id * 3 + 2]; q++) {
        const i = O[q] * 9,
          e1x = T[i + 3] - T[i],
          e1y = T[i + 4] - T[i + 1],
          e1z = T[i + 5] - T[i + 2],
          e2x = T[i + 6] - T[i],
          e2y = T[i + 7] - T[i + 1],
          e2z = T[i + 8] - T[i + 2],
          px = dy * e2z - dz * e2y,
          py = dz * e2x - dx * e2z,
          pz = dx * e2y - dy * e2x,
          det = e1x * px + e1y * py + e1z * pz
        if (Math.abs(det) < 1e-16) continue
        const inv = 1 / det,
          tx = ox - T[i],
          ty = oy - T[i + 1],
          tz = oz - T[i + 2],
          u = (tx * px + ty * py + tz * pz) * inv
        if (u < 0 || u > 1) continue
        const qx = ty * e1z - tz * e1y,
          qy = tz * e1x - tx * e1z,
          qz = tx * e1y - ty * e1x,
          v = (dx * qx + dy * qy + dz * qz) * inv
        if (v < 0 || u + v > 1) continue
        const t = (e2x * qx + e2y * qy + e2z * qz) * inv
        if (t > 1e-6 && t < best) best = t
      }
    }
    return best
  }
}
const HAM = (n) =>
  Array.from({ length: n }, (_, i) => {
    let b = 0,
      f = 0.5,
      k = i
    while (k) {
      b += f * (k & 1)
      k >>= 1
      f /= 2
    }
    const r = Math.sqrt((i + 0.5) / n),
      a = 2 * Math.PI * b
    return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - (i + 0.5) / n)]
  })
/** share of the sky that each point sees, 0..1; something `max` metres away no longer counts */
export function openness(pos, nor, tree, { rays = 160, max = 0.1, lift = 0.0009 } = {}) {
  const D = HAM(rays),
    n = pos.length / 3,
    o = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const x = nor[3 * i],
      y = nor[3 * i + 1],
      z = nor[3 * i + 2],
      s = z >= 0 ? 1 : -1,
      a = -1 / (s + z),
      b = x * y * a,
      t = [1 + s * x * x * a, s * b, -s * x],
      u = [b, s + y * y * a, -y]
    let v = 0
    for (const [p, q, r] of D) {
      const dx = t[0] * p + u[0] * q + x * r,
        dy = t[1] * p + u[1] * q + y * r,
        dz = t[2] * p + u[2] * q + z * r
      v += tree.dist(pos[3 * i] + x * lift, pos[3 * i + 1] + y * lift, pos[3 * i + 2] + z * lift, dx, dy, dz, max) / max
    }
    o[i] = v / rays
  }
  return o
}
/** paints per-vertex values into a square picture through the UVs; mirrored halves are averaged. `at` maps UV to picture UV. */
export function paint(mesh, values, c, size, { at = (u, v) => [u, v], keep = () => true, grow = 8 } = {}) {
  const d = new Float32Array(size * size * c),
    w = new Float32Array(size * size),
    { uv, idx } = mesh
  for (let t = 0; t < idx.length; t += 3) {
    const [i, j, k] = [idx[t], idx[t + 1], idx[t + 2]]
    if (!keep(i, j, k)) continue
    const p = [i, j, k].map((q) => {
        const a = at(uv[2 * q], uv[2 * q + 1])
        return [a[0] * size - 0.5, a[1] * size - 0.5]
      }),
      det = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1])
    if (Math.abs(det) < 1e-9) continue
    for (let y = Math.floor(Math.min(p[0][1], p[1][1], p[2][1])); y <= Math.max(p[0][1], p[1][1], p[2][1]) + 1; y++)
      for (let x = Math.floor(Math.min(p[0][0], p[1][0], p[2][0])); x <= Math.max(p[0][0], p[1][0], p[2][0]) + 1; x++) {
        if (x < 0 || y < 0 || x >= size || y >= size) continue
        const b = ((x - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (y - p[0][1])) / det,
          g = ((p[1][0] - p[0][0]) * (y - p[0][1]) - (x - p[0][0]) * (p[1][1] - p[0][1])) / det,
          a = 1 - b - g
        if (a < -0.002 || b < -0.002 || g < -0.002) continue
        const q = y * size + x
        w[q]++
        for (let e = 0; e < c; e++) d[q * c + e] += a * values[i * c + e] + b * values[j * c + e] + g * values[k * c + e]
      }
  }
  for (let q = 0; q < w.length; q++) if (w[q]) for (let e = 0; e < c; e++) d[q * c + e] /= w[q]
  const inside = Uint8Array.from(w, (v) => (v ? 1 : 0))
  let m = inside.slice()
  for (let g = 0; g < grow; g++) {
    const m2 = m.slice()
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const q = y * size + x
        if (m[q]) continue
        let s = 0
        const acc = new Float64Array(c)
        for (const [ox, oy] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
          [-1, -1],
          [1, 1],
          [1, -1],
          [-1, 1]
        ]) {
          const X = x + ox,
            Y = y + oy
          if (X < 0 || Y < 0 || X >= size || Y >= size) continue
          const r = Y * size + X
          if (m[r]) {
            s++
            for (let e = 0; e < c; e++) acc[e] += d[r * c + e]
          }
        }
        if (s) {
          m2[q] = 1
          for (let e = 0; e < c; e++) d[q * c + e] = acc[e] / s
        }
      }
    m = m2
  }
  return { w: size, h: size, c, d, inside, filled: m }
}
/** metres of surface per UV unit (median by area): sets how often a tile repeats */
export function density(mesh, keep = () => true) {
  const L = [],
    { pos, uv, idx } = mesh
  for (let t = 0; t < idx.length; t += 3) {
    const [i, j, k] = [idx[t], idx[t + 1], idx[t + 2]]
    if (!keep(i, j, k)) continue
    const e = (a, b) => [pos[3 * b] - pos[3 * a], pos[3 * b + 1] - pos[3 * a + 1], pos[3 * b + 2] - pos[3 * a + 2]],
      [x, y, z] = e(i, j),
      [p, q, r] = e(i, k),
      A = Math.hypot(y * r - z * q, z * p - x * r, x * q - y * p) / 2,
      U =
        Math.abs(
          (uv[2 * j] - uv[2 * i]) * (uv[2 * k + 1] - uv[2 * i + 1]) - (uv[2 * k] - uv[2 * i]) * (uv[2 * j + 1] - uv[2 * i + 1])
        ) / 2
    if (U > 1e-9) L.push([Math.sqrt(A / U), A])
  }
  L.sort((a, b) => a[0] - b[0])
  const S = L.reduce((s, q) => s + q[1], 0)
  let c = 0
  for (const [v, a] of L) if ((c += a) >= S / 2) return v
  return 1
}
