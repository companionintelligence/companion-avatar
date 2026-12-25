import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { canDolly, composeView, type CameraView } from './bayFraming'

describe.each([
  ['phone', 390 / 844, 0],
  ['tablet', 820 / 1180, 0],
  ['desktop', 16 / 9, -0.24]
] as const)('Bay 07 framing on %s', (_device, aspect, shift) => {
  it.each([1, -1])('keeps the eyes and crown in frame, facing %i on z', (facing) => {
    const room: CameraView = { target: [0.2, 1.405, 0], position: [0.2, 1.6, facing * 2.27] }
    const camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 100)
    const project = (x: number, y: number) => new THREE.Vector3(x + 0.2, y, facing * 0.09).project(camera)
    let previous = Infinity
    for (const shot of ['full', 'mid', 'upper', 'head'] as const) {
      const { target, position } = composeView(room, shot, shift)
      camera.position.set(...position)
      camera.lookAt(...target)
      camera.updateMatrixWorld()
      expect(position[2] * facing).toBeLessThan(previous)
      expect(position[2] * facing).toBeGreaterThan(0.5)
      previous = position[2] * facing
      expect(project(0, 1.82).y).toBeLessThan(0.94)
      expect(project(0, 1.67).y).toBeGreaterThan(0.2)
      expect(project(0, 1.67).y).toBeLessThan(0.7)
      expect(Math.abs(project(-0.105, 1.67).x)).toBeLessThan(0.92)
      expect(Math.abs(project(0.105, 1.67).x)).toBeLessThan(0.92)
      if (shot === 'full') expect(project(0, 0).y).toBeGreaterThan(-0.96)
    }
    expect(composeView(room, 'room', shift)).toEqual({
      target: [0.2 + shift, 1.405, 0],
      position: [0.2, 1.6, facing * 2.27]
    })
  })
})

it('measures forward clearance relative to a rotated presenter, even off the origin', () => {
  const room: CameraView = { target: [-1, 1.4, 1], position: [-3.27, 1.6, 1] }
  expect(canDolly([-1.65, 1.6, 1], room)).toBe(true)
  expect(canDolly([-0.1, 1.6, 1], room)).toBe(false)
  expect(canDolly([-1, 1.6, 2.27], room)).toBe(false)
  expect(composeView(room, 'head', 0).position[0]).toBeLessThan(-1.5)
})
