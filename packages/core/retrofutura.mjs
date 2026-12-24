// node packages/core/retrofutura.mjs — metres, +Y up, +Z toward the visitor.
// Two static batches and twelve independent spindles. Bake the room lighting here
// so a headset doesn't need shadow maps or a light per ceiling panel.
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { writeFile } from 'node:fs/promises'
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}
const room = new T.Scene()
const { sin, cos, PI: pi, abs, min, max, exp, hypot } = Math
const red = 'c33824',
  oxide = '922d1d',
  charcoal = '272b31',
  shadow = '131419',
  steel = '898f91',
  silver = 'c1c4c0',
  ivory = 'e2ddcf',
  parchment = 'eee4cc',
  blue = '385c83',
  tape = '48261a',
  lamp = '!ffb450',
  white = '!fff9eb',
  green = '!84efae'
const finish = new T.MeshBasicMaterial({
  name: 'Bay_Irradiance',
  vertexColors: true
})
const fixed = [],
  solids = [],
  axes = [],
  panes = []
let frame = new T.Matrix4()
function at(x, y, z, yaw, build, tilt = 0) {
  const saved = frame
  frame = frame
    .clone()
    .multiply(new T.Matrix4().makeRotationY(yaw).setPosition(x, y, z))
    .multiply(new T.Matrix4().makeRotationX(tilt))
  build()
  frame = saved
}
function part(g, x, y, z, hex, spin = 0) {
  g.deleteAttribute('uv')
  g.rotateZ(spin).translate(x, y, z).applyMatrix4(frame)
  const colour = new T.Color('#' + hex.replace('!', ''))
  const item = { g, colour, lit: hex.startsWith('!') }
  fixed.push(item)
  return item
}
function box(x, y, z, w, h, d, c, step = Infinity, spin = 0) {
  const n = (a) => max(1, Math.ceil(a / step))
  const item = part(new T.BoxGeometry(w, h, d, n(w), n(h), n(d)), x, y, z, c, spin)
  // Large cases and countertops occlude their neighbours. Keep small switchgear
  // out of this pass and shade it with its own recessed fascia instead.
  if (!item.lit && w * h * d > 0.006 && h < 3 && w < 4 && d < 4) {
    const centre = new T.Vector3(x, y, z).applyMatrix4(frame)
    const axes = frame.elements
    item.solid = {
      centre,
      cs: axes[0],
      sn: axes[8],
      w: w / 2,
      h: h / 2,
      d: d / 2
    }
    solids.push(item.solid)
  }
}
function wheel(x, y, z, r, d, c, n = 32) {
  part(new T.CylinderGeometry(r, r, d, n).rotateX(pi / 2), x, y, z, c)
}
function disc(x, y, z, r, c, n = 24) {
  part(new T.CircleGeometry(r, n), x, y, z, c)
}
function ring(x, y, z, r, width, c, n = 36) {
  part(new T.RingGeometry(r - width, r, n), x, y, z, c)
}
// Slightly smoked safety glass. A broad stripe of the light bank, interrupted
// by mullions, reads very differently from the hardwood and painted surfaces.
// One alpha batch for all panes; no refraction passes or framebuffer copies.
function pane(x, y, z, w, h, phase) {
  const g = new T.PlaneGeometry(w, h, 24, 12)
  const pos = g.attributes.position
  const rgba = new Uint8Array(4 * pos.count)
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / w + 0.5,
      v = pos.getY(i) / h + 0.5
    const a = u - 0.19 * v + phase
    const stripe = exp(-(((a - 0.24) / 0.075) ** 2)) + 0.47 * exp(-(((a - 0.31) / 0.014) ** 2))
    const shine = 0.1 + 0.9 * v ** 3
    const edge = max(0, 1 - 14 * min(v, u, 1 - v, 1 - u))
    const opacity = 0.034 + 0.06 * v + 0.135 * stripe * shine + 0.11 * edge
    const l = 1 - 0.81 * edge
    rgba.set([127 * l, 161 * l, 175 * l, opacity * 255], 4 * i)
  }
  g.setAttribute('color', new T.BufferAttribute(rgba, 4, true))
  g.deleteAttribute('normal')
  g.deleteAttribute('uv')
  panes.push(g.translate(x, y, z).applyMatrix4(frame))
}
function strip(x, y, x2, y2, z, w, c) {
  part(new T.PlaneGeometry(hypot(x2 - x, y2 - y), w), (x + x2) / 2, (y + y2) / 2, z, c, Math.atan2(y2 - y, x2 - x))
}
// Router-cut stroke lettering on the enamel number plates.
const strokes = {
  B: '0004243322312000 0222',
  A: '000314243330 0131',
  Y: '04122234 1210',
  0: '100103142433312010',
  1: '031410',
  2: '03142433220030',
  3: '04243322312000 1222',
  4: '040232 2420',
  5: '34040222312000',
  6: '241403011020312202',
  7: '043410'
}
function lettering(text, x, y, z, h, c) {
  const k = h / 4
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ' ') continue
    for (const path of strokes[text[i]].split(' ')) {
      const px = (j) => x + ((i - (text.length - 1) / 2) * 4.8 - 1.5 + Number(path[j])) * k
      const py = (j) => y + (Number(path[j]) - 2) * k
      for (let j = 0; j < path.length - 2; j += 2) strip(px(j), py(j + 1), px(j + 2), py(j + 3), z, 0.66 * k, c)
    }
  }
}
function spindle(x, y, z, colour) {
  const axle = new T.Group(),
    rotor = new T.Group(),
    i = axes.length
  axle.name = 'Axle' + i
  rotor.name = 'Rotor' + i
  const local = new T.Matrix4().makeTranslation(x, y, z)
  frame.clone().multiply(local).decompose(axle.position, axle.quaternion, axle.scale)
  room.add(axle)
  axle.add(rotor)
  const start = fixed.length
  const saved = frame
  frame = new T.Matrix4()
  wheel(0, 0, 0, 0.166, 0.046, '565353', 40)
  disc(0, 0, 0.024, 0.166, colour, 48)
  ring(0, 0, 0.025, 0.165, 0.003, silver, 48)
  ring(0, 0, 0.025, 0.145, 0.002, steel)
  ring(0, 0, 0.026, 0.072, 0.002, steel)
  for (let j = 0; j < 6; j++) {
    const a = (j * pi) / 3 + i * 1.78
    const xx = cos(a) * 0.107,
      yy = sin(a) * 0.107
    disc(xx, yy, 0.026, 0.024, steel, 16)
    disc(xx, yy - 0.002, 0.027, 0.021, tape, 16)
    disc(0.048 * cos(a), 0.048 * sin(a), 0.027, 0.004, shadow, 8)
  }
  wheel(0, 0, 0.032, 0.041, 0.015, charcoal, 24)
  disc(0, 0, 0.041, 0.031, silver)
  disc(0, 0, 0.042, 0.019, steel)
  strip(-0.012, 0, 0.012, 0, 0.043, 0.006, charcoal)
  const angle = i * 1.78 + pi / 6
  strip(
    0.076 * cos(angle),
    0.076 * sin(angle),
    0.135 * cos(angle),
    0.135 * sin(angle),
    0.027,
    0.022,
    colour === ivory ? oxide : parchment
  )
  frame = saved
  axes.push({ rotor, parts: fixed.splice(start) })
}
function drive(unit) {
  // Datum at the front of the service panel. Reels stand proud of the backplate.
  box(0, 0.062, -0.346, 0.857, 0.124, 0.59, shadow)
  box(0, 0.947, -0.36, 0.911, 1.71, 0.698, charcoal, 0.22)
  box(0, 0.949, -0.035, 0.9, 1.69, 0.065, silver, 0.18)
  box(0, 1.416, 0.004, 0.832, 0.568, 0.02, shadow, 0.13)
  box(0, 1.422, 0.015, 0.797, 0.52, 0.012, '3f4142', 0.12)
  for (const s of [-1, 1]) {
    box(s * 0.442, 0.948, 0.014, 0.022, 1.704, 0.06, steel, 0.23)
    box(s * 0.441, 0.948, 0.046, 0.018, 1.701, 0.004, ivory)
    box(s * 0.453, 0.953, -0.357, 0.004, 1.627, 0.65, unit === 2 ? blue : red, 0.22)
    const x = s * 0.195
    const colour = s < 0 ? [ivory, blue, ivory, red, blue, ivory][unit] : [ivory, ivory, ivory, blue, ivory, red][unit]
    disc(x, 1.476, 0.023, 0.179, '252426', 40)
    spindle(x, 1.492, 0.054, colour)
    strip(x + s * 0.155, 1.493, x + s * 0.157, 1.234, 0.053, 0.012, tape)
    strip(x + s * 0.157, 1.234, s * 0.093, 1.211, 0.053, 0.013, tape)
    for (const v of [0.345, 0.275, 0.119]) {
      const y = v > 0.3 ? 1.247 : 1.222
      wheel(s * v, y, 0.057, 0.023, 0.04, steel, 16)
      disc(s * v, y, 0.078, 0.017, ivory, 16)
      disc(s * v, y, 0.079, 0.007, shadow, 12)
    }
  }
  pane(0, 1.426, 0.109, 0.829, 0.537, 0.26 * sin(unit * 2))
  for (const s of [-1, 1]) {
    box(s * 0.42, 1.424, 0.074, 0.012, 0.541, 0.087, steel)
    box(s * 0.42, 1.424, 0.118, 0.012, 0.54, 0.002, ivory)
    box(0, 1.427 + s * 0.271, 0.072, 0.844, 0.011, 0.087, charcoal)
    box(0, 1.427 + s * 0.271, 0.118, 0.844, 0.011, 0.003, silver)
    for (let j = 0; j < 2; j++) {
      const x = s * 0.378,
        y = 1.665 - j * 0.469
      disc(x, y, 0.026, 0.01, silver, 12)
      strip(x - 0.006, y - 0.003, x + 0.006, y + 0.003, 0.027, 0.003, shadow)
    }
  }
  box(0, 1.219, 0.06, 0.15, 0.064, 0.055, silver)
  box(0, 1.245, 0.089, 0.134, 0.007, 0.004, shadow)
  box(0, 1.049, 0.038, 0.858, 0.202, 0.138, red, 0.072)
  box(0, 1.148, 0.109, 0.845, 0.005, 0.003, 'ea7954')
  box(0, 0.948, 0.109, 0.845, 0.006, 0.004, oxide)
  for (let j = 0; j < 5; j++) box(-0.178 + j * 0.031, 1.108, 0.111, 0.025, 0.007, 0.004, j === 0 ? ivory : oxide)
  box(-0.376, 1.044, 0.119, 0.031, 0.146, 0.026, steel)
  box(-0.367, 1.044, 0.136, 0.011, 0.141, 0.008, ivory)
  box(0.328, 1.107, 0.113, 0.155, 0.022, 0.013, charcoal)
  box(0.328, 1.11, 0.121, 0.129, 0.006, 0.004, steel)
  for (let j = 0; j < 7; j++) box(0.275 + j * 0.018, 1.108, 0.125, 0.012, 0.006, 0.002, ivory)
  // Brushed latch frame recessed into the lower drive door.
  box(0.036, 1.013, 0.11, 0.07, 0.045, 0.006, oxide)
  disc(0.036, 1.013, 0.114, 0.016, silver, 16)
  strip(0.035, 1.003, 0.037, 1.023, 0.115, 0.005, shadow)
  box(0, 0.531, 0.002, 0.828, 0.799, 0.019, steel, 0.19)
  for (const s of [-1, 1]) {
    const x = s * 0.188
    box(x, 0.551, 0.018, 0.361, 0.748, 0.023, ivory, 0.105)
    for (let k = -1; k <= 1; k += 2) {
      box(x + k * 0.173, 0.551, 0.035, 0.007, 0.737, 0.014, silver)
      box(x + k * 0.063, 0.578, 0.035, 0.014, 0.634, 0.006, steel)
    }
    box(x, 0.565, 0.036, 0.103, 0.684, 0.012, charcoal)
    box(x, 0.562, 0.043, 0.065, 0.648, 0.005, '555451')
    for (let j = 0; j < 18; j++) box(x - 0.02, 0.348 + 0.028 * j, 0.048, j % 5 ? 0.009 : 0.02, 0.003, 0.001, 'a19b8e')
    for (const k of [-1, 1]) box(x + k * 0.034, 0.668, 0.047, 0.007, 0.463, 0.004, tape)
    box(x, 0.213 + unit * 0.016, 0.047, 0.073, 0.025, 0.003, 'adb1ab')
    box(x + 0.06, 0.551, 0.042, 0.009, 0.735, 0.01, silver)
  }
  for (let j = 0; j < 4; j++) box(0, 0.118 + j * 0.011, 0.018, 0.821, 0.006, 0.017, charcoal)
  box(0, 1.78, -0.028, 0.893, 0.114, 0.111, silver)
  box(0, 1.782, 0.031, 0.865, 0.085, 0.015, charcoal)
  lettering('0' + (unit + 1), -0.347, 1.78, 0.04, 0.046, ivory)
  box(0.008, 1.883, -0.047, 0.528, 0.138, 0.162, ivory, 0.13)
  box(0.008, 1.888, 0.037, 0.492, 0.105, 0.012, 'b4b4ae')
  for (let j = 0; j < 8; j++) {
    const x = -0.186 + j * 0.055
    box(x, 1.893, 0.046, 0.043, 0.033, 0.009, shadow)
    box(
      x,
      1.893,
      0.055,
      0.033,
      0.023,
      0.011,
      [red, ivory, charcoal, blue, lamp, unit % 2 ? lamp : charcoal, ivory, red][j]
    )
    box(x, 1.858, 0.044, 0.03, 0.005, 0.004, steel)
  }
}
function terminal(side) {
  // Laminate worktop over a steel pedestal, with a pull-out keyboard.
  box(0, 0.371, -0.036, 1.14, 0.742, 0.637, charcoal, 0.2)
  box(0.33 * side, 0.4, 0.279, 0.371, 0.67, 0.042, red, 0.13)
  for (let j = 0; j < 3; j++) box(0.33 * side, 0.218 + j * 0.197, 0.307, 0.187, 0.021, 0.016, steel)
  box(-side * 0.068, 0.753, 0, 1.433, 0.047, 0.822, '64554d')
  box(-side * 0.068, 0.785, 0, 1.445, 0.035, 0.833, ivory, 0.12)
  box(0, 0.816, -0.058, 0.871, 0.03, 0.524, charcoal)
  const screen = -side * 0.114
  at(
    0,
    0.831,
    -0.041,
    0,
    () => {
      box(0, 0.236, 0, 0.899, 0.472, 0.42, 'bab5a4', 0.12)
      box(0, 0.231, 0.21, 0.88, 0.441, 0.022, parchment, 0.09)
      // Cooling slots on the tilted lid, plus a riveted asset plate.
      for (let i = 0; i < 18; i++) box((i - 8.5) * 0.035, 0.472, -0.081, 0.014, 0.003, 0.112, charcoal)
      box(0.31 * side, 0.201, 0.225, 0.166, 0.049, 0.006, silver)
      for (let i = 0; i < 14; i++)
        box(0.31 * side + 0.009 * (i - 6.5), 0.201, 0.229, 0.002 + 0.001 * (i % 3), 0.032, 0.002, charcoal)
      // Stepped, radiused CRT surround and inset phosphor.
      function bezel(w, h, r, z, c) {
        const a = new T.Shape(),
          x = -w / 2,
          y = -h / 2
        a.moveTo(x + r, y)
        a.lineTo(-x - r, y)
        a.quadraticCurveTo(-x, y, -x, y + r)
        a.lineTo(-x, -y - r)
        a.quadraticCurveTo(-x, -y, -x - r, -y)
        a.lineTo(x + r, -y)
        a.quadraticCurveTo(x, -y, x, -y - r)
        a.lineTo(x, y + r)
        a.quadraticCurveTo(x, y, x + r, y)
        part(new T.ShapeGeometry(a, 5), screen, 0.233, z, c)
      }
      box(screen, 0.233, 0.232, 0.575, 0.389, 0.025, '67635e')
      bezel(0.565, 0.375, 0.048, 0.245, '383633')
      bezel(0.539, 0.356, 0.051, 0.247, '67645d')
      bezel(0.514, 0.334, 0.042, 0.25, shadow)
      bezel(0.487, 0.304, 0.04, 0.259, '0e3027')
      pane(screen, 0.233, 0.267, 0.487, 0.304, side === 1 ? 0.03 : -0.41)
      for (let i = 0; i < 11; i++)
        strip(screen - 0.239, 0.093 + i * 0.028, screen + 0.239, 0.093 + i * 0.028, 0.262, 0.001, '!275043')
      for (let i = 0; i < 17; i++)
        strip(screen - 0.224 + i * 0.028, 0.089, screen - 0.224 + i * 0.028, 0.377, 0.262, 0.001, '!275043')
      const wave = (i) => 0.225 + 0.052 * sin(i * 0.176 + side) + 0.021 * cos(i * 0.41) + 0.028 * sin(i * 0.047)
      if (side === 1) {
        for (let j = 0; j < 8; j++) {
          const y = 0.313 - j * 0.028
          for (let i = 0; i < 5; i++)
            strip(screen - 0.211 + i * 0.017, y, screen - 0.2 + i * 0.017, y, 0.263, 0.011, green)
          strip(screen - 0.101, y, screen + 0.061 + 0.135 * sin(j * 0.9), y, 0.263, 0.012, green)
        }
      } else
        for (let i = 0; i < 90; i++)
          strip(screen - 0.225 + i * 0.005, wave(i), screen - 0.22 + i * 0.005, wave(i + 1), 0.263, 0.003, green)
      for (let j = 0; j < 7; j++)
        strip(screen - 0.219 + j * 0.016, 0.351, screen - 0.21 + j * 0.016, 0.351, 0.263, 0.009, green)
      for (const dx of [0.264, 0.365]) {
        wheel(side * dx, 0.303, 0.241, 0.036, 0.04, charcoal, 20)
        disc(side * dx, 0.303, 0.262, 0.028, steel, 20)
        strip(side * dx, 0.303, side * dx + 0.012, 0.325, 0.263, 0.006, ivory)
      }
      for (let j = 0; j < 7; j++) box(side * 0.31, 0.095 + j * 0.014, 0.223, 0.161, 0.006, 0.004, charcoal)
      box(side * 0.311, 0.385, 0.224, 0.16, 0.032, 0.005, charcoal)
      for (let j = 0; j < 4; j++)
        box(side * (0.253 + j * 0.038), 0.385, 0.23, 0.024, 0.015, 0.009, j === 0 ? lamp : steel)
    },
    -0.115
  )
  at(
    screen,
    0.842,
    0.294,
    0,
    () => {
      box(0, 0, 0, 0.633, 0.056, 0.197, 'b2afa5')
      box(0, 0.029, 0, 0.587, 0.004, 0.163, charcoal)
      for (let i = 0; i < 14; i++)
        for (let j = 0; j < 4; j++) {
          const x = (i - 6.5) * 0.04,
            z = (j - 1.5) * 0.04
          if (j === 3 && i >= 3 && i <= 9) {
            if (i === 3) box(-0.02, 0.042, z, 0.273, 0.023, 0.031, parchment)
          } else
            box(x, 0.042, z, 0.034, 0.023, 0.031, i === 13 && j === 2 ? red : i % 12 === 0 || j === 0 ? blue : silver)
        }
    },
    0.14
  )
  // Shift log and a sharpened pencil.
  if (side > 0)
    at(-0.596, 0.808, 0.264, side * 0.09, () => {
      box(0, 0, 0, 0.229, 0.01, 0.249, 'c4b087')
      box(0, 0.007, 0, 0.215, 0.004, 0.232, parchment)
      for (let j = 0; j < 12; j++) box(-0.012, 0.01, j * 0.015 - 0.077, 0.15, 0.001, 0.0015, steel)
      box(-0.04, 0.01, -0.091, 0.095, 0.001, 0.007, oxide)
      box(0.076, 0.015, 0.008, 0.008, 0.008, 0.172, 'e59324')
    })
  if (side < 0)
    at(0.472, 0.803, 0.067, 0, () => {
      // Canisters waiting to be filed. The lids are stacked clear of the keyboard.
      for (let j = 0; j < 3; j++) {
        part(new T.CylinderGeometry(0.141, 0.141, 0.044, 32), 0.133, 0.023 + 0.047 * j, 0.174, j === 1 ? red : steel)
        part(
          new T.CylinderGeometry(0.143, 0.143, 0.008, 32),
          0.133,
          0.042 + 0.047 * j,
          0.174,
          j === 2 ? parchment : charcoal
        )
      }
      for (let j = 0; j < 4; j++)
        part(new T.RingGeometry(0.046 + 0.022 * j, 0.05 + 0.022 * j, 36).rotateX(-pi / 2), 0.133, 0.141, 0.174, oxide)
      part(new T.CircleGeometry(0.04, 20).rotateX(-pi / 2), 0.133, 0.142, 0.174, blue)
    })
}
at(-1.665, 0, -0.655, 0.56, () => terminal(-1))
at(1.721, 0, -0.923, -0.48, () => terminal(1))

