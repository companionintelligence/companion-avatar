import * as T from 'three'
import type { Area } from './navigation'
export function rectangle(x: number, z: number, w: number, d: number) {
  return [
    { x: x - w / 2, z: z - d / 2 },
    { x: x + w / 2, z: z - d / 2 },
    { x: x + w / 2, z: z + d / 2 },
    { x: x - w / 2, z: z + d / 2 }
  ]
}
export const demoArea: Area = {
  bounds: [rectangle(0, 0, 8.6, 6.8)],
  objects: [rectangle(0, 0, 1.88, 1.06)],
  circles: []
}

export function shadow(soft = false) {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 64)
  g.addColorStop(0, soft ? '#182b24a2' : '#141715b8')
  g.addColorStop(0.55, '#1d1b1639')
  g.addColorStop(1, '#14171500')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  // As for the controls, keep the contact shadow independent of the
  // accelerated canvas backing store across the switch to XR.
  const pixels = new Uint8Array(ctx.getImageData(0, 0, 128, 128).data)
  const map = new T.DataTexture(pixels, 128, 128)
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  const mesh = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

// A small courtyard for learning the controls without a headset. Static props are instanced.
export function courtyard() {
  const g = new T.Group()
  const cubes = new T.BoxGeometry(),
    round = new T.SphereGeometry(1, 16, 12),
    pot = new T.CylinderGeometry(1, 0.85, 1, 24)
  const temp = new T.Object3D()
  const batches = new Map<T.BufferGeometry, { m: T.Matrix4; c: T.Color }[]>()
  let seed = 73
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function put(
    geometry: T.BufferGeometry,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    tilt = 0,
    yaw = 0,
    lean = 0
  ) {
    temp.position.set(x, y, z)
    temp.rotation.set(tilt, yaw, lean)
    temp.scale.set(w, h, d)
    temp.updateMatrix()
    if (!batches.has(geometry)) batches.set(geometry, [])
    batches.get(geometry)!.push({ m: temp.matrix.clone(), c: new T.Color(color) })
  }
  const box = (color: string, x: number, y: number, z: number, w: number, h: number, d: number) =>
    put(cubes, color, x, y, z, w, h, d)
  function shade(x: number, z: number, w: number, d: number) {
    const a = shadow(true)
    a.position.set(x, 0.006, z)
    a.scale.set(w, d, 1)
    g.add(a)
  }
  const tiles = ['#cbc3ac', '#cec6b2', '#cbc4b1', '#d3ccb8']
  box('#8f8979', 0, -0.074, 0, 14, 0.08, 13)
  for (let i = -7; i <= 7; i++)
    for (let j = -6; j <= 6; j++)
      box(tiles[Math.floor(rand() * 4)], i * 0.94, -0.032, j * 0.94, 0.933, 0.064, 0.933)
  for (const sign of [-1, 1]) {
    box('#e2d8bc', sign * 5.12, 0.24, 0, 1.25, 0.48, 10)
    box('#445547', sign * 5.12, 0.48, 0, 1.18, 0.02, 10)
    for (let k = 0; k < 38; k++)
      put(
        round,
        ['#607755', '#91a366', '#455f4d'][k % 3],
        sign * (4.88 + rand() * 0.55),
        0.56,
        -4.8 + rand() * 9.6,
        0.32,
        0.16 + rand() * 0.51,
        0.46
      )
    for (let t = 0; t < 4; t++) {
      const x = sign * (5.03 + rand() * 0.35),
        z = t * 2.5 - 4.2
      put(pot, '#78563b', x, 1.76, z, 0.075, 2.75, 0.077)
      for (let i = 0; i < 14; i++)
        put(
          round,
          ['#425d50', '#74905f', '#8b9c56'][i % 3],
          x + rand() * 1.95 - 0.94,
          3.12 + rand() * 1.6,
          z + rand() * 1.85 - 0.94,
          0.9,
          0.53,
          0.78
        )
    }
    for (let k = 0; k < 10; k++) {
      const x = sign * (2.76 + k * 0.28)
      box('#a44c2e', x, 1.65, -4.65, 0.15, 3.3, 0.28)
    }
    box('#e4ceb0', sign * 3.97, 3.26, -4.4, 3.08, 0.27, 1.14)
    box('#f0d8ad', sign * 4.35, 1.55, -3.93, 0.24, 3.1, 0.26)
    shade(sign * 4.12, -3.92, 3, 2.1)
  }
  box('#a7a594', 0, 0.335, -4.49, 12, 0.67, 0.36)
  box('#fff1ce', 0, 0.7, -4.49, 12, 0.065, 0.42)
  for (let i = 0; i < 28; i++) {
    const x = -22 + 1.72 * i
    put(round, i % 2 ? '#649995' : '#73a59b', x, -1.9, -16 - rand() * 4, 4, 2.8 + rand() * 3, 3)
  }
  box('#69a3ae', 0, -0.45, -12, 25, 0.01, 16)
  // Terracotta planter and timber edging match the blocked footprint.
  shade(0, 0, 3.32, 2.0)
  box('#643825', 0, 0.07, 0, 1.76, 0.14, 0.93)
  box('#b65337', 0, 0.28, 0, 1.8, 0.39, 0.98)
  box('#eb9062', 0, 0.48, 0, 1.88, 0.075, 1.06)
  box('#4f4030', 0, 0.526, 0, 1.64, 0.025, 0.82)
  for (let i = 0; i < 72; i++) {
    const x = (rand() - 0.5) * 1.5,
      z = (rand() - 0.5) * 0.65
    put(
      round,
      ['#33574a', '#6b8246', '#99a15b', '#406650'][i % 4],
      x,
      0.62,
      z,
      0.052,
      0.08 + rand() * 0.26,
      0.1,
      (rand() - 0.5) * 1.35,
      rand() * 4,
      (rand() - 0.5) * 1.55
    )
  }
  for (let i = 0; i < 16; i++) {
    const x = (rand() - 0.5) * 1.48,
      z = (rand() - 0.5) * 0.61
    put(round, '#f8ab38', x, 0.73 + rand() * 0.14, z, 0.04, 0.05, 0.05)
  }
  for (const [geometry, items] of batches) {
    const m = new T.InstancedMesh(geometry, new T.MeshStandardMaterial({ roughness: 0.83 }), items.length)
    items.forEach(({ m: mat, c }, i) => {
      m.setMatrixAt(i, mat)
      m.setColorAt(i, c)
    })
    m.castShadow = true
    m.receiveShadow = true
    g.add(m)
  }
  return g
}
