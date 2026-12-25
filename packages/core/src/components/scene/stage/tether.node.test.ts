import { expect, it } from 'vitest'
import { Tether } from './tether'

it('comes in where the floor ends, and goes back to where the visitor had the view', () => {
  const tether = new Tether()
  const go = (off: number, floor: number, frames = 60) => {
    for (let frame = 0; frame < frames; frame++) off = tether.step(off, floor, 1 / 60)
    return off
  }
  expect(go(3, 10)).toBe(3)
  expect(tether.pull).toBe(0)
  expect(go(3, 0.8)).toBeCloseTo(0.8)
  expect(tether.pull).toBe(1)
  // Not all at once.
  const next = go(0.8, 10, 1)
  expect(next).toBeLessThan(1)
  expect(go(next, 10)).toBeCloseTo(3)
  expect(tether.pull).toBe(0)
  // Somebody who comes closer meanwhile stays there.
  expect(go(3, 0.8)).toBeCloseTo(0.8)
  expect(go(0.7, 10)).toBeCloseTo(0.7)
  expect(tether.pull).toBe(0)
  // Another view has nothing to go back to.
  tether.drop()
  expect(go(2, 10)).toBe(2)
})
