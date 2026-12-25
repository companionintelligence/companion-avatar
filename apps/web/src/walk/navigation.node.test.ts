import { expect, test, vi } from 'vitest'
import { PerspectiveCamera, Matrix4 } from 'three'
import {
  Room,
  Walker,
  clear,
  corners,
  distance,
  free,
  projectDepth,
  route,
  type Area,
  type Point
} from './navigation'
const box = (x: number, z: number) => [
  { x: -x, z: -z },
  { x, z: -z },
  { x, z },
  { x: -x, z }
]
const room = (): Area => ({ bounds: [box(4, 3)], objects: [box(0.64, 0.74)], circles: [] })
const start = { x: -2, z: 0 },
  finish = { x: 2, z: 0 },
  viewer = { x: 0, z: 2.65 }
test('route clears the table, including all smoothed segments', () => {
  const a = room(),
    path = route(start, finish, a)
  expect(path.length).toBeGreaterThan(2)
  expect(path.at(-1)).toEqual(finish)
  for (let i = 1; i < path.length; i++) expect(clear(path[i - 1], path[i], a)).toBe(true)
})
test('intersect play bounds, reject unknown floor, walls and unreachable targets', () => {
  const a = room()
  a.bounds.push(box(2.2, 2))
  expect(free(finish, a)).toBe(false)
  a.bounds = []
  expect(route(start, finish, a)).toEqual([])
  a.bounds = [box(4, 3)]
  a.objects = [box(0.01, 3)]
  expect(route(start, finish, a)).toEqual([])
  expect(route(start, { x: NaN, z: 0 }, a)).toEqual([])
})
test('only ordered, non-degenerate manual quadrilaterals work', () => {
  const [a, b, c, d] = box(2, 2)
  expect(corners([a, b, c, d])).toBe(true)
  expect(corners([a, c, b, d])).toBe(false)
  expect(corners([a, b, c, a])).toBe(false)
})
function move(w: Walker, a: Area, who: Point, n: number) {
  for (let i = 0; i < n; i++) {
    const before = w.position
    w.tick(1 / 60, a, who, Math.PI)
    // Somebody who follows hurries after a wearer who is far ahead.
    expect(distance(w.position, before)).toBeLessThan(w.mode === 'Follow' ? 0.027 : 0.021)
    expect(free(w.position, a)).toBe(true)
  }
}
test('walk around an obstacle, adapt to a new obstruction, stop facing the wearer', () => {
  const a = room(),
    w = new Walker(start)
  w.command('Walk', finish)
  move(w, a, viewer, 33)
  a.circles.push({ ...w.path[0], radius: 0.19 })
  move(w, a, viewer, 640)
  expect(distance(w.position, finish)).toBeLessThan(0.015)
  expect(w.status).toBe('Arrived')
  expect(w.speed).toBe(0)
})
test('follow leaves personal space, stay cancels, tracking jump cannot teleport', () => {
  const a = room(),
    w = new Walker(start)
  w.command('Follow')
  move(w, a, finish, 550)
  expect(distance(w.position, finish)).toBeGreaterThan(1.1)
  expect(distance(w.position, finish)).toBeLessThan(1.65)
  w.stop()
  const last = w.position
  move(w, a, start, 100)
  expect(w.position).toEqual(last)
  w.command('Walk', start)
  w.tick(7, a, viewer, 0)
  expect(distance(w.position, last)).toBeLessThan(0.06)
})
test('explore picks a route on clear ground and stops when the floor disappears', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.01)
  try {
    const a = room(),
      w = new Walker(start)
    w.command('Explore')
    move(w, a, viewer, 65)
    expect(w.travelled).toBeGreaterThan(0.3)
    w.tick(0.05, { ...a, bounds: [] }, viewer, 0)
    expect(w.mode).toBe('Stay')
  } finally {
    random.mockRestore()
  }
})
test('project optical-axis depth and discard invalid readings', () => {
  const view = {
    projectionMatrix: new PerspectiveCamera(40, 1, 0.1, 10).projectionMatrix.elements,
    transform: { matrix: new Matrix4().makeTranslation(0, 1, 0).elements }
  } as unknown as XRView
  const points = projectDepth(view, { getDepthInMeters: () => 2 } as unknown as XRCPUDepthInformation)
  expect(points.length).toBeGreaterThan(5)
  expect(points.every((p) => p.z === -2)).toBe(true)
  expect(projectDepth(view, { getDepthInMeters: () => NaN } as unknown as XRCPUDepthInformation)).toHaveLength(0)
})
test('transform tracked floor and table, preserve known geometry on a missing frame', () => {
  const r = new Room(),
    poly = (y: number, w: number) => ({
      orientation: 'horizontal',
      planeSpace: {},
      polygon: box(w, w).map((p) => ({ ...p, y }))
    })
  const f = {
    session: {},
    detectedPlanes: new Set([poly(0, 3), poly(0.9, 0.6)]),
    getPose: () => ({ transform: { matrix: new Matrix4().elements } })
  }
  const pose = { views: [], transform: { position: viewer } } as unknown as XRViewerPose
  for (const i of [0, 500]) {
    r.update(f as unknown as XRFrame, {} as XRReferenceSpace, pose, i)
    expect(free(start, r.area)).toBe(true)
    expect(free({ x: 0, z: 0 }, r.area)).toBe(false)
    f.detectedPlanes.clear()
  }
})

test('bounded-floor without a polygon still allows manual placement', () => {
  const r = new Room({} as XRBoundedReferenceSpace)
  r.manual = box(2, 2)
  const frame = {
    getPose: () => ({ transform: { matrix: new Matrix4().elements } }),
    session: {}
  } as unknown as XRFrame
  const pose = { views: [], transform: { position: viewer } } as unknown as XRViewerPose
  r.update(frame, {} as XRReferenceSpace, pose, 0)
  expect(r.source).toBe('Marked floor')
  expect(free({ x: 0, z: 0 }, r.area)).toBe(true)
})
test('follow changes course when the wearer moves and remains clear of the table', () => {
  const a = room(),
    w = new Walker(start)
  w.command('Follow')
  move(w, a, { x: 2.7, z: 1.4 }, 115)
  const before = w.position
  const next = { x: 2.8, z: -1.7 }
  move(w, a, next, 440)
  expect(distance(before, w.position)).toBeGreaterThan(0.65)
  expect(distance(next, w.position)).toBeLessThan(1.92)
  expect(distance(next, w.position)).toBeGreaterThan(1.2)
})