// Rear processor and disk strings. Recessed black bases leave the raised floor
// visible underneath. Split the right bank across the aisle into a return.
function processor(panel) {
  box(0, 0.075, 0, 0.818, 0.15, 0.688, shadow)
  box(0, 0.869, 0, 0.928, 1.522, 0.768, charcoal, 0.2)
  box(0, 1.498, 0.392, 0.903, 0.165, 0.026, ivory, 0.15)
  box(0, 1.524, 0.408, 0.755, 0.059, 0.01, charcoal)
  for (let i = 0; i < 11; i++) box(-0.328 + 0.065 * i, 1.523, 0.417, 0.032, 0.016, 0.009, i % 3 ? steel : lamp)
  box(0, 0.764, 0.391, 0.902, 1.268, 0.027, panel ? silver : red, 0.15)
  if (panel) {
    for (let j = 0; j < 6; j++) {
      const y = 0.41 + j * 0.15
      box(0, y, 0.411, 0.791, 0.052, 0.017, charcoal)
      for (let k = 0; k < 20; k++)
        box((k - 9.5) * 0.038, y, 0.421, 0.014, 0.019, 0.004, (k * 7 + j) % 5 < 2 ? lamp : steel)
      box(0, y - 0.062, 0.413, 0.792, 0.008, 0.014, steel)
    }
  } else box(0.356, 1.323, 0.413, 0.11, 0.022, 0.023, charcoal)
  for (let i = 0; i < 7; i++) box(0, 1.631, -0.281 + i * 0.09, 0.842, 0.009, 0.021, steel)
}
// A 22 m by 29 m raised machine floor. Break the foreground symmetry and
// expose a long diagonal between the transports and the processor strings.
function bank(x, z, yaw, first, step) {
  at(x, 0, z, yaw, () => {
    for (let j = 0; j < 3; j++) at(step * 0.935 * j, 0, 0, 0, () => drive(first + j))
  })
}
bank(-1.91, -2.85, 0.54, 0, -1)
bank(2.86, -5.42, -0.44, 3, 1)

