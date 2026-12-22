import { expect, test } from 'vitest'
import { delta, distance, free, heading, type Point } from '@ci-avatar/engine/walk'
import { Placement, type Look } from './placement'

const rect = (x: number, z: number, w: number, d: number): Point[] => [
  { x: x - w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z + d / 2 },
  { x: x - w / 2, z: z + d / 2 }
]
const visitor = { x: 0, z: 0 }
const area = { bounds: [rect(0, 0, 8, 8)], objects: [rect(0, -3, 5, 1.8)], circles: [] }
/** Pointing at a spot on the floor. */
const at = (x: number, z: number): Look => ({
  found: true,
  visitor,
  area,
  surfaces: [],
  ray: { from: { x: 0, y: 1.4, z: 0 }, toward: { x, y: -1.4, z } }
})
const run = (placement: Placement, seconds: number, look: Look) => {
  for (let t = 0; t < seconds; t += 1 / 60) placement.update(1 / 60, look)
}

test('waits for a floor, but not for ever', () => {
  const quick = new Placement(2)
  run(quick, 0.5, { ...at(0, -1.6), found: false })
  expect(quick.state).toBe('looking')
  expect(quick.choose()).toBeUndefined()
  run(quick, 0.05, at(0, -1.6))
  expect(quick.state).toBe('placing')
  const slow = new Placement(2)
  run(slow, 2.2, { ...at(0, -1.6), found: false })
  expect(slow.state).toBe('placing')
})

test('puts the avatar where the visitor points, facing them, or turned from that', () => {
  const placement = new Placement(2)
  run(placement, 0.1, at(1.2, -1))
  const pose = placement.choose()!
  expect(distance(pose, { x: 1.2, z: -1 })).toBeLessThan(0.05)
  expect(delta(pose.yaw, heading(pose, visitor))).toBeCloseTo(0)
  expect(placement).toMatchObject({ state: 'here', placed: true })

  placement.again()
  placement.turn(0.8)
  run(placement, 0.1, at(-1.5, 1))
  const next = placement.choose()!
  expect(delta(heading(next, visitor), next.yaw)).toBeCloseTo(0.8)
  // The next choice starts from facing them again.
  placement.again()
  run(placement, 0.1, at(-1.5, 1))
  expect(delta(heading(next, visitor), placement.spot!.yaw)).toBeCloseTo(0)
})

test('puts nobody into the furniture, and says so only when that lasts', () => {
  const placement = new Placement(2)
  run(placement, 0.2, at(0, -3))
  expect(placement.spot?.free).toBe(false)
  expect(placement.crowded).toBe(false)
  expect(placement.choose()).toBeUndefined()
  run(placement, 0.6, at(0, -3))
  expect(placement.crowded).toBe(true)
  run(placement, 0.05, at(0, -1.4))
  expect(placement.crowded).toBe(false)
  expect(free(placement.choose()!, area)).toBe(true)
})

test('keeps the old place when the visitor thinks better of it, if there is one', () => {
  const placement = new Placement(2)
  run(placement, 0.1, at(1.2, -1))
  placement.keep()
  expect(placement.state).toBe('placing')
  placement.choose()
  placement.again()
  placement.keep()
  expect(placement.state).toBe('here')
})
