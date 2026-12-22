import { Matrix4, Quaternion, Vector3 } from 'three'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { distance, free, inside, type Point } from '@ci-avatar/engine/walk'
import { RealFloor } from './realFloor'
import type { Stand } from './visitor'

const rect = (x: number, z: number, w: number, d: number): Point[] => [
  { x: x - w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z + d / 2 },
  { x: x - w / 2, z: z + d / 2 }
]
const up = new Vector3(0, 1, 0)

/** A pose in the room, and as a device measures it from an origin that is somewhere in that room. */
const matrixOf = ({ x, y, z, yaw }: Stand) =>
  new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(up, yaw)).setPosition(x, y, z)
class RigidTransform {
  position: { x: number; y: number; z: number }
  orientation: { x: number; y: number; z: number; w: number }
  matrix: number[]
  constructor(position = {}, orientation = {}) {
    this.position = { x: 0, y: 0, z: 0, ...position }
    this.orientation = { x: 0, y: 0, z: 0, w: 1, ...orientation }
    const { x, y, z, w } = this.orientation
    this.matrix = new Matrix4()
      .makeRotationFromQuaternion(new Quaternion(x, y, z, w))
      .setPosition(this.position.x, this.position.y, this.position.z)
      .toArray()
  }
}
const transformOf = (matrix: Matrix4) => {
  const [position, orientation] = [new Vector3(), new Quaternion()]
  matrix.decompose(position, orientation, new Vector3())
  const { x, y, z, w } = orientation
  return new RigidTransform({ x: position.x, y: position.y, z: position.z }, { x, y, z, w })
}

/**
 * A room with a floor and a table, and a device in it that measures from an origin of its own. Moving that
 * origin is what a headset does when it is recentered, or finds that it had drifted.
 */
class Device {
  origin: Stand
  head: Stand = { x: 0.4, y: 1.6, z: 1, yaw: 0 }
  planes = true
  anchors = true
  now = 0
  private anchored: { matrix: Matrix4; space: object }[] = []
  readonly space = {} as XRReferenceSpace
  constructor(origin: Stand) {
    this.origin = origin
  }
  private measure(matrix: Matrix4) {
    return transformOf(matrixOf(this.origin).invert().multiply(matrix))
  }
  get frame(): XRFrame {
    const surfaces = [
      { label: 'floor', y: 0, points: rect(0, 0, 6, 6) },
      { label: 'table', y: 0.74, points: rect(1.2, -1, 1.2, 0.8) }
    ]
    return {
      session: {},
      detectedPlanes: new Set(
        this.planes
          ? surfaces.map(({ label, y, points }) => ({
              semanticLabel: label,
              orientation: 'horizontal',
              planeSpace: { matrix: new Matrix4().setPosition(0, y, 0) },
              polygon: points.map((p) => ({ ...p, y: 0 }))
            }))
          : []
      ),
      getPose: (space: { matrix?: Matrix4 }) => space.matrix && { transform: this.measure(space.matrix) },
      createAnchor: this.anchors
        ? async (transform: RigidTransform) => {
            const matrix = matrixOf(this.origin).multiply(new Matrix4().fromArray(transform.matrix))
            const anchor = { matrix, space: { matrix } }
            this.anchored.push(anchor)
            return { anchorSpace: anchor.space, delete: () => this.anchored.splice(0, 1) }
          }
        : undefined
    } as unknown as XRFrame
  }
  get pose(): XRViewerPose {
    // Eyes look along -Z, so a head whose yaw is nothing looks the other way from +Z.
    const head = matrixOf({ ...this.head, yaw: this.head.yaw + Math.PI })
    return { transform: this.measure(head), views: [] } as unknown as XRViewerPose
  }
  run(floor: RealFloor, seconds = 0.5, hit?: number) {
    for (let i = 0; i < seconds * 60; i++) {
      this.now += 1000 / 60
      floor.update(this.frame, this.space, this.pose, this.now, hit)
    }
  }
  /** Where something in the scene is in the real room, going by the origin the scene has now. */
  really(floor: RealFloor, at: Point): Point {
    const scene = new Vector3(at.x, 0, at.z).applyMatrix4(matrixOf(floor.origin).invert())
    const { x, y, z } = scene.applyMatrix4(matrixOf(this.origin))
    expect(Math.abs(y)).toBeLessThan(0.02)
    return { x, z }
  }
}
beforeEach(() => vi.stubGlobal('XRRigidTransform', RigidTransform))
afterEach(() => vi.unstubAllGlobals())