// Glacier blue removable panels under the high service deck. Keep every
// distant plate to four vertices and shade contact areas more densely.
const roof = 5.72
box(0, -0.047, -10.82, 22.1, 0.09, 29.45, '738081')
for (let i = -18; i < 18; i++)
  for (let j = -42; j < 6; j++) {
    const x = (i + 0.5) * 0.61,
      z = (j + 0.5) * 0.61
    const n = z > -7 && abs(x) < 5 ? 5 : z > -16 ? 2 : 1
    part(
      new T.PlaneGeometry(0.604, 0.604, n, n).rotateX(-pi / 2),
      x,
      0,
      z,
      ['c8d6d7', 'c4d4da', 'cbdadc', 'c5d5d6'][(i * i + j * j + 5 * i + j * 3 + 180) % 4]
    )
  }
box(0, roof + 0.06, -10.82, 22.08, 0.12, 29.5, '2c526b', 1.2)
for (let i = -9; i <= 9; i++) box(i * 1.2, roof - 0.019, -10.86, 0.046, 0.049, 29.25, '5b7d8b')
for (let j = 0; j < 13; j++) {
  const z = 3.55 - j * 2.4
  box(0, roof - 0.056, z, 22, 0.105, 0.113, '234155')
  box(0, roof - 0.113, z, 22, 0.016, 0.155, '638394')
}
function drum(x, y, z, top, bottom, h, c, n = 16) {
  part(new T.CylinderGeometry(top, bottom, h, n), x, y, z, c)
}
function pendant(x, z, near) {
  const y = 4.59
  drum(x, 5.41, z, 0.04, 0.04, 0.64, steel)
  drum(x, y + 0.439, z, 0.821, 0.825, 0.057, ivory, 24)
  drum(x, y + 0.322, z, 0.788, 0.472, 0.187, 'e8ecdb', 24)
  drum(x, y + 0.116, z, 0.468, 0.397, 0.234, 'cbd7cf')
  drum(x, y - 0.233, z, 0.254, 0.26, 0.546, white)
  drum(x, y - 0.511, z, 0.423, 0.437, 0.073, 'd6e6dc')
  drum(x, y - 0.564, z, 0.399, 0.351, 0.041, white)
  for (let k = 0; k < (near ? 10 : 6); k++) {
    const a = (2 * pi * k) / (near ? 10 : 6)
    at(x + 0.366 * cos(a), y - 0.346, z + 0.366 * sin(a), -a, () => box(0, 0, 0, 0.132, 0.684, 0.033, '!e7edd7'))
  }
}
for (let j = 0; j < 6; j++) {
  const z = -1.38 - 4.18 * j
  for (const x of [-8, -3.64, 0.72, 5.08, 9.44]) pendant(x, z, j < 3)
}
// Splayed capitals and fluted piers establish a human scale against the
// pendants. Two rows of columns divide the floor into three parallel naves.
function pier(x, z) {
  box(x, 2.4, z, 0.586, 4.8, 0.586, 'd4e2dc', 0.55)
  box(x, 0.094, z, 0.638, 0.188, 0.638, steel)
  drum(x, 4.99, z, 0.561, 0.416, 0.62, ivory, 8)
  drum(x, 5.45, z, 0.744, 0.56, 0.39, ivory, 8)
  for (let j = 0; j < 4; j++)
    at(x, 0, z, (pi * j) / 2, () => {
      for (const u of [-0.236, 0.236]) box(u, 2.415, 0.306, 0.075, 4.826, 0.074, ivory)
      for (let n = 0; n < 13; n++) box(0, 2.212 + n * 0.039, 0.297, 0.116, 0.018, 0.012, '5b7479')
    })
}
for (const x of [-5.52, 6.78]) for (const z of [-3.35, -11.93, -20.29]) pier(x, z)
for (const side of [-1, 1]) {
  box(side * 10.99, roof / 2, -10.78, 0.1, roof, 29.65, oxide, 0.82)
  for (let k = 0; k < 66; k++) {
    const z = 3.537 - k * 0.441
    const h = 2.57 + 0.7 * cos((k * pi) / 8)
    box(side * 10.74, roof - h / 2, z, 0.38, h, 0.158, ivory)
    box(side * 10.51, roof - h / 2, z, 0.078, h, 0.172, 'c5d8d9')
  }
  for (let j = 0; j < 5; j++) at(side * 8.46, 0, 2.6 - j * 0.97, (-side * pi) / 2, () => processor(j === 2))
}
// Identical pitch, alternating service ends. The value separation between
// powder blue doors, dark plinths and cream button rails survives at a distance.
function storage(c, port) {
  box(0, 0.074, 0, 0.889, 0.146, 0.784, charcoal)
  box(0, 0.727, 0, 0.97, 1.229, 0.872, '35434a', 0.45)
  box(0, 0.665, 0.443, 0.951, 1.049, 0.031, c, 0.36)
  box(-0.492, 0.665, 0, 0.023, 1.056, 0.836, c, 0.43)
  box(0.492, 0.665, 0, 0.023, 1.056, 0.836, c, 0.43)
  box(0, 1.244, 0.448, 0.961, 0.095, 0.055, ivory)
  box(0, 1.248, 0.484, 0.78, 0.041, 0.021, shadow)
  box(-0.314, 1.249, 0.499, 0.081, 0.02, 0.011, lamp)
  box(0.35, 1.109, 0.47, 0.115, 0.024, 0.025, charcoal)
  if (port) {
    box(0, 1.385, 0, 0.887, 0.097, 0.668, silver)
    box(0, 1.441, 0, 0.772, 0.022, 0.597, charcoal)
    for (let j = 0; j < 5; j++) box(0, 0.25 + 0.044 * j, 0.47, 0.74, 0.019, 0.021, '455863')
  }
}
for (let row = 0; row < 4; row++) {
  const z = -9.03 - row * 4.3
  for (const x of [-8.62, -3.74, 2.92, 8.27]) {
    for (let k = 0; k < 4; k++) {
      const colour = (row + (x < 0 ? 1 : 0)) % 3 === 0 ? 'b9462a' : k % 2 ? '739bb5' : '87adc2'
      at(x + (k - 1.5) * 1.027, 0, z, 0, () => storage(colour, k === 0))
    }
    for (let k = 0; k < 2; k++)
      at(x + Math.sign(x) * 1.535, 0, z - 1.01 - k * 1.025, (-Math.sign(x) * pi) / 2, () => storage('769699', false))
  }
}
for (let k = 0; k < 4; k++) at(-1.68 - k * 0.95, 0, -6.39, 0.03, () => processor(k === 0))
for (let k = 0; k < 4; k++) at(6.59 + k * 0.95, 0, -6.39, -0.03, () => processor(k === 1))
box(0, roof / 2, -25.614, 22.16, roof, 0.12, 'ad3928', 0.76)
box(0, roof / 2, 3.931, 22.16, roof, 0.12, '426072', 0.83)
for (let i = -9; i <= 9; i++) {
  box(i * 1.2, roof / 2, -25.532, 0.014, roof, 0.016, ivory)
  const h = 2.21 + 0.538 * cos((i * pi) / 3)
  for (let n = 0; n < 3; n++) box(i * 1.2 - 0.38 + n * 0.38, roof - h / 2, -25.37, 0.158, h, 0.298, ivory)
}
// Close the reverse view for a visitor turning around in a headset. The
// vestibule leaves the conversation cameras on the machine-room side.
at(0, 0, 3.55, pi, () => {
  box(0, 1.64, -0.32, 9.758, 3.33, 0.122, '373335', 0.32)
  for (const s of [-1, 1]) {
    box(2.982 * s, 1.64, -0.091, 3.747, 3.33, 0.116, 'ae422c', 0.32)
    box(0.535 * s, 1.3, -0.038, 1.027, 2.56, 0.064, steel)
    box(0.535 * s, 1.25, 0.002, 0.944, 2.398, 0.035, charcoal)
    box(0.535 * s, 1.65, 0.027, 0.817, 1.45, 0.012, '!664033')
    pane(0.535 * s, 1.65, 0.039, 0.816, 1.445, 0.175 * s)
    box(0.169 * s, 1.183, 0.076, 0.033, 0.58, 0.039, silver)
    for (let j = 0; j < 6; j++) box((1.142 + j * 0.678) * s, 1.639, 0.019, 0.015, 3.274, 0.039, 'c1916b')
    box(2.975 * s, 0.101, 0.015, 3.732, 0.202, 0.05, charcoal)
    box(2.975 * s, 2.836, 0.029, 3.734, 0.112, 0.062, ivory)
  }
  box(0, 2.928, 0, 2.22, 0.752, 0.109, ivory)
  box(0, 2.858, 0.066, 0.699, 0.157, 0.047, '!ffdf9f')
})
at(0, 1.02, -16.648, 0, () => {
  // Glass partition. The second shift works in a warmer room beyond the mullions.

  box(0, 1.661, -8.782, 10, 3.4, 0.08, '!c8814d')
  box(0, 3.323, -7.624, 10, 0.066, 2.41, '!ecac6c')
  box(0, 1.843, -7.624, 10, 0.066, 2.41, '!a0603c')
  for (let i = -5; i <= 5; i++) {
    const x = i * 0.889
    pane(x + 0.445, 2.348, -5.994, 0.844, 0.891, 0.26 * sin(i * 0.97))
    box(x, 2.558, -6.04, 0.042, 1.479, 0.076, charcoal)
    box(x + 0.025, 2.558, -6.01, 0.008, 1.471, 0.044, steel)
    box(x, 3.264, -7.418, 0.794, 0.038, 0.622, white)
    box(x, 3.267, -8.4, 0.794, 0.048, 0.337, white)
    box(x, 2.259, -8, 0.817, 0.767, 0.535, '6e4532')
    box(x, 2.095, -6.657, 0.848, 0.038, 0.416, '653126')
    // Out-of-phase desk lamps and folders break up the grid of the far office.
    if (i % 2) {
      box(x + 0.18, 2.265, -6.71, 0.019, 0.33, 0.019, '604137')
      box(x + 0.12, 2.423, -6.71, 0.164, 0.042, 0.061, '!ffe5a6')
      box(x + 0.12, 2.452, -6.71, 0.178, 0.024, 0.073, '!87542e')
    }
    for (let j = 0; j < 4; j++)
      box(
        x - 0.345 + j * 0.06,
        2.21,
        -6.682,
        0.052,
        0.18 + ((j + i + 7) % 3) * 0.057,
        0.17,
        ['a26c44', 'a94624', '5a4741', 'c39f72'][j]
      )
    for (let j = 0; j < 4; j++) box(x, 2.034 + j * 0.164, -7.713, 0.786, 0.146, 0.039, 'a96548')
    for (let j = 0; j < 9; j++) box(x, 3.26 - j * 0.042, -6.24, 0.885, 0.012, 0.064, '!b57f54')
    if (i % 3 === 0) box(x, 2.664, -7.633, 0.113, 1.678, 0.124, '!75422c')
  }
  box(0, 2.811, -6.034, 9.78, 0.042, 0.081, charcoal)
  box(0, 1.85, -6.034, 9.78, 0.084, 0.128, charcoal)
  box(0, 1.011, -6.105, 9.78, 1.601, 0.127, red, 0.31)
  box(0, 1.699, -6, 9.76, 0.014, 0.145, silver)
  box(0, 1.001, -6.685, 9.9, 1.99, 0.122, oxide)
})
box(0, 0.516, -22.82, 9.78, 1.036, 0.166, red, 0.81)
box(0, 4.996, -22.88, 9.88, 1.427, 0.405, oxide, 0.62)
for (const s of [-1, 1]) box(s * 4.863, 2.19, -24.034, 0.165, 4.38, 2.789, oxide)
at(-2.537, 0, -4.57, 0.27, () => {
  for (const s of [-1, 1]) box(s * 0.67, 4.466, 0, 0.015, 2.418, 0.015, charcoal)
  box(0, 3.058, 0, 1.851, 0.46, 0.08, charcoal)
  box(0, 3.058, 0.045, 1.818, 0.427, 0.012, ivory)
  box(0, 3.058, 0.054, 1.789, 0.391, 0.011, '263133')
  lettering('BAY 07', 0, 3.058, 0.068, 0.205, white)
})

