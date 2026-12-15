// Rebuild with node packages/core/retrofutura.mjs. Metres, +Y up, operator at the origin.
// Each draw batch shares a finish. Independent tape reels keep their local spin axes.
import * as T from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { writeFile } from 'node:fs/promises'
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer()
    this.onloadend()
  }
}
const room = new T.Scene()
const cream = 'e2d3ab',
  enamel = '8aa8a1',
  ink = '182c32',
  rust = 'b63b19',
  teal = '246166',
  orange = 'f27624',
  sun = 'ffc551',
  paper = 'fff3d2',
  dark = '302522'
const batches = new Map()
const finishes = new Map()
const pi = Math.PI
function part(g, color, x, y, z, rx = 0, rz = 0) {
  const lit = color[0] === '!'
  const hex = color.replace('!', '')
  g.rotateX(rx).rotateZ(rz).translate(x, y, z)
  if (g.index) g = g.toNonIndexed()
  g.deleteAttribute('uv')
  if (!finishes.has(color))
    finishes.set(
      color,
      new T.MeshStandardMaterial({
        name: 'Bay_' + hex + (lit ? '_light' : ''),
        color: '#' + hex,
        roughness: 0.68,
        emissive: lit ? '#' + hex : 0,
        emissiveIntensity: lit ? 0.85 : 0
      })
    )
  if (!batches.has(color)) batches.set(color, [])
  batches.get(color).push(g)
}
function box(x, y, z, w, h, d, c, r = 0, rx = 0, rz = 0) {
  part(r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d), c, x, y, z, rx, rz)
}
function cylinder(x, y, z, r, d, c, n = 28) {
  part(new T.CylinderGeometry(r, r, d, n), c, x, y, z, pi / 2)
}
function collect(name, x = 0, y = 0, z = 0, angle = 0) {
  const group = new T.Group()
  group.name = name
  group.position.set(x, y, z)
  group.rotation.y = angle
  for (const [color, geos] of batches) {
    const mesh = new T.Mesh(mergeGeometries(geos), finishes.get(color))
    mesh.name = name + '_' + mesh.material.name
    group.add(mesh)
  }
  batches.clear()
  return group
}
function merge(group) {
  group.updateMatrix()
  for (const mesh of group.children) {
    const color = [...finishes.entries()].find(([, m]) => m === mesh.material)[0]
    if (!batches.has(color)) batches.set(color, [])
    batches.get(color).push(mesh.geometry.applyMatrix4(group.matrix))
  }
}
const glyphs = {
  B: 'caeac',
  A: '4aeaa',
  Y: 'aa444',
  0: 'eaaae',
  7: 'e2444',
  1: '4c44e',
  2: 'e2e8e',
  3: 'e2e2e',
  4: 'aae22',
  5: 'e8e2e',
  6: 'e8eae',
  8: 'eaeae',
  9: 'eae2e',
  R: 'caeca',
  U: 'aaaae',
  N: 'aaaaa',
  I: 'e444e',
  T: 'e4444'
}
function label(s, x, y, z, k, c) {
  for (let i = 0; i < s.length; i++) {
    if (s[i] === ' ') continue
    for (let j = 0; j < 5; j++)
      for (let b = 0; b < 3; b++)
        if (parseInt(glyphs[s[i]][j], 16) & (8 >> b))
          box(x + (i * 4 + b - s.length * 2 + 1) * k, y + (2 - j) * k, z, k * 0.95, k * 0.95, 0.004, c)
  }
}
// Tape transports: two striped reels, dark vacuum columns, status lamps, kickplate.
const modules = []
const reels = []
for (const side of [-1, 1])
  for (let i = 0; i < 3; i++) {
    const x = side * (0.91 + i * 0.99),
      z = -1.33 + i * 0.12,
      a = -side * (0.1 + i * 0.07)
    box(0, 1, 0, 0.96, 2, 0.58, ink, 0.028)
    box(0, 1.06, 0.02, 0.935, 1.91, 0.6, i === 1 ? enamel : cream, 0.035)
    box(0, 1.87, 0.322, 0.914, 0.203, 0.055, i === 1 ? teal : rust, 0.014)
    label('0' + (side === -1 ? 3 - i : 4 + i), -0.312, 1.87, 0.354, 0.023, paper)
    for (let j = 0; j < 6; j++) box(0.119 + 0.047 * j, 1.877, 0.356, 0.032, 0.047, 0.018, j % 3 === 0 ? '!' + sun : ink)
    box(0, 1.23, 0.34, 0.86, 0.984, 0.065, ink, 0.027)
    box(0, 0.986, 0.374, 0.69, 0.304, 0.016, teal)
    for (const t of [-1, 1]) {
      box(t * 0.193, 0.988, 0.39, 0.215, 0.255, 0.02, ink)
      box(t * 0.19, 1.02, 0.404, 0.029, 0.185, 0.006, cream)
      box(t * 0.19, 1.058, 0.41, 0.045, 0.022, 0.006, '!' + orange)
      cylinder(t * 0.21, 1.442, 0.376, 0.202, 0.035, dark)
      cylinder(t * 0.21, 1.442, 0.398, 0.184, 0.014, i === 1 ? orange : enamel)
      cylinder(t * 0.21, 1.442, 0.411, 0.135, 0.018, dark)
      const pos = new T.Vector3(t * 0.21, 1.442, 0.43).applyAxisAngle(new T.Vector3(0, 1, 0), a)
      reels.push([pos.x + x, pos.y, pos.z + z, a])
      cylinder(t * 0.338, 1.188, 0.397, 0.026, 0.032, cream, 12)
    }
    box(0, 0.622, 0.339, 0.87, 0.127, 0.065, teal)
    for (let j = 0; j < 12; j++)
      box(
        -0.372 + j * 0.067,
        0.625,
        0.385,
        0.047,
        0.049,
        0.03,
        j === i + 3 || j === 10 ? '!' + sun : j < 8 ? cream : rust
      )
    for (let j = 0; j < 7; j++) box(0, 0.2 + j * 0.044, 0.332, 0.73, 0.016, 0.018, ink)
    modules.push(collect('Frame', x, 0, z, a))
  }
