import { test, expect } from 'vitest'
import { distance, free, Walker, walkRelative, type Point, type Area } from './navigation'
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
test('Front walks round into the line of sight, or as near to it as the furniture allows', () => {
  const head = { x: 0, z: 0 }
  for (const taken of [false, true]) {
    const w = new Walker({ x: -2, z: 2.5 }),
      area = room()
    if (taken) area.circles.push({ x: 0, z: -1.45, radius: 0.3 })
    walkRelative('Front', w, area, head, Math.PI)
    move(w, area, head)
    expect(w.mode).toBe('Stay')
    expect(w.position.z).toBeLessThan(-1)
    expect(Math.abs(w.position.x)).toBeLessThan(taken ? 1.1 : 0.05)
  }
})
test('no starting place leaves the avatar stuck beside the wearer on the way round', () => {
  const head = { x: 0, z: 0 }
  for (const order of ['Front', 'Left', 'Right'] as const)
    for (const far of [0.95, 1.4, 2.6])
      for (let i = 0; i < 16; i++) {
        const angle = (i / 16) * Math.PI * 2
        const w = new Walker({ x: Math.sin(angle) * far, z: Math.cos(angle) * far }),
          area = room()
        let nearest = far
        walkRelative(order, w, area, head, Math.PI)
        for (let j = 0; j < 600 && w.mode !== 'Stay'; j++) {
          w.tick(1 / 60, area, head, Math.PI)
          nearest = Math.min(nearest, distance(head, w.position))
        }
        const { status } = w
        expect({ order, far, i, status, near: nearest < 0.87 }).toMatchObject({ status: 'Arrived', near: false })
      }
})
test('a place that is taken means the free floor beside it, on the side that was asked for', () => {
  const head = { x: 0, z: 0 }
  // A desk right in front of the wearer, which leaves only the floor to its right.
  for (const order of ['Come', 'Closer', 'Front'] as const) {
    const w = new Walker({ x: 0.3, z: -3.2 }),
      area = room()
    area.objects.push(box(-1.4, -1.3, 1.6, 0.3))
    walkRelative(order, w, area, head, Math.PI)
    move(w, area, head)
    expect({ order, status: w.status }).toEqual({ order, status: 'Arrived' })
    expect(w.position.x).toBeGreaterThan(0.4)
    expect(distance(w.position, head)).toBeLessThan(1.75)
  }
  for (const order of ['Left', 'Right'] as const) {
    const side = order === 'Left' ? -1 : 1
    const w = new Walker({ x: 0, z: -3 }),
      area = room()
    area.circles.push({ x: 1.43 * side, z: -1.74, radius: 0.25 })
    walkRelative(order, w, area, head, Math.PI)
    move(w, area, head)
    expect({ order, status: w.status }).toEqual({ order, status: 'Arrived' })
    expect(w.position.x * side).toBeGreaterThan(0.6)
  }
})
test('with a counter all along the way it comes up to that, and a camera is not walked round', () => {
  const head = { x: 0, z: 0 }
  for (const order of ['Come', 'Closer'] as const)
    for (const [solid, wide] of [
      [true, 4],
      [false, 4],
      [false, 1]
    ] as const) {
      const w = new Walker({ x: 0, z: -3.4 }),
        area = room()
      w.solid = solid
      area.objects.push(box(0, -1.2, wide, 0.5))
      walkRelative(order, w, area, head, Math.PI)
      move(w, area, head)
      expect({ order, solid, wide, status: w.status }).toMatchObject({ status: 'Arrived' })
      expect(w.position.z).toBeCloseTo(-2.15, 0)
      expect(w.position.x).toBeCloseTo(0, 1)
    }
})
test('blocked goals and unknown boundaries stop previous motion', () => {
  const w = new Walker({ x: 0, z: -3 }),
    head = { x: 0, z: 0 },
    area = room()
  area.objects.push(box(-2.2, -1.2, 2, 1.7))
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
