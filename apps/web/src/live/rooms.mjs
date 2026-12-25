import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
const PI = Math.PI,
  p = PI / 2
let seed = 840
function R() {
  seed = (1664525 * seed + 1013904223) >>> 0
  return seed / 4294967296
}
const V = (...a) => new T.Vector3(...a)
const cache = new Map()
function mat(c, roughness = 0.69, metalness = 0.03) {
  if (typeof c !== 'string') return c
  const k = [c, roughness, metalness].join()
  if (!cache.has(k)) cache.set(k, new T.MeshStandardMaterial({ color: c, roughness, metalness }))
  return cache.get(k)
}
const glow = (c) => new T.MeshBasicMaterial({ color: c })
function place(parent, item, x, y, z, rx = 0, ry = 0, rz = 0) {
  item.position.set(x, y, z)
  item.rotation.set(rx, ry, rz)
  parent.add(item)
  return item
}
const group = (a, ...args) => place(a, new T.Group(), ...args)
function mesh(a, geo, c, ...args) {
  const o = new T.Mesh(geo, mat(c))
  o.receiveShadow = true
  o.castShadow = !o.material.isMeshBasicMaterial
  return place(a, o, ...args)
}
const box = (a, x, y, z, w, h, d, c, r = 0) =>
  mesh(a, r ? new RoundedBoxGeometry(w, h, d, 2, r) : new T.BoxGeometry(w, h, d), c, x, y, z)
const cyl = (a, x, y, z, r, h, c, rx = 0, r2 = r) => mesh(a, new T.CylinderGeometry(r, r2, h, 48), c, x, y, z, rx)
function ball(a, x, y, z, r, c, h = r, d = r) {
  const m = mesh(a, new T.SphereGeometry(1, 22, 16), c, x, y, z)
  m.scale.set(r, h, d)
  return m
}
function rod(a, x, y, r, c, r2 = r) {
  const q = V(...x),
    v = V(...y).sub(q),
    center = q.addScaledVector(v, 0.5),
    m = mesh(a, new T.CylinderGeometry(r, r2, v.length(), 12), c, ...center.toArray())
  m.quaternion.setFromUnitVectors(V(0, 1, 0), v.normalize())
  return m
}
const ring = (a, x, y, z, r, t, c, rx = 0) => mesh(a, new T.TorusGeometry(r, t, 10, 96), c, x, y, z, rx)
function tex(w, h, fn) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  fn(c.getContext('2d'), w, h)
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  return t
}
function sign(a, x, y, z, w, h, bg, fg, text, font = 126) {
  const map = tex(1024, Math.round((1024 * h) / w), (ctx, W, H) => {
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, W, H)
    ctx.fillStyle = fg
    ctx.font = 'bold ' + font + 'px sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, W / 2, H * 0.54, W * 0.9)
  })
  return mesh(a, new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map }), x, y, z)
}
function wood(color = '#b17545') {
  const map = tex(1024, 256, (ctx, W, H) => {
    ctx.fillStyle = color
    ctx.fillRect(0, 0, W, H)
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = R() < 0.5 ? '#360b0011' : '#ffefd515'
      ctx.fillRect(-120 + W * R(), H * R(), R() * 320, R() * 1.6)
    }
  })
  return new T.MeshStandardMaterial({ map, roughness: 0.55 })
}
const ivory = '#f5e8c9',
  dark = '#222b2e',
  walnut = wood('#874a31'),
  oak = wood('#cd8c58'),
  chrome = mat('#afbab9', 0.27, 0.87),
  gold = mat('#e6a869', 0.32, 0.66),
  plant = '#397455',
  saffron = '#f8ad3f',
  ember = '#ce4933',
  teal = '#196d70'