for (const [i, [x, y, z, a]] of reels.entries()) {
  cylinder(0, 0, 0, 0.062, 0.025, cream, 18)
  cylinder(0, 0, 0.018, 0.029, 0.018, rust, 12)
  for (let j = 0; j < 3; j++) {
    const r = (j * 2 * pi) / 3 + i * 0.65
    box(Math.cos(r) * 0.115, Math.sin(r) * 0.115, 0, 0.124, 0.045, 0.012, cream, 0, 0, r)
  }
  const rotor = collect('Rotor' + i)
  // One mesh per animated part so the browser and game engines rotate the same pivots.
  const mount = new T.Group()
  mount.position.set(x, y, z)
  mount.rotation.y = a
  mount.name = 'Axle' + i
  mount.add(rotor)
  room.add(mount)
}
// Sloping operator consoles with green phosphor traces and piano keys.
for (const side of [-1, 1]) {
  box(0, 0.425, 0, 1.075, 0.81, 0.619, teal, 0.04)
  box(0, 0.12, 0, 1.11, 0.115, 0.64, ink)
  box(0, 0.799, 0.065, 1.23, 0.097, 0.93, cream, 0.03)
  box(0, 0.851, 0.124, 1.176, 0.022, 0.753, dark)
  box(0, 1.03, -0.141, 1.12, 0.424, 0.355, cream, 0.045)
  box(-0.21, 1.051, 0.052, 0.562, 0.334, 0.07, ink, 0.034)
  box(-0.21, 1.05, 0.094, 0.5, 0.276, 0.03, '0c4540', 0.014)
  for (let j = 0; j < 32; j++) {
    const dy = 0.062 * Math.sin(j * 0.54 + side) * Math.cos(j * 0.24)
    box(-0.434 + 0.0144 * j, 1.05 + dy, 0.112, 0.008, 0.015 + 0.024 * Math.abs(Math.sin(j)) * 0.7, 0.005, '!92ffb5')
  }
  for (let j = 0; j < 5; j++)
    for (let k = 0; k < 5; k++)
      box(
        0.151 + j * 0.072,
        1.156 - k * 0.052,
        0.053,
        0.049,
        0.028,
        0.033,
        (j + 2 * k) % 4 === 0 ? '!' + sun : k === 3 ? orange : teal
      )
  for (let j = 0; j < 13; j++)
    for (let k = 0; k < 3; k++)
      box(-0.514 + j * 0.085, 0.884, 0.191 + k * 0.09, 0.069, 0.032, 0.064, j > 9 ? orange : k === 1 ? cream : enamel)
  modules.push(collect('Desk', side * 1.234, 0, 0.166, -side * 0.46))
}
box(0, -0.095, -0.35, 7.5, 0.18, 5.7, dark, 0.05)
for (let i = -5; i <= 5; i++)
  for (let j = -4; j < 4; j++) box(i * 0.67, 0, j * 0.67, 0.663, 0.011, 0.663, (i + j) % 2 === 0 ? '8e7e6d' : '978c7b')