// Integrate a soft contact term over nearby oriented cases using their closest
// points, then mix warm reflected light with the cooler ceiling pools. The
// bake is in linear space and independent of the headset and camera position.
function bake({ g, colour, lit, solid }, spindle) {
  const { position, normal } = g.attributes
  const rgb = new Uint16Array(4 * position.count)
  const p = new T.Vector3(),
    n = new T.Vector3()
  g.computeBoundingSphere()
  const { center, radius } = g.boundingSphere
  const nearby = solids.filter((o) => o !== solid && center.distanceTo(o.centre) < radius + 1.38 + max(o.w, o.h, o.d))
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    n.fromBufferAttribute(normal, i)
    const { x, y, z } = p
    let r = 1,
      b = 1,
      l = 1,
      gloss = 0
    if (!lit && !spindle) {
      let shade = 0
      for (const o of nearby) {
        const dx = o.centre.x - x,
          dz = o.centre.z - z
        const u = dx * o.cs - dz * o.sn,
          v = dx * o.sn + dz * o.cs
        const du = u - min(o.w, max(-o.w, u)),
          dv = v - min(o.d, max(-o.d, v))
        const dy = o.centre.y - y,
          yy = dy - min(o.h, max(-o.h, dy))
        const length = hypot(du, dv, yy)
        if (length > 1.2) continue
        const facing = (du * o.cs + dv * o.sn) * n.x + yy * n.y + (dv * o.cs - du * o.sn) * n.z
        if (facing < -0.001) continue
        const range = min(0.41, 1.7 * min(o.w + o.h, o.d + o.h, o.w + o.d))
        shade += max(0, 0.48 + (0.42 * facing) / (length + 0.003)) * exp(-length / range)
      }
      const ao = 0.18 + 0.82 * exp(-shade * 1.6)
      const pool = 0.5 + 0.25 * cos((x - 0.305) * 3.43) + 0.25 * cos(z * 3.43)
      const wall = y > 2.8 && n.y < -0.8
      const warm = exp(-((x + 1.72) ** 2 * 0.37 + (z + 3.4) ** 2 * 0.15))
      const side = abs(n.x)
      const direction = wall ? 0.84 : 0.69 + 0.28 * n.y + 0.14 * n.z - 0.21 * side - 0.075 * n.x
      const bounce = 0.72 + 0.32 * min(max(y, 0), 1.59)
      l = ao * direction * (0.64 + 0.49 * pool) * bounce
      if (z < -22.96 && y < 4.25) {
        l = max(0.08, 0.72 + 0.44 * (y - 3.1) + 0.11 * sin(x * 5)) * ao
        r = 1.97
        b = 0.44
      }
      if (y < 1.16 && y > 0.14 && abs(x) > 0.5 && z < -1.91 && z > -5.93) {
        l *= 1.28 * min(1, 0.52 + abs(0.948 - y) * 3.9)
      }
      if (z >= -22.96) r = 0.94 + 0.33 * warm + 0.07 * side
      if (z >= -22.96) b = 1.12 - 0.23 * warm + 0.085 * side
      if (y < 0.01 && n.y > 0.9) {
        const reflection = (0.5 + 0.5 * cos(3.43 * (x - 0.305))) ** 5 * (0.5 + 0.5 * cos(3.43 * z)) ** 2
        l = ao * (0.63 + 0.49 * pool)
        gloss = 0.117 * reflection * ao
      } else if (n.z > 0.9 && y > 1.15 && y < 1.7 && z < -1.91 && z > -5.93) {
        gloss = 0.018 * max(0, cos(x * 9 + y * 4)) ** 3
      }
    } else if (spindle) l = 0.84 + 0.24 * n.y + 0.69 * y
    else if (y > 3.3 && z > -6) {
      // Cold diffuser, warmer edges. Avoid uniformly white holes in the ceiling.
      l = 0.962 + 0.037 * cos(2.1 * x - z)
      b = 0.984
    }
    // A little cool air between successive banks, baked in linear light.
    const haze = spindle ? 0 : min(0.18, max(0, -z - 3) * 0.007)
    const write = (f) => Math.round(min(1, max(0, (f * l + gloss) * (1 - haze) + 0.52 * haze)) * 65535)
    rgb.set([write(colour.r * r), write(colour.g), write(colour.b * b), 65535], i * 4)
  }
  g.deleteAttribute('normal')
  g.setAttribute('color', new T.BufferAttribute(rgb, 4, true))
  return g
}
// Leave out what only shows from outside the building: the backs of its walls, and of what hangs on the front one.
// Whoever turns or moves the view through a wall then looks into the room from there, and not at the wall.
function inside(g) {
  const { position, normal } = g.attributes
  const p = new T.Vector3(),
    n = new T.Vector3()
  const kept = []
  for (let i = 0; i < g.index.count; i += 3) {
    const corners = [i, i + 1, i + 2].map((at) => g.index.getX(at))
    p.fromBufferAttribute(position, corners[0])
    n.fromBufferAttribute(normal, corners[0])
    const outer =
      (p.z > 3.44 && n.z > 0.9) ||
      (p.z < -25.6 && n.z < -0.9) ||
      (abs(p.x) > 11 && p.x * n.x > 0) ||
      (p.y > roof + 0.1 && n.y > 0.9) ||
      (p.y < -0.08 && n.y < -0.9)
    if (!outer) kept.push(...corners)
  }
  g.setIndex(kept)
  return g
}
function batch(target, parts, name, spindle) {
  const geometry = mergeGeometries(parts.map((item) => bake(spindle ? item : { ...item, g: inside(item.g) }, spindle)))
  const mesh = new T.Mesh(geometry, finish)
  mesh.name = name
  target.add(mesh)
  if (!spindle)
    console.log(geometry.attributes.position.count, 'vertices,', geometry.index.count / 3, 'static triangles')
}
for (const { rotor, parts } of axes) batch(rotor, parts, 'Flange' + rotor.name.slice(5), true)
batch(room, fixed, 'Bay07', false)
const glass = new T.Mesh(
  mergeGeometries(panes),
  new T.MeshBasicMaterial({
    name: 'Bay_Glass',
    transparent: true,
    depthWrite: false,
    vertexColors: true
  })
)
glass.name = 'Glazing'
room.add(glass)
const data = await new GLTFExporter().parseAsync(room, { binary: true })
console.log('Bay 07', data.byteLength, 'bytes')
await writeFile(new URL('../../assets/environments/bay07-02.glb', import.meta.url), new Uint8Array(data))
