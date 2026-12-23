import { expect, test } from 'vitest'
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