box(0, 1.56, -2.23, 7.45, 3.14, 0.16, teal)
for (let i = -14; i <= 14; i++) box(i * 0.25, 1.55, -2.13, 0.013, 3.1, 0.022, ink)
for (const [i, c] of [rust, orange, sun, cream].entries()) box(0, 2.048 + i * 0.074, -2.087, 7.38, 0.074, 0.04, c)
box(0, 2.33, -2.025, 1.43, 0.346, 0.09, ink, 0.042)
label('BAY 07', 0, 2.33, -1.972, 0.044, '!' + paper)
box(0, 3.132, -0.36, 7.5, 0.12, 5.8, ink)
for (let j = -2; j <= 2; j++)
  for (const side of [-1, 1]) {
    box(side * 1.664, 3.043, j * 0.92, 3.06, 0.09, 0.35, cream)
    box(side * 1.664, 2.99, j * 0.92, 2.94, 0.04, 0.251, '!' + paper)
  }
for (const s of [-1, 1]) {
  box(s * 3.66, 1.49, -0.31, 0.16, 3.1, 4.5, teal)
  box(s * 3.54, 1.39, -0.32, 0.14, 2.78, 4.44, cream)
  for (let j = -3; j <= 2; j++) box(s * 3.435, 1.49, j * 0.62, 0.095, 3, 0.065, rust)
  for (const [j, c] of [rust, orange, sun].entries()) box(s * 3.39, 1.55 + j * 0.125, -0.35, 0.049, 0.12, 4.32, c)
}
for (const m of modules) merge(m)
const structure = collect('Bay07')
// Warm overhead pools and lower cabinet occlusion baked once for mobile GPUs.
for (const piece of structure.children) {
  const geom = piece.geometry,
    pos = geom.attributes.position
  const rgb = new Float32Array(3 * pos.count)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i)
    const cone = 0.5 + 0.5 * Math.cos(3.1 * x + 0.32 * z)
    const falloff = 0.48 + 0.25 * Math.min(1, y / 1.65) + 0.25 * cone
    const underDesk = y < 0.03 && Math.abs(x) > 0.55 && z < 0.78
    const l = piece.material.name.includes('_light') ? 1 : falloff * (underDesk ? 0.53 : 1)
    rgb.set([l, l * 0.94, l * 0.87], 3 * i)
  }
  geom.setAttribute('color', new T.BufferAttribute(rgb, 3))
  piece.material.vertexColors = true
}
room.add(structure)
const data = await new GLTFExporter().parseAsync(room, { binary: true })
console.log('Bay 07', data.byteLength, 'bytes')
await writeFile(new URL('../../assets/environments/bay07.glb', import.meta.url), new Uint8Array(data))