describe('the visitor’s floor', () => {
  test('is at height zero in the scene, wherever the device puts it', () => {
    for (const y of [-0.35, 0, 0.06, 1.3]) {
      const device = new Device({ x: 0, y, z: 0, yaw: 0 })
      const floor = new RealFloor()
      device.run(floor)
      expect(floor.found).toBe(true)
      expect(floor.origin.y).toBeCloseTo(y)
      expect(floor.eyes?.y).toBeCloseTo(1.6)
      const table = floor.surfaces.find(({ label }) => label === 'table')!
      expect(table.points[0].y).toBeCloseTo(0.74)
      expect(free({ x: 1.2, z: -1 }, floor.area)).toBe(false)
      expect(free({ x: -1, z: -1 }, floor.area)).toBe(true)
    }
  })

  test('is found by hits when the device reports no surfaces', () => {
    const device = new Device({ x: 0, y: 1.3, z: 0, yaw: 0 })
    device.planes = false
    const floor = new RealFloor()
    device.run(floor, 1)
    expect(floor.found).toBe(false)
    device.run(floor, 1, -1.3)
    expect(floor.found).toBe(true)
    expect(floor.eyes?.y).toBeCloseTo(1.6)
  })
})

describe('an avatar in the room', () => {
  const spot = { x: -1.1, z: -0.8, yaw: 0.6 }
  const recentered: Stand = { x: 0.9, y: 0.05, z: -0.7, yaw: 1.9 }

  test('stays on its spot when the device is recentered, by its anchor', async () => {
    const device = new Device({ x: 0, y: 0, z: 0, yaw: 0 })
    const floor = new RealFloor()
    device.run(floor)
    floor.pin(device.frame, device.space, spot)
    await Promise.resolve()
    const before = device.really(floor, spot)
    // The headset was taken off meanwhile, and put on somewhere else.
    device.origin = recentered
    device.head = { x: -0.5, y: 1.5, z: 0.4, yaw: 2 }
    floor.reset()
    device.run(floor, 1.5)
    expect(distance(device.really(floor, spot), before)).toBeLessThan(0.01)
    // And its furniture is where it was.
    expect(inside({ x: 1.2, z: -1 }, floor.area.objects[0])).toBe(true)
    expect(floor.eyes).toMatchObject({ x: expect.closeTo(-0.5, 1), z: expect.closeTo(0.4, 1) })
  })

  test('stays there without anchors too, because the visitor has not moved', () => {
    const device = new Device({ x: 0, y: 0, z: 0, yaw: 0 })
    device.anchors = false
    const floor = new RealFloor()
    device.run(floor)
    floor.pin(device.frame, device.space, spot)
    const before = device.really(floor, spot)
    device.origin = recentered
    floor.reset()
    device.run(floor, 1)
    expect(distance(device.really(floor, spot), before)).toBeLessThan(0.01)
  })

  test('stays there when the device says how it moved', () => {
    const device = new Device({ x: 0.2, y: 0, z: 0, yaw: 0.3 })
    device.anchors = false
    const floor = new RealFloor()
    device.run(floor)
    const before = device.really(floor, spot)
    const moved = transformOf(matrixOf(device.origin).invert().multiply(matrixOf(recentered)))
    device.origin = recentered
    device.head = { x: 1, y: 1.5, z: 2, yaw: 0 }
    floor.reset(moved as unknown as XRRigidTransform)
    device.run(floor, 1)
    expect(distance(device.really(floor, spot), before)).toBeLessThan(0.01)
  })

  test('is led back gently from a small drift', async () => {
    const device = new Device({ x: 0, y: 0, z: 0, yaw: 0 })
    const floor = new RealFloor()
    device.run(floor)
    floor.pin(device.frame, device.space, spot)
    await Promise.resolve()
    const before = device.really(floor, spot)
    device.origin = { x: 0.06, y: 0.01, z: -0.05, yaw: 0.02 }
    device.run(floor, 1 / 60)
    expect(distance(device.really(floor, spot), before)).toBeGreaterThan(0.03)
    device.run(floor, 1)
    expect(distance(device.really(floor, spot), before)).toBeLessThan(0.005)
  })
})
