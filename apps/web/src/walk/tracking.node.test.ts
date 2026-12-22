import { expect, test } from 'vitest'
import { Walker, type Area } from './navigation'
import { Tracking } from './tracking'

const floor: Area = {
  bounds: [
    [
      { x: -4, z: -4 },
      { x: 4, z: -4 },
      { x: 4, z: 4 },
      { x: -4, z: 4 }
    ]
  ],
  objects: [],
  circles: []
}
const wearer = { x: 0, z: 3 }

function walk() {
  const walker = new Walker({ x: 0, z: -3 })
  const tracking = new Tracking()
  tracking.found(0, walker)
  const go = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.02) walker.tick(0.02, floor, wearer, Math.PI)
  }
  walker.command('Follow')
  go(1)
  return { walker, tracking, go }
}

test('a dropped frame or two does not end a walk together', () => {
  const { walker, tracking, go } = walk()
  const before = walker.position.z
  expect(tracking.lost(1000, walker)).toBe(false)
  go(0.2)
  expect(walker.position.z).toBe(before)
  expect(tracking.lost(1200, walker)).toBe(false)
  tracking.found(1220, walker)
  go(1)
  expect(walker.mode).toBe('Follow')
  expect(walker.position.z).toBeGreaterThan(before + 0.3)
})

test('after a longer gap it waits for the wearer to say go on', () => {
  const { walker, tracking, go } = walk()
  const before = walker.position.z
  tracking.lost(1000, walker)
  expect(tracking.lost(1800, walker)).toBe(true)
  expect(tracking.lost(1900, walker)).toBe(false)
  tracking.found(2000, walker)
  go(1)
  expect(walker.held).toBe(true)
  expect(walker.position.z).toBe(before)
  walker.resume()
  go(1)
  expect(walker.position.z).toBeGreaterThan(before + 0.3)
})

test('standing still, there is nothing to resume', () => {
  const { walker, tracking } = walk()
  walker.stop()
  tracking.lost(1000, walker)
  tracking.found(9000, walker)
  expect(walker.held).toBe(false)
})
