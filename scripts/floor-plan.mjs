/**
 * What stands on a room's floor, read from its model, as a map and as the obstacles a scene plan needs.
 *
 *   node scripts/floor-plan.mjs assets/environments/bay07-02.glb --turn -0.185
 *
 * Everything between ankle height and head height counts. Two shapes closer than a body can pass
 * are joined, because a gap nobody fits through is not floor.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const require = createRequire(new URL('../packages/core/package.json', import.meta.url))
const from = (path) => import(pathToFileURL(require.resolve(path)).href)
const CELL = 0.05

/** Convex outline of a set of points, counter-clockwise seen from above. */
export function hull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const half = (list) => {
    const out = []
    for (const p of list) {
      while (out.length > 1 && turn(out.at(-2), out.at(-1), p) <= 0) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(sorted), ...half(sorted.reverse())]
}

/** Drop the corners that change the outline least, until few are left. */
export function simplify(outline, most = 8, slack = 0.04) {
  const area = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2
  const points = [...outline]
  while (points.length > 4) {
    let best = 0
    let least = Infinity
    points.forEach((p, i) => {
      const cut = area(points.at(i - 1), p, points[(i + 1) % points.length])
      if (cut < least) [least, best] = [cut, i]
    })
    if (points.length <= most && least > slack * slack) break
    points.splice(best, 1)
  }
  return points
}

/** The occupied cells of a room, from every triangle that crosses the height a body takes up. */
export async function occupied(scene, { low = 0.06, high = 1.75, skip = () => false } = {}) {
  const THREE = await from('three')
  const cells = new Set()
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  scene.updateMatrixWorld(true)
  scene.traverse((mesh) => {
    if (!mesh.isMesh || skip(mesh)) return
    const { position } = mesh.geometry.attributes
    const { index } = mesh.geometry
    const count = index ? index.count : position.count
    for (let i = 0; i < count; i += 3) {
      const corners = [a, b, c].map((v, k) =>
        v.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld)
      )
      const ys = corners.map((v) => v.y)
      if (Math.max(...ys) < low || Math.min(...ys) > high) continue
      // Sampled finely enough that no cell under the triangle is missed.
      const reach = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
      const steps = Math.min(400, Math.max(1, Math.ceil(reach / (CELL * 0.6))))
      for (let u = 0; u <= steps; u++)
        for (let v = 0; v <= steps - u; v++) {
          const [s, t] = [u / steps, v / steps]
          const y = a.y + (b.y - a.y) * s + (c.y - a.y) * t
          if (y < low || y > high) continue
          const x = a.x + (b.x - a.x) * s + (c.x - a.x) * t
          const z = a.z + (b.z - a.z) * s + (c.z - a.z) * t
          cells.add(`${Math.round(x / CELL)},${Math.round(z / CELL)}`)
        }
    }
  })
  return cells
}

/** Groups of cells that touch, or that stand closer together than `gap`. */
export function groups(cells, gap = 0.3) {
  const reach = Math.ceil(gap / CELL)
  const left = new Set(cells)
  const found = []
  while (left.size) {
    const [first] = left
    left.delete(first)
    const group = [first]
    for (let i = 0; i < group.length; i++) {
      const [x, z] = group[i].split(',').map(Number)
      for (let dx = -reach; dx <= reach; dx++)
        for (let dz = -reach; dz <= reach; dz++) {
          const key = `${x + dx},${z + dz}`
          if (left.delete(key)) group.push(key)
        }
    }
    found.push(group.map((key) => key.split(',').map((n) => Number(n) * CELL)))
  }
  return found.sort((a, b) => b.length - a.length)
}

export async function loadRoom(file, turn = 0) {
  const { Group } = await from('three')
  const { GLTFLoader } = await from('three/examples/jsm/loaders/GLTFLoader.js')
  const { MeshoptDecoder } = await from('three/examples/jsm/libs/meshopt_decoder.module.js')
  const bytes = readFileSync(file)
  // Node has no images, and a floor plan needs none.
  const size = bytes.readUInt32LE(12)
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + size))
  json.materials = (json.materials ?? []).map(({ name }) => ({ name }))
  for (const key of ['textures', 'images', 'samplers']) delete json[key]
  let text = JSON.stringify(json)
  while (Buffer.byteLength(text) % 4) text += ' '
  const head = Buffer.alloc(20)
  const rest = bytes.subarray(20 + size)
  head.write('glTF', 0)
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(20 + Buffer.byteLength(text) + rest.length, 8)
  head.writeUInt32LE(Buffer.byteLength(text), 12)
  head.writeUInt32LE(0x4e4f534a, 16)
  const whole = Uint8Array.from(Buffer.concat([head, Buffer.from(text), rest]))
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(whole.buffer, '')
  const room = new Group()
  room.add(scene)
  scene.rotation.y = turn
  return room
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  globalThis.self ??= globalThis
  const [file] = process.argv.slice(2)
  const option = (name, fallback) => {
    const at = process.argv.indexOf(`--${name}`)
    return at > 0 ? Number(process.argv[at + 1]) : fallback
  }
  const room = await loadRoom(file, option('turn', 0))
  const cells = await occupied(room, { low: option('low', 0.06), high: option('high', 1.75) })
  const reach = option('reach', 5)
  for (let z = -reach; z <= reach; z += 0.2) {
    let row = z.toFixed(1).padStart(5) + ' '
    for (let x = -reach; x <= reach; x += 0.1) {
      const hit = [0, 1].some((i) =>
        [0, 1, 2, 3].some((k) => cells.has(`${Math.round(x / CELL) + i},${Math.round(z / CELL) + k}`))
      )
      row += hit
        ? '#'
        : Math.abs(x) < 0.05 && Math.abs(z) < 0.1
          ? 'A'
          : Math.abs(x) < 0.05 && Math.abs(z - 1.8) < 0.1
            ? 'V'
            : '.'
    }
    console.log(row)
  }
  for (const group of groups(cells, option('gap', 0.3))) {
    if (group.length < 3) continue
    const outline = simplify(hull(group)).map(([x, z]) => `[${x.toFixed(2)}, ${z.toFixed(2)}]`)
    console.log(String(group.length).padStart(6), outline.join(' '))
  }
}
