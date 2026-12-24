import { describe, expect, test } from 'vitest'
import { Walker, clear, distance, free, heading, route, step, type Area, type Point } from './navigation'

const box = (x: number, z: number, w: number, d: number): Point[] => [
  { x: x - w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z + d / 2 },
  { x: x - w / 2, z: z + d / 2 }
]
const room = (objects: Point[][], circles: Area['circles'] = []): Area => ({
  bounds: [box(0, 0, 6, 6)],
  objects,
  circles
})
const nobody = { x: 9, z: 9 }

test.each([0.4998, 0.499, 0.47])('walks past a stool that is %f m from the straight way', (off) => {
  // Half a metre is what it needs. A hair less is easily missed by looks taken along the way, and the walk's own
  // small steps do not miss it.
  const area = room([], [{ x: off, z: 0.013, radius: 0.2 }])
  const goal = { x: 0, z: 2 }
  for (const rate of [120, 72, 60, 30]) {
    const walker = new Walker({ x: 0, z: -2 })
    walker.command('Walk', goal)
    for (let i = 0; i < 8 * rate; i++) {
      walker.tick(1 / rate, area, nobody, 0)
      expect(free(walker.position, area)).toBe(true)
    }
    expect(walker.status, `at ${rate} frames a second`).toBe('Arrived')
    expect(distance(walker.position, goal)).toBeLessThan(0.02)
  }
})

test('a straight way is clear only when all of it is', () => {
  const thin = room([box(0, 0, 0.004, 2)])
  expect(clear({ x: -1, z: 0 }, { x: 1, z: 0 }, thin)).toBe(false)
  expect(clear({ x: -1, z: 1.31 }, { x: 1, z: 1.31 }, thin)).toBe(true)
  expect(clear({ x: -1, z: 1.29 }, { x: 1, z: 1.29 }, thin)).toBe(false)
  // Along a wall, at the very distance that is needed.
  expect(clear({ x: -2.7, z: -1 }, { x: -2.7, z: 1 }, room([]))).toBe(true)
  expect(clear({ x: 0, z: 0 }, { x: 0, z: NaN }, room([]))).toBe(false)
})

test('finds a gap that is just wide enough, from wherever it starts', () => {
  // Seventy centimetres between two cupboards, which a coarse grid sees from some places and not from others.
  const area = room([box(-1.675, 0, 2.65, 0.4), box(1.675, 0, 2.65, 0.4)])
  for (let i = 0; i < 12; i++) {
    const from = { x: -1.9 + i * 0.31, z: -1.7 - i * 0.053 }
    const way = route(from, { x: 1.3, z: 1.5 }, area)
    expect(way.length, `from ${from.x}, ${from.z}`).toBeGreaterThan(1)
    const legs = way.slice(1).map((to, k) => [way[k], to])
    // Every two millimetres of it.
    const tight = legs.flatMap(([a, b]) =>
      Array.from({ length: 1 + Math.ceil(distance(a, b) / 0.002) }, (_, k) =>
        step(a, heading(a, b), Math.min(distance(a, b), k * 0.002))
      ).filter((point) => !free(point, area))
    )
    expect(tight).toEqual([])
  }
})

describe('walking together', () => {
  /** A corridor two metres wide, and somebody told to follow the visitor who stands in it. */
  const corridor = (...objects: Point[][]): Area => ({ bounds: [box(0, 40, 2, 100)], objects, circles: [] })
  const follower = () => {
    const walker = new Walker({ x: 0, z: 0 })
    walker.yields = true
    walker.pace = 1.05
    walker.command('Follow')
    return walker
  }
  const run = (walker: Walker, seconds: number, area: Area, who: () => Point) => {
    let fastest = 0
    for (let t = 0; t < seconds; t += 1 / 60) {
      walker.tick(1 / 60, area, who(), 0)
      fastest = Math.max(fastest, walker.speed)
      expect(walker.mode).toBe('Follow')
    }
    return fastest
  }

  test.each([1.05, 1.25, 1.4])('keeps up with somebody who walks at %f m a second', (pace) => {
    const walker = follower()
    const visitor = { x: 0, z: 2 }
    const fastest = run(walker, 50, corridor(), () => ({ x: 0, z: (visitor.z += pace / 60) }))
    expect(distance(walker.position, visitor)).toBeLessThan(3.5)
    // No faster than legs go at a walk.
    expect(fastest).toBeLessThan(1.61)
    run(walker, 6, corridor(), () => visitor)
    expect(walker.status).toBe('Beside you')
    expect(distance(walker.position, visitor)).toBeLessThan(1.87)
  })

  test('stays slow when that was asked for, and hurries only a little', () => {
    const walker = follower()
    walker.pace = 0.72
    const visitor = { x: 0, z: 2 }
    const fastest = run(walker, 8, corridor(), () => ({ x: 0, z: (visitor.z += 1.25 / 60) }))
    expect(fastest).toBeGreaterThan(0.9)
    expect(fastest).toBeLessThan(1.1)
    run(walker, 12, corridor(), () => visitor)
    expect(walker.status).toBe('Beside you')
  })

  test('goes as far as there is a way, waits there, and goes on when there is one again', () => {
    const walker = follower()
    const visitor = { x: 0, z: 2 }
    const door = corridor(box(0, 8, 2, 0.1))
    // Through a door that shuts behind the visitor.
    run(walker, 3, corridor(), () => ({ x: 0, z: (visitor.z += 1.4 / 60) }))
    const said = new Set<string>()
    run(walker, 125, door, () => {
      said.add(walker.status)
      if (visitor.z < 13) visitor.z += 1.4 / 60
      return visitor
    })
    expect(walker.position.z).toBeGreaterThan(7)
    expect(walker.position.z).toBeLessThan(7.7)
    expect(walker.speed).toBe(0)
    expect(walker.status).toBe('Waiting for space')
    // It never says that it is beside somebody who is on the far side.
    expect([...said]).toEqual(['Following', 'Waiting for space'])
    run(walker, 12, corridor(), () => visitor)
    expect(distance(walker.position, visitor)).toBeLessThan(1.87)
  })

  test('is still wanted after somebody has stood in the way for a while', () => {
    const walker = follower()
    const visitor = { x: 0, z: 5 }
    // So close all round it that there is nowhere to step aside to.
    const crowd = corridor(box(0, 0, 2, 3))
    run(walker, 30, crowd, () => visitor)
    expect(distance(walker.position, { x: 0, z: 0 })).toBeLessThan(0.01)
    run(walker, 8, corridor(), () => visitor)
    expect(distance(walker.position, visitor)).toBeLessThan(1.87)
  })
})

test('finds the way to somebody twelve metres off', () => {
  const area: Area = {
    bounds: [box(0, 6, 8, 16)],
    objects: [box(-1, 4, 6, 0.4), box(1, 8, 6, 0.4)],
    circles: []
  }
  const way = route({ x: 0, z: 0 }, { x: 0, z: 12 }, area)
  expect(way.length).toBeGreaterThan(2)
  expect(way.at(-1)).toEqual({ x: 0, z: 12 })
})
