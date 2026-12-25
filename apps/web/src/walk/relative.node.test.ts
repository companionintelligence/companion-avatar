import { test, expect } from 'vitest'
import { distance, free, Walker, type Point, type Area } from './navigation'
import { walkRelative } from './relative'
const box = (x: number, z: number, w: number, d: number) => [
  { x: x - w, z: z - d },
  { x: x + w, z: z - d },
  { x: x + w, z: z + d },
  { x: x - w, z: z + d }
]
const room = (): Area => ({ bounds: [box(0, 0, 4, 4)], objects: [], circles: [] })
function move(w: Walker, area: Area, head: Point, angle = Math.PI) {
  for (let j = 0; j < 530; j++) {
    w.tick(1 / 60, area, head, angle)
    expect(free(w.position, area)).toBe(true)
    expect(distance(head, w.position)).toBeGreaterThan(0.84)
  }
}
test('a left or right request is relative to the wearer and routes around a table', () => {
  const w = new Walker({ x: 1.43, z: -1.6 }),
    head = { x: 0, z: 0.14 },
    area = room()
  area.objects.push(box(0, -1.6, 0.58, 0.91))
  for (const name of ['Left', 'Right'] as const) {
    walkRelative(name, w, area, head, Math.PI)
    move(w, area, head)
    expect(w.mode).toBe('Stay')
    expect(w.position.x).toBeCloseTo(name === 'Left' ? -1.43 : 1.43, 1)
    expect(w.position.z).toBeCloseTo(-1.6, 1)
  }
})
test('turning the wearer rotates the chosen side in world coordinates', () => {
  const w = new Walker({ x: -2, z: 2 }),
    head = { x: 0, z: 0 },
    area = room()
  walkRelative('Left', w, area, head, Math.PI / 2)
  move(w, area, head, Math.PI / 2)
  expect(w.position.x).toBeCloseTo(1.74, 1)
  expect(w.position.z).toBeCloseTo(-1.43, 1)
})
test('Come approaches on the near side then stays put as the wearer leaves', () => {
  const w = new Walker({ x: 0, z: -3 }),
    head = { x: 0, z: 0 },
    area = room()
  walkRelative('Come', w, area, head, 0)
  move(w, area, head)
  expect(w.position.z).toBeCloseTo(-1.25, 1)
  expect(w.mode).toBe('Stay')
  walkRelative('Come', w, area, head, 0)
  const at = w.position
  move(w, area, { x: 0, z: 2 })
  expect(w.position).toEqual(at)
})
test('blocked goals and unknown boundaries stop previous motion', () => {
  const w = new Walker({ x: 0, z: -3 }),
    head = { x: 0, z: 0 },
    area = room()
  area.circles.push({ x: -1.43, z: -1.74, radius: 0.25 })
  w.command('Follow')
  walkRelative('Left', w, area, head, Math.PI)
  expect(w.mode).toBe('Stay')
  expect(w.status).toMatch(/blocked/)
  area.bounds = []
  walkRelative('Come', w, area, head, Math.PI)
  expect(w.mode).toBe('Stay')
  expect(w.path).toHaveLength(0)
})

test('shorten a clipped command within a compact Android XR play area', () => {
  const w = new Walker({ x: -1, z: -1 }),
    head = { x: 0, z: 0 },
    area = room()
  area.bounds = [box(0, 0, 1.5, 1.5)]
  walkRelative('Right', w, area, head, Math.PI)
  move(w, area, head)
  expect(w.mode).toBe('Stay')
  expect(w.position.x).toBeGreaterThan(0.7)
  expect(w.position.z).toBeLessThan(-0.8)
  expect(distance(w.position, head)).toBeGreaterThan(1.05)
})
