import { Matrix4, Vector3 } from 'three'
import { distance, inside, type Area, type Point } from './navigation'

export function corners(points: Point[]) {
  if (points.length !== 4) return false
  const signs = points.map((p, i) => {
    const b = points[(i + 1) % 4],
      c = points[(i + 2) % 4]
    return (b.x - p.x) * (c.z - p.z) - (b.z - p.z) * (c.x - p.x)
  })
  return (
    (signs.every((s) => s > 1) || signs.every((s) => s < -1)) &&
    points.every((p, i) => distance(p, points[(i + 1) % 4]) <= 10)
  )
}

// Normalized screen coordinates, optical-axis depth in meters. Only the projected
// footprints stay in memory. Do not retain images, depth buffers or tracking poses.
export function projectDepth(view: XRView, depth: XRCPUDepthInformation, level = 0) {
  const inv = new Matrix4().fromArray(view.projectionMatrix).invert()
  const world = new Matrix4().fromArray(view.transform.matrix)
  const v = new Vector3()
  const bins = new Map<string, Point & { hits: number }>()
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 22; i++) {
      const u = (i + 0.5) / 22,
        w = (j + 0.5) / 16
      const d = depth.getDepthInMeters(u, w)
      if (!(d > 0.4 && d < 5.5)) continue
      v.set(2 * u - 1, 1 - 2 * w, 0.5).applyMatrix4(inv)
      v.multiplyScalar(-d / v.z).applyMatrix4(world)
      if (!(v.y > level + 0.16 && v.y < level + 1.85)) continue
      const x = Math.round(v.x * 4) / 4,
        z = Math.round(v.z * 4) / 4
      const key = x + ',' + z
      const hit = bins.get(key) ?? { x, z, hits: 0 }
      hit.hits++
      bins.set(key, hit)
    }
  return [...bins.values()].filter((p) => p.hits >= 2)
}

export class Room {
  manual: Point[] = []
  markers: Area['circles'] = []
  area: Area = { bounds: [], objects: [], circles: [] }
  source = 'Waiting for floor'
  depth = false
  /**
   * The floor's height in the session's own space, metres. A headset reports its floor at 0; a phone,
   * or a headset that guessed, can be out by a hand's breadth, and planes are read against this.
   */
  level = 0
  private samples = new Map<string, Point & { until: number }>()
  private last = -Infinity
  private floor?: Point[]
  private walls: Point[][] = []
  private guardian?: Point[]
  private bounded?: XRBoundedReferenceSpace
  constructor(bounded?: XRBoundedReferenceSpace) {
    this.bounded = bounded
  }
  update(frame: XRFrame, space: XRReferenceSpace, pose: XRViewerPose, now: number) {
    if (now - this.last < 250) return
    this.last = now
    const viewer = pose.transform.position
    if (this.bounded) {
      const boundary = frame.getPose(this.bounded, space)
      if (boundary && this.bounded.boundsGeometry?.length >= 3) {
        const mat = new Matrix4().fromArray(boundary.transform.matrix)
        this.guardian = this.bounded.boundsGeometry.map((p) => new Vector3(p.x, p.y, p.z).applyMatrix4(mat))
      }
    }
    const floors: Point[][] = [],
      walls: Point[][] = []
    const detected = frame.detectedPlanes
    if (detected?.size) {
      for (const plane of detected) {
        const p = frame.getPose(plane.planeSpace, space)
        if (!p || plane.polygon.length < 3) continue
        const mat = new Matrix4().fromArray(p.transform.matrix)
        const points = plane.polygon.map((v) => new Vector3(v.x, v.y, v.z).applyMatrix4(mat))
        const low = Math.min(...points.map((p) => p.y)),
          high = Math.max(...points.map((p) => p.y))
        if (
          plane.orientation !== 'vertical' &&
          high - low < 0.08 &&
          Math.abs(high - this.level) < 0.12 &&
          Math.abs(low - this.level) < 0.12
        ) {
          if (inside(viewer, points)) floors.push(points)
        } else if (low < this.level + 1.9 && high > this.level + 0.13) walls.push(points)
      }
      // Keep the last known room if a scan temporarily stops reporting planes.
      if (floors.length) this.floor = floors[0]
      if (walls.length) this.walls = walls
    }
    this.depth = false
    try {
      if (pose.views.length && frame.session.depthUsage === 'cpu-optimized') {
        const depth = frame.getDepthInformation(pose.views[0])
        if (depth) {
          for (const p of projectDepth(pose.views[0], depth, this.level)) {
            if (distance(viewer, p) > 0.68)
              this.samples.set(p.x + ',' + p.z, { x: p.x, z: p.z, until: now + 3500 })
          }
          this.depth = true
        }
      }
    } catch {
      /* Optional depth may be unavailable for individual frames. */
    }
    for (const [key, p] of this.samples) if (now > p.until) this.samples.delete(key)
    const bounds = [this.floor, this.guardian, this.manual.length === 4 ? this.manual : undefined].filter(
      (x): x is Point[] => !!x
    )
    this.source = this.floor
      ? 'Room floor'
      : this.guardian
        ? 'Play area'
        : bounds.length
          ? 'Marked floor'
          : 'Mark four corners'
    if (this.depth) this.source += ' + depth'
    this.area = {
      bounds,
      objects: this.walls,
      circles: [
        ...this.markers,
        ...Array.from(this.samples.values(), (p) => ({ x: p.x, z: p.z, radius: 0.19 }))
      ]
    }
  }
}