function pot(a, x, y, z, s = 1) {
  const q = group(a, x, y, z)
  q.scale.setScalar(s)
  cyl(q, 0, 0.068, 0, 0.091, 0.136, '#b85c44', 0, 0.062)
  cyl(q, 0, 0.137, 0, 0.079, 0.01, '#452a20')
  for (let i = 0; i < 19; i++) {
    const m = i * 2.4,
      h = 0.18 + R() * 0.23,
      r = (0.43 - h) * 0.56 + 0.036
    rod(q, [0, 0.13, 0], [r * Math.cos(m), h, r * Math.sin(m)], 0.003, plant)
    const leaf = ball(
      q,
      r * Math.cos(m),
      h,
      r * Math.sin(m),
      0.034,
      [plant, '#799648', '#2c6153'][i % 3],
      0.097,
      0.015
    )
    leaf.rotation.set(0.3 + R(), m + 1.5, 0.17)
  }
}
function pendant(a, x, y, z, c) {
  cyl(a, x, y + 0.55, z, 0.006, 1, dark)
  cyl(a, x, y + 0.12, z, 0.037, 0.098, gold)
  cyl(a, x, y, z, 0.082, 0.18, c, 0, 0.205)
  cyl(a, x, y - 0.091, z, 0.197, 0.01, glow('#fff1c8'))
  ball(a, x, y - 0.1, z, 0.049, glow('#fff1c8'))
}
function lamp(a, x, y, z, color, power, d) {
  const light = new T.PointLight(color, power, d, 1.7)
  place(a, light, x, y, z)
}
function windowFrame(a, x, z) {
  const sky = tex(256, 512, (g, w, h) => {
    const b = g.createLinearGradient(0, 0, 0, h)
    b.addColorStop(0, '#a9dce8')
    b.addColorStop(0.7, '#ffedc7')
    b.addColorStop(1, '#c5daae')
    g.fillStyle = b
    g.fillRect(0, 0, w, h)
    for (let i = 0; i < 230; i++) {
      g.fillStyle = R() > 0.5 ? '#5f863851' : '#74958039'
      g.beginPath()
      g.arc(R() * w, h * (0.42 + R() * 0.64), R() * 31, 0, PI * 2)
      g.fill()
    }
  })
  mesh(a, new T.PlaneGeometry(1.26, 2.4), new T.MeshBasicMaterial({ map: sky }), x, 1.63, z)
  for (const dx of [-0.63, 0, 0.63]) box(a, x + dx, 1.63, z + 0.025, 0.035, 2.4, 0.06, dark)
  for (const h of [0.43, 1.35, 2.27, 2.83]) box(a, x, h, z + 0.02, 1.29, 0.03, 0.066, dark)
}
function kitchen(a, detail) {
  box(a, 0, 1.45, -1.82, 5, 3.2, 0.08, '#b6cebe')
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 6; j++)
      box(
        a,
        (i - 8) * 0.245 + (j % 2) * 0.12,
        1.0 + j * 0.124,
        -1.765,
        0.242,
        0.121,
        0.022,
        ['#457e78', '#48827d', '#507f78', '#497873'][Math.floor(R() * 4)],
        0.005
      )
  box(a, 0, 1, -1.52, 4, 0.067, 0.59, oak, 0.01)
  box(a, 0, 0.53, -1.57, 4, 0.89, 0.47, '#516454')
  for (let i = -4; i <= 4; i++) {
    const x = i * 0.47
    box(a, x, 2.13, -1.605, 0.465, 0.8, 0.34, '#e7c994', 0.013)
    box(a, x, 2.13, -1.428, 0.425, 0.747, 0.02, ivory, 0.006)
    box(a, x + 0.152, 1.866, -1.408, 0.014, 0.147, 0.024, gold, 0.005)
    box(a, x, 1.72, -1.59, 0.436, 0.012, 0.15, glow('#fff3be'))
  }
  windowFrame(a, -1.045, -1.25)
  pot(a, -0.584, 1.04, -1.34, 0.97)
  box(a, 0.43, 1.234, -1.658, 0.33, 0.414, 0.035, oak, 0.026).rotation.x = 0.13
  for (let j = 0; j < 6; j++) {
    const x = 0.22 + j * 0.115,
      h = 0.155 + R() * 0.094
    cyl(a, x, 1.043 + h / 2, -1.37, 0.049, h, j == 4 ? teal : ivory)
    cyl(a, x, 1.05 + h, -1.37, 0.052, 0.025, walnut)
  }
  pendant(a, 0.59, 1.994, -0.77, ember)
  lamp(a, 0.48, 1.68, -1.18, '#ffaf51', 1.9, 1.65)
  const q = detail
  box(q, 0, -0.09, 0, 3, 0.17, 2.6, oak, 0.008)
  for (let i = -4; i <= 4; i++) box(q, 0, -0.004, i * 0.209, 2.7, 0.001, 0.0014, '#885533')
  const cloth = group(q, 0.03, 0.001, -0.02, 0, 0.28, 0)
  box(cloth, 0, 0, 0, 0.38, 0.009, 0.54, '#384f4c', 0.004)
  for (const i of [-1, 1])
    for (let j = 0; j < 3; j++) box(cloth, i * (0.14 + j * 0.009), 0.005, 0, 0.003, 0.001, 0.526, ivory)
  function bowl(x, z, size, c) {
    const g = group(q, x, 0.008, z)
    g.scale.setScalar(size)
    const pts = [
      [0, 0],
      [0.054, 0],
      [0.06, 0.007],
      [0.066, 0.021],
      [0.094, 0.036],
      [0.118, 0.062],
      [0.137, 0.102],
      [0.139, 0.112],
      [0.136, 0.115],
      [0.131, 0.111],
      [0.119, 0.084],
      [0.09, 0.055],
      [0, 0.049]
    ]
    mesh(
      g,
      new T.LatheGeometry(
        pts.map(([x, y]) => new T.Vector2(x, y)),
        64
      ),
      mat(c, 0.31),
      0,
      0,
      0
    )
    ring(g, 0, 0.109, 0, 0.137, 0.0021, gold, p)
    return g
  }
  const main = bowl(0, 0, 1, ivory),
    peas = bowl(-0.164, -0.207, 0.61, '#296663'),
    eggs = bowl(0.134, -0.214, 0.71, '#c88256')
  function scatter(g, n, size, kind) {
    const geo = new T.SphereGeometry(1, 7, 5)
    const inst = new T.InstancedMesh(geo, mat('#ffffff'), n)
    const dum = new T.Object3D()
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(R()) * 0.122,
        t = R() * PI * 2
      dum.position.set(r * Math.cos(t), 0.097 + 0.049 * (1 - (r * r) / 0.015) + 0.007 * R(), r * Math.sin(t))
      dum.rotation.set(R() * 3, R() * 3, R() * 3)
      dum.scale.set(size, size * (kind == 0 ? 2.3 : 1), size * (kind === 2 ? 1.48 : 1))
      dum.updateMatrix()
      inst.setMatrixAt(i, dum.matrix)
      inst.setColorAt(
        i,
        new T.Color(
          (kind === 0
            ? ['#fff3cf', '#ffe6b6', '#f4ce99']
            : kind === 1
              ? ['#4f8429', '#7fa225', '#649340']
              : ['#ed932b', '#ffbe3c', '#ffcb57'])[i % 3]
        )
      )
    }
    inst.castShadow = true
    inst.receiveShadow = true
    g.add(inst)
  }
  ball(main, 0, 0.088, 0, 0.116, '#ffdfa5', 0.061, 0.116)
  scatter(main, 2050, 0.0029, 0)
  scatter(main, 68, 0.0058, 1)
  scatter(main, 104, 0.0065, 2)
  ball(peas, 0, 0.09, 0, 0.117, plant, 0.05, 0.117)
  scatter(peas, 277, 0.009, 1)
  for (let j = -1; j <= 1; j++)
    ball(
      eggs,
      j * 0.059,
      0.118,
      -0.029 + 0.08 * (j == 0),
      0.044,
      ['#c68855', '#fae8c8', '#df9b62'][j + 1],
      0.063,
      0.046
    ).rotation.z = j * 0.58
  for (const x of [0.167, 0.189]) rod(q, [x, 0.035, 0.217], [x - 0.04, 0.02, -0.123], 0.0028, walnut, 0.0045)
  return () => {}
}
function wheel(parent, x, y, z) {
  const g = group(parent, x, y, z)
  ring(g, 0, 0, 0, 0.333, 0.024, '#21272c')
  ring(g, 0, 0, 0, 0.314, 0.009, chrome)
  ring(g, 0, 0, 0.018, 0.325, 0.005, '#cb9358')
  cyl(g, 0, 0, 0, 0.036, 0.085, chrome, p)
  for (let i = 0; i < 32; i++) {
    const m = (i * PI) / 16
    rod(
      g,
      [0.029 * Math.cos(m + 0.42), 0.029 * Math.sin(m + 0.42), 0.028 * (i % 2 ? 1 : -1)],
      [0.314 * Math.cos(m), 0.314 * Math.sin(m), 0],
      0.0014,
      chrome
    )
    if (i % 16 === 0) box(g, 0.218 * Math.cos(m), 0.218 * Math.sin(m), 0.007, 0.065, 0.018, 0.01, saffron, 0.004)
  }
  cyl(g, 0, 0, 0.051, 0.019, 0.02, dark, p)
  return g
}
function bike(a, detail) {
  box(a, 0, 1.4, -1.69, 5, 3.7, 0.15, '#204551')
  box(a, 0, 1.51, -1.576, 2.8, 1.12, 0.055, '#895336')
  const peg = tex(1024, 400, (c, w, h) => {
    c.fillStyle = '#ad7854'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#473226'
    for (let i = 0; i < 70; i++)
      for (let j = 0; j < 30; j++) {
        c.beginPath()
        c.arc(i * 16 + 8, j * 16 + 6, 2.1, 0, PI * 2)
        c.fill()
      }
  })
  mesh(a, new T.PlaneGeometry(2.7, 1.064), new T.MeshStandardMaterial({ map: peg }), 0, 1.51, -1.543)
  box(a, 0, 1.015, -1.325, 3, 0.095, 0.62, walnut, 0.013)
  for (let i = 0; i < 12; i++) {
    const x = -0.6 + 0.103 * i,
      h = 1.9 - (i % 5) * 0.032
    rod(a, [x, h, -1.45], [x, h - 0.2, -1.45], 0.012, chrome)
    ring(a, x, h, -1.45, 0.025, 0.008, chrome)
    cyl(a, x, h - 0.23, -1.45, 0.018, 0.121, [teal, ember, '#30393a'][i % 3])
  }
  sign(a, 0, 2.23, -1.49, 1.71, 0.24, ivory, '#184457', 'CYCLE  WORKS', 99)
  wheel(a, -0.755, 1.595, -1.05)
  wheel(a, 0.77, 1.56, -1.036)
  for (let i = 0; i < 3; i++) {
    box(a, 0.38, 1.102 + i * 0.074, -1.216, 0.411, 0.067, 0.26, ember, 0.012)
    box(a, 0.38, 1.12 + i * 0.074, -1.076, 0.24, 0.012, 0.018, chrome)
  }
  windowFrame(a, -1.37, -0.683)
  lamp(a, 0.45, 2.18, -0.82, '#ffc586', 2.0, 2.3)
  const w = wheel(detail, 0, 0, 0)
  for (const i of [-1, 1]) {
    rod(detail, [0, 0, i * 0.063], [0.24, 0.48, i * 0.036], 0.022, '#137b7f', 0.013)
    cyl(detail, 0, 0, i * 0.073, 0.016, 0.034, gold, p)
    rod(detail, [-0.61, -0.53, i * 0.04], [-0.38, 0.02, i * 0.04], 0.019, dark)
    rod(detail, [-0.38, 0.02, i * 0.04], [-0.311, 0.02, i * 0.04], 0.01, ember)
  }
  rod(detail, [0.24, 0.48, 0], [0.34, 0.72, 0], 0.032, teal)
  box(detail, 0, 0, -0.67, 3, 2, 0.01, '#284953')
  sign(detail, -0.13, 0.555, -0.654, 1.48, 0.202, '#193f46', '#fff2d0', 'WHEEL  SERVICE', 91)
  return (t) => {
    w.rotation.z = -t * 1.4
  }
}
function disc(a, x, y, z, r, label) {
  const f = group(a, x, y, z)
  cyl(f, 0, 0, 0, r, 0.007, mat('#16161b', 0.29, 0.43), p)
  for (let j = 0; j < 26; j++)
    ring(f, 0, 0, 0.0036, r * (0.38 + j * 0.023), 0.00085, mat(j % 3 ? '#242630' : '#383137', 0.26, 0.45))
  cyl(f, 0, 0, 0.005, r * 0.344, 0.005, label, p)
  ring(f, 0, 0, 0.008, r * 0.309, 0.0009, ivory)
  cyl(f, 0, 0, 0.012, r * 0.023, 0.012, chrome, p)
  return f
}
function vinyl(a, detail) {
  box(a, 0, 1.6, -1.78, 6, 3.8, 0.1, '#9f4634')
  for (let k = -4; k <= 4; k++) box(a, k * 0.38, 1.43, -1.49, 0.025, 1.94, 0.4, walnut)
  for (let j = 0; j < 5; j++) {
    box(a, 0, 0.51 + j * 0.375, -1.49, 3.1, 0.025, 0.444, walnut)
    for (let i = -4; i < 4; i++) {
      if (j === 4) continue
      const shelf = group(a, i * 0.38 + 0.19, 0.524 + j * 0.375, -1.456)
      if ((i + j) % 2 == 0) {
        const bg = [ivory, '#2c7075', saffron, '#2d3940', '#bc5443', 'teal'][Math.floor(R() * 5)]
        box(shelf, 0, 0.166, 0, 0.326, 0.326, 0.033, bg)
        disc(shelf, 0.001, 0.164, 0.023, 0.147, [ember, saffron, '#00a19b'][j % 3])
      } else {
        for (let b = 0; b < 21; b++)
          box(
            shelf,
            -0.166 + b * 0.0165,
            0.159,
            0.01,
            0.015,
            0.315 + R() * 0.016,
            0.317,
            [ivory, '#2d3436', '#ceb689', '#ba7b5a', '#537876'][Math.floor(R() * 5)]
          )
      }
    }
  }
  sign(a, 0, 2.225, -1.385, 1.8, 0.286, '#232125', '#ffe8ac', 'SIDE  A    •    RECORDS', 80)
  pendant(a, -0.596, 1.992, -0.733, '#103535')
  lamp(a, -0.485, 1.76, -1, '#ff9d40', 2.6, 2.35)
  pot(a, 0.569, 1.275, -1.02, 0.95)
  box(a, 0.622, 1.135, -1.1, 0.494, 0.266, 0.38, '#192724')
  const q = detail
  box(q, 0, 0, -0.069, 1.4, 1.4, 0.035, walnut)
  box(q, 0.027, 0, -0.03, 0.476, 0.396, 0.052, walnut, 0.014)
  box(q, 0.027, 0, -0.003, 0.454, 0.377, 0.008, '#383630', 0.008)
  cyl(q, -0.006, 0.003, 0.006, 0.169, 0.022, chrome, p)
  cyl(q, -0.006, 0.003, 0.019, 0.164, 0.008, dark, p)
  const rec = disc(q, -0.006, 0.003, 0.028, 0.157, '#be3f28')
  sign(rec, 0, 0.019, 0.009, 0.083, 0.024, '#be3f28', '#fff1c4', 'SIDE A', 172)
  for (const y of [-0.166, 0.161]) cyl(q, 0.203, y, 0.035, 0.028, 0.061, chrome, p)
  for (let i = 0; i < 3; i++)
    box(q, -0.146 + i * 0.021, -0.167, 0.018, 0.016, 0.021, 0.013, i === 0 ? glow('#ff7439') : chrome, 0.002)
  rod(q, [0.202, 0.16, 0.062], [0.169, -0.045, 0.066], 0.004, chrome)
  rod(q, [0.169, -0.045, 0.066], [0.122, -0.067, 0.066], 0.004, chrome)
  box(q, 0.124, -0.068, 0.052, 0.036, 0.017, 0.024, '#9b8d6c', 0.003).rotation.z = 0.37
  box(q, 0.119, -0.069, 0.041, 0.012, 0.014, 0.008, ember)
  return (t) => (rec.rotation.z = -t * 3.49)
}
function sky(a, w, h, x, y, z) {
  const tx = tex(1200, 920, (c, W, H) => {
    const g = c.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, '#06152e')
    g.addColorStop(0.54, '#204577')
    g.addColorStop(0.84, '#a87585')
    g.addColorStop(1, '#eeba84')
    c.fillStyle = g
    c.fillRect(0, 0, W, H)
    for (let i = 0; i < 450; i++) {
      c.fillStyle = ['#fff5e8', '#ffe49f', '#bceaff'][i % 3]
      c.globalAlpha = R() * 0.9
      const s = R() * 2.45
      c.fillRect(R() * W, R() * H, s, s)
    }
  })
  return mesh(a, new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tx }), x, y, z)
}
function moon(a, detail) {
  sky(a, 6, 3.4, 0, 1.65, -2.68)
  for (const i of [-1.1, -0.35, 0.35, 1.1]) box(a, i, 1.6, -1.65, 0.035, 3, 0.05, '#1c3646')
  for (const h of [0.94, 2.16]) box(a, 0, h, -1.65, 5, 0.045, 0.08, '#192939')
  for (let i = 0; i < 27; i++) {
    const h = 0.55 + R() * 0.88,
      x = -2 + i * 0.154
    box(a, x, h / 2, -2.24, 0.161, h, 0.082, '#192945')
    for (let j = 0; j < 8; j++)
      if (R() > 0.49) box(a, x, h - 0.044 - 0.096 * j, -2.18, 0.018, 0.025, 0.004, glow('#ffe491'))
  }
  const scope = group(a, -0.54, 1.41, -1.045, 0, 0.83, -0.82)
  cyl(scope, 0, 0, 0, 0.072, 0.721, '#dfdfce')
  for (const y of [-0.35, -0.19, 0.16, 0.35]) cyl(scope, 0, y, 0, 0.079, 0.028, gold)
  cyl(scope, 0, -0.404, 0, 0.031, 0.118, dark)
  for (const j of [-1, 0, 1])
    rod(a, [-0.54, 1.362, -1.05], [-0.54 + j * 0.315, 0, -0.98 - (j === 0 ? 0.37 : 0)], 0.026, oak)
  cyl(a, 0.527, 1.318, -1.013, 0.021, 0.21, gold)
  cyl(a, 0.527, 1.234, -1.013, 0.106, 0.031, gold)
  cyl(a, 0.527, 1.437, -1.013, 0.101, 0.139, glow('#ffcb97'))
  box(a, 0.508, 1.19, -1.018, 0.57, 0.088, 0.35, walnut)
  lamp(a, 0.48, 1.526, -0.82, '#ffaf5e', 1.7, 1.81)
  const moonTex = tex(1024, 1024, (c, w, h) => {
    const g = c.createRadialGradient(370, 330, 120, 512, 512, 530)
    g.addColorStop(0, '#fffae2')
    g.addColorStop(0.89, '#f7ddb4')
    g.addColorStop(1, '#d0b79d')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    for (let i = 0; i < 1500; i++) {
      const r = i < 29 ? R() * 112 : R() ** 4 * 22
      c.beginPath()
      c.arc(R() * w, R() * h, r, 0, PI * 2)
      c.fillStyle = R() > 0.35 ? '#9978741e' : '#fff8d455'
      c.fill()
    }
  })
  const mmat = new T.MeshBasicMaterial({ map: moonTex })
  mesh(a, new T.CircleGeometry(0.18, 70), mmat, 0.702, 1.888, -2.49)
  sky(detail, 19, 14.2, 0, 0, -11)
  mesh(detail, new T.CircleGeometry(1.03, 96), mmat, 0.48, 0.92, -10)
  const layers = []
  for (let s = 0; s < 3; s++) {
    const band = group(detail, 0, 0, [-6, -4, -2][s])
    for (let i = 0; i < 20; i++) {
      const k = 1.6 + R() * 1.35
      const obj = mesh(
        band,
        new T.ConeGeometry(1.35, k, 5),
        new T.MeshBasicMaterial({ color: ['#51678a', '#344b6e', '#203655'][s] }),
        i * 0.83 - 4,
        -1.52 + k / 2 - 0.385 * s,
        0
      )
      obj.position.y -= 0.57
    }
    layers.push(band)
  }
  box(detail, 0, -1.68, -1.09, 20, 2.16, 0.22, glow('#13263c'))
  const fence = group(detail, 0, 0.273, 0.19)
  for (let i = 0; i < 27; i++) {
    box(fence, i * 0.52 - 2, -0.75, 0, 0.056, 0.73, 0.055, '#694c49', 0.004)
    box(fence, i * 0.52 - 2, -0.395, 0, 0.068, 0.036, 0.069, '#f1c08d')
  }
  for (const h of [-0.51, -0.682]) box(fence, 4, h, -0.02, 16, 0.045, 0.028, '#9a786a')
  // A single sideways camera move gives the nearby rails and distant peaks different apparent speeds.
  return (t) => {
    const s = t % 3.25
    fence.position.x = -s * 2.25
    layers.forEach((o, j) => (o.position.x = -s * [0.041, 0.134, 0.407][j]))
  }
}
function merge(root) {
  const meshes = new Map()
  root.updateWorldMatrix(true, true)
  const inv = root.matrixWorld.clone().invert()
  root.traverse((o) => {
    if (o.isMesh && !o.isInstancedMesh && !o.material.map) {
      const m = o.material
      if (!meshes.has(m)) meshes.set(m, [])
      meshes.get(m).push(o)
    }
  })
  for (const [m, list] of meshes) {
    if (list.length < 5) continue
    const gg = list.map((o) => {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
      g.applyMatrix4(inv.clone().multiply(o.matrixWorld))
      o.removeFromParent()
      return g
    })
    const batch = new T.Mesh(mergeGeometries(gg), m)
    batch.castShadow = batch.receiveShadow = true
    root.add(batch)
  }
}
export function stage(id, scene) {
  const room = group(scene, 0, 0, 0),
    detail = group(scene, 0, 0, 0)
  const update = { supper: kitchen, wheels: bike, vinyl, moon }[id](room, detail)
  merge(room)
  const spot = new T.DirectionalLight('#ffefdb', id === 'supper' ? 1.67 : 2.8)
  spot.position.set(-1.5, 3, 2)
  spot.castShadow = true
  spot.shadow.mapSize.set(1024, 1024)
  const cam = spot.shadow.camera
  const rad = id === 'wheels' ? 1.22 : 0.68
  Object.assign(cam, { left: -rad, right: rad, bottom: -rad, top: rad, near: 0.15, far: 8 })
  cam.updateProjectionMatrix()
  spot.shadow.normalBias = 0.0009
  spot.shadow.bias = -0.00012
  spot.shadow.radius = 2.9
  detail.add(spot)
  detail.add(spot.target)
  const shadowKey = new T.DirectionalLight('#ffebd0', 1.56)
  shadowKey.position.set(-2, 3.1, 2.5)
  shadowKey.target.position.set(0, 1.4, -1.1)
  room.add(shadowKey, shadowKey.target)
  return { room, detail, update }
}
