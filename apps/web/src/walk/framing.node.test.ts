import { PerspectiveCamera, Vector3 } from 'three'
import { expect, test } from 'vitest'
import { frameWalker, resizeCourtyard } from './framing'

test.each([
  [390, 844],
  [320, 640],
  [768, 1024],
  [844, 390],
  [1024, 768],
  [1440, 920]
])('frame heads and feet across the courtyard at %i × %i', (width, height) => {
  const camera = new PerspectiveCamera(39, 1, 0.025, 70)
  resizeCourtyard(camera, width, height)
  for (const x of [-3.9, -2.08, 0, 3.9])
    for (const z of [-3, -0.66, 2.95]) {
      frameWalker(camera, { x, z })
      camera.updateMatrixWorld()
      for (const y of [0, 1.86]) {
        const point = new Vector3(x, y, z).project(camera)
        expect(point.x).toBeGreaterThan(-0.93)
        expect(point.x).toBeLessThan(height <= 560 ? -0.12 : 0.93)
        expect(Math.abs(point.y)).toBeLessThan(0.84)
      }
    }
})
test('rotation clears the previous landscape crop', () => {
  const camera = new PerspectiveCamera(39)
  resizeCourtyard(camera, 844, 390)
  expect(camera.view?.enabled).toBe(true)
  resizeCourtyard(camera, 390, 844)
  expect(camera.view?.enabled).toBe(false)
  expect(camera.aspect).toBeCloseTo(390 / 844)
})
