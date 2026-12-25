import { expect, it, vi } from 'vitest'
import { onGrasp } from './grasp'

const surface = document.createElement('div')
const touch = (type: string, clientX = 0, clientY = 0, isPrimary = true) =>
  surface.dispatchEvent(Object.assign(new Event(type), { clientX, clientY, isPrimary }))

it('is a drag, a second finger or the wheel, and no tap', () => {
  const grasped = vi.fn()
  const letGo = onGrasp(surface, grasped)
  touch('pointermove', 80, 0)
  touch('pointerdown', 10, 10)
  touch('pointermove', 14, 13)
  touch('pointerup', 14, 13)
  touch('pointermove', 90, 90)
  expect(grasped).not.toHaveBeenCalled()

  touch('pointerdown', 10, 10)
  touch('pointermove', 18, 10)
  touch('pointermove', 60, 10)
  expect(grasped).toHaveBeenCalledTimes(1)
  touch('pointerup', 60, 10)

  touch('pointerdown', 10, 10)
  touch('pointerdown', 200, 300, false)
  expect(grasped).toHaveBeenCalledTimes(2)
  touch('wheel')
  expect(grasped).toHaveBeenCalledTimes(3)

  letGo()
  touch('wheel')
  expect(grasped).toHaveBeenCalledTimes(3)
})
