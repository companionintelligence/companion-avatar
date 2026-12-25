import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/** The droplets around the drop: size, place on the orbit (0..1), tilt of the orbit (radians), speed. */
const BEADS = [
  [0.085, 0.05, 0.5, 0.9],
  [0.05, 0.42, -0.35, 1.25],
  [0.035, 0.55, -0.42, 1.15],
  [0.06, 0.8, 1.2, 1.05]
]
const BEAD_SEGMENTS = 10

/**
 * A unit sphere made from a cube, `segments` squares along each edge. It has no poles, where reflections would pinch,
 * and its triangles are all about the same size.
 */
export function cubeSphere(segments: number): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(2, 2, 2, segments, segments, segments)
  const position = geometry.getAttribute('position')
  const point = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    // Even angles instead of even lengths, or the squares near the cube's corners would come out half as wide.
    point.set(Math.tan((point.x * Math.PI) / 4), Math.tan((point.y * Math.PI) / 4), Math.tan((point.z * Math.PI) / 4))
    point.normalize()
    position.setXYZ(i, point.x, point.y, point.z)
  }
  geometry.deleteAttribute('uv')
  geometry.deleteAttribute('normal')
  return geometry
}

/** The drop and its droplets in one mesh. The shader tells them apart by `aBead`, which is 0 on the drop. */
export function liquidGeometry(segments: number): THREE.BufferGeometry {
  const parts = [[0, 0, 0, 0], ...BEADS].map((bead) => {
    const part = cubeSphere(bead[0] === 0 ? segments : BEAD_SEGMENTS)
    const count = part.getAttribute('position').count
    const values = new Float32Array(count * 4)
    for (let i = 0; i < count; i++) values.set(bead, i * 4)
    part.setAttribute('aBead', new THREE.BufferAttribute(values, 4))
    return part
  })
  const all = mergeGeometries(parts)
  for (const part of parts) part.dispose()
  return all
}
