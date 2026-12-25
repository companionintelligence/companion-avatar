import { expect, it } from 'vitest'
import { presenterPose } from './presenterPose'

it('lets one arm lead at a time and releases both hands when listening', () => {
  const peak = Math.PI / (2 * 1.24)
  const first = presenterPose({}, peak, 1)
  const second = presenterPose({}, 3 * peak, 1)
  expect(first.LeftForeArm.x).toBeLessThan(-0.9)
  expect(first.RightForeArm.x).toBeGreaterThan(-0.2)
  expect(second.RightForeArm.x).toBeLessThan(-0.9)
  expect(second.LeftForeArm.x).toBeGreaterThan(-0.2)
  const rest = presenterPose({}, peak, 0)
  expect(rest.LeftHand).toEqual(rest.RightHand)
  expect(rest.LeftHand.x).toBe(0)
})

it('layers the turn on the existing mix without changing the next frame', () => {
  const base = { Spine: { x: 0.2, y: 0.1, z: 0 } }
  const pose = presenterPose(base, 4, 1)
  expect(pose.Spine.y).toBeCloseTo(0.1 - Math.PI / 30)
  expect(presenterPose(base, 4, 1)).toEqual(pose)
  expect(base).toEqual({ Spine: { x: 0.2, y: 0.1, z: 0 } })
})
