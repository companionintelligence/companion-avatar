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

describe('a floor that only hits can find', () => {
  /** The room for a device that supposes the floor to be `off` below the real one, and names no surfaces. */
  const start = (holds: 'headset' | 'phone', eye: number, off = 0) => {
    const device = new Device({ x: 0, y: -off, z: 0, yaw: 0 })
    device.planes = false
    device.head = { ...device.head, y: eye }
    const floor = new RealFloor(holds)
    /** Aim the middle of the view at something this high above the real floor. */
    const aim = (height: number, seconds: number) => device.run(floor, seconds, height + off)
    return { device, floor, aim }
  }

  test('is not the table that a headset looks at first', () => {
    const { floor, aim } = start('headset', 1.65)
    aim(0.73, 5)
    expect(floor.found).toBe(false)
    expect(floor.eyes?.y).toBeCloseTo(1.65)
    aim(0.03, 0.5)
    expect(floor.found).toBe(true)
    aim(0.73, 5)
    expect(floor.eyes?.y).toBeCloseTo(1.62, 1)
  })

  test('is the floor for a phone in low hands, after a moment', () => {
    const { floor, aim } = start('phone', 1.05, 0.55)
    aim(0, 1)
    expect(floor.found).toBe(false)
    aim(0, 3)
    expect(floor.found).toBe(true)
    expect(floor.eyes?.y).toBeCloseTo(1.05)
  })

  test('takes the avatar off a table once the phone has seen the floor', async () => {
    const { device, floor, aim } = start('phone', 1.4, 0.2)
    aim(0.45, 4)
    expect(floor.eyes?.y).toBeCloseTo(0.95)
    const spot = { x: -1.1, z: -0.8, yaw: 0.6 }
    floor.pin(device.frame, device.space, spot)
    await Promise.resolve()
    // The table again, and the visitor has gone round it.
    device.head = { ...device.head, x: -0.4 }
    aim(0.45, 1)
    expect(floor.sank).toBe(false)
    let times = 0
    for (let i = 0; i < 60; i++) {
      aim(0, 1 / 60)
      if (floor.sank) times++
      await Promise.resolve()
    }
    expect(times).toBe(1)
    expect(floor.eyes?.y).toBeCloseTo(1.4)
    // The table is no floor from now on, and the avatar is held where it was.
    aim(0.45, 5)
    expect(floor.eyes?.y).toBeCloseTo(1.4)
    device.origin = { x: 0.3, y: -0.2, z: 0.1, yaw: 0.2 }
    aim(0, 2)
    expect(distance(device.really(floor, spot), spot)).toBeLessThan(0.02)
  })

  test('is found again at the top of the stairs', () => {
    const { device, floor, aim } = start('headset', 1.6)
    aim(0, 0.5)
    device.head = { ...device.head, y: 4.2 }
    aim(2.6, 1)
    expect(floor.eyes?.y).toBeCloseTo(1.6, 1)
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
