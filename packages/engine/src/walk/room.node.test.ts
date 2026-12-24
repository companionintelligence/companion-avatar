import { Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { Director, emptyStage, seatDepth } from './director'
import { Walker, distance, free, heading, step, type Point } from './navigation'
import { Room, floorLevel, seatAt, seatsIn, type Surface } from './room'

const rect = (x: number, z: number, w: number, d: number): Point[] => [
  { x: x - w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z + d / 2 },
  { x: x - w / 2, z: z + d / 2 }
]
const flat = (y: number, outline: Point[], label?: string): Surface => ({
  label,
  upright: false,
  points: outline.map((p) => ({ ...p, y }))
})

/** What a headset hands over: planes with a pose, and depth when it has any. */
const frameOf = (surfaces: Surface[], depth?: (u: number, v: number) => number) =>
  ({
    session: { depthUsage: depth ? 'cpu-optimized' : undefined },
    detectedPlanes: new Set(
      surfaces.map(({ label, upright, points }) => ({
        semanticLabel: label?.toUpperCase(),
        orientation: upright ? 'vertical' : 'horizontal',
        planeSpace: {},
        polygon: points
      }))
    ),
    getPose: () => ({ transform: { matrix: new Matrix4().elements } }),
    getDepthInformation: () => depth && { getDepthInMeters: depth }
  }) as unknown as XRFrame
const space = {} as XRReferenceSpace
const poseAt = (x: number, y: number, z: number, views: unknown[] = []) =>
  ({ views, transform: { position: { x, y, z } } }) as unknown as XRViewerPose

describe('the height of the floor', () => {
  const eye = { x: 0, y: 1.6, z: 0 }

  test('is what the device calls the floor, whatever else is low', () => {
    expect(
      floorLevel([flat(-0.2, rect(0, 0, 1, 1)), flat(0.05, rect(0, 0, 5, 5), 'floor')], eye)
    ).toBeCloseTo(0.05)
  })

  test('is the floor underfoot when the device knows of several', () => {
    const next = flat(-0.1, rect(6, 0, 4, 4), 'floor')
    expect(floorLevel([next, flat(0.06, rect(0, 0, 4, 4), 'floor')], eye)).toBeCloseTo(0.06)
  })

  test('is the lowest unnamed surface to stand on, and never a table', () => {
    const table = flat(0.95, rect(0, -1, 1, 1))
    expect(floorLevel([table], eye)).toBeUndefined()
    expect(floorLevel([table, flat(0.45, rect(1, -1, 1, 1)), flat(0.02, rect(0, 0, 3, 3))], eye)).toBeCloseTo(
      0.02
    )
    // Named, so it is known not to be one.
    expect(floorLevel([flat(0.45, rect(0, -1, 1, 1), 'table')], eye)).toBeUndefined()
  })

  test('is looked for below someone sitting down too', () => {
    expect(floorLevel([flat(0, rect(0, 0, 3, 3))], { x: 0, y: 1.1, z: 0 })).toBe(0)
  })
})

test('a floor at another height than zero keeps its furniture', () => {
  for (const level of [-0.35, 0, 0.06, 0.4]) {
    const room = new Room()
    room.level = level
    const surfaces = [
      flat(level, rect(0, 0, 6, 6), 'floor'),
      flat(level + 0.74, rect(0, -1.5, 1.2, 0.8), 'table'),
      flat(level + 2.5, rect(0, 0, 6, 6), 'ceiling')
    ]
    room.update(frameOf(surfaces), space, poseAt(0, level + 1.6, 1), 0)
    expect(room.source).toBe('Room floor')
    expect(free({ x: 1.6, z: 0 }, room.area)).toBe(true)
    expect(free({ x: 0, z: -1.5 }, room.area)).toBe(false)
    expect(free({ x: 3.2, z: 0 }, room.area)).toBe(false)
  }
})

describe('somewhere to sit in a real room', () => {
  // A couch along the wall on the right, with a low table in front of most of it.
  const floor = rect(0, 0, 5, 6)
  const couch = flat(0.47, rect(2.1, 0, 0.6, 1.8), 'couch')
  const low = flat(0.45, rect(1.1, -0.35, 0.6, 1.1), 'table')
  const area = (...things: Surface[]) => ({
    bounds: [floor],
    objects: things.map(({ points }) => points),
    circles: []
  })
  const visitor = { x: -1.5, z: 1 }

  test('faces the open side, beside the table that is in the way', () => {
    const [seat] = seatsIn([couch, low], 0, area(couch, low), visitor)
    expect(seat).toMatchObject({ id: 'couch', label: 'Couch' })
    expect(seat.height).toBeCloseTo(0.47)
    expect(seat.yaw).toBeCloseTo(-Math.PI / 2)
    // Hips on the couch, and nearer the end that is clear.
    expect(seat.x).toBeCloseTo(2)
    expect(seat.z).toBeGreaterThan(0.4)
    expect(seat.z).toBeLessThan(0.61)
  })

  test('can be reached and sat down on', () => {
    const seats = seatsIn([couch, low], 0, area(couch, low), visitor)
    const director = new Director({ ...emptyStage, start: { x: -1, z: -2, yaw: 0 }, seats }, { solid: true })
    const frame = { viewer: visitor, look: Math.PI / 2, area: area(couch, low) }
    director.tick(0.02, frame)
    director.order({ do: 'sit' })
    for (let t = 0; t < 20 && director.posture !== 'seated'; t += 1 / 60) director.tick(1 / 60, frame)
    expect(director.posture).toBe('seated')
    // The clip lands the hips this far behind the feet.
    expect(distance(step(director.position, director.yaw, -seatDepth), seats[0])).toBeLessThan(0.05)
  })

  test('is beside a visitor who is on the couch already, or nowhere when they fill it', () => {
    const settled = { x: 2.05, z: 0.35 }
    const [seat] = seatsIn([couch], 0, area(couch), settled)
    expect(distance(seat, settled)).toBeGreaterThan(0.6)
    expect(seat.z).toBeLessThan(0)
    const short = flat(0.47, rect(2.1, 0, 0.6, 0.9), 'couch')
    expect(seatsIn([short], 0, area(short), { x: 2.05, z: 0 })).toEqual([])
  })

  test('is the one a visitor taps, anywhere on the couch', () => {
    const surfaces = [flat(0, floor, 'floor'), couch, low]
    const seats = seatsIn(surfaces, 0, area(couch, low), visitor)
    expect(seatAt({ x: 2.2, z: -0.8 }, surfaces, seats)).toBe(seats[0])
    expect(seatAt({ x: 1.1, z: -0.35 }, surfaces, seats)).toBeUndefined()
    expect(seatAt({ x: 0, z: 1 }, surfaces, seats)).toBeUndefined()
    expect(seatAt(undefined, surfaces, seats)).toBeUndefined()
  })

  test('is nowhere with no clear floor in front, or at the wrong height', () => {
    const blocked = flat(0.45, rect(1.2, 0, 0.7, 2.4), 'table')
    expect(seatsIn([couch], 0, area(couch, blocked), visitor)).toEqual([])
    expect(seatsIn([couch], -0.4, area(couch), visitor)).toEqual([])
    expect(seatsIn([flat(0.74, rect(0, 0, 1.6, 0.8), 'table')], 0, area(), visitor)).toEqual([])
  })

  test('measures from the floor it stands on, and names a second one apart', () => {
    const raised = [
      couch,
      flat(0.44, rect(-1.6, -2.5, 1.8, 0.6), 'bench'),
      flat(0.47, rect(0, 2.6, 1.8, 0.6), 'couch')
    ]
    const seats = seatsIn(raised, 0.06, area(...raised), visitor)
    expect(seats.map(({ id }) => id)).toEqual(['couch', 'bench', 'couch-2'])
    expect(seats[1].height).toBeCloseTo(0.38)
    for (const seat of seats) expect(free(step(seat, seat.yaw, seatDepth + 0.55), area(...raised))).toBe(true)
  })
})

test('following survives somebody walking past between the two', () => {
  const visitor = { x: 0, z: 2 }
  const lens = new PerspectiveCamera(90, 1.3)
  const view = {
    projectionMatrix: lens.projectionMatrix.elements,
    // Level eyes at the visitor, looking down the room.
    transform: { matrix: new Matrix4().makeTranslation(visitor.x, 1.6, visitor.z).elements }
  }
  let passer: Point | undefined
  /** How far off the passer-by is along the optical axis for a point of the picture: a post 40 cm across. */
  const depth = (u: number, v: number) => {
    const ray = new Vector3(2 * u - 1, 1 - 2 * v, 0.5).applyMatrix4(lens.projectionMatrixInverse)
    ray.multiplyScalar(-1 / ray.z)
    if (!passer) return 8
    const away = visitor.z - passer.z
    const [x, y] = [visitor.x + ray.x * away, 1.6 + ray.y * away]
    return away > 0.5 && Math.abs(x - passer.x) < 0.2 && y > 0 && y < 1.8 ? away : 8
  }
  const room = new Room()
  const walker = new Walker({ x: 0, z: -3 })
  walker.yields = true
  walker.command('Follow')
  let saw = 0
  let waited = 0
  for (let t = 0; t < 16; t += 1 / 60) {
    // Across the avatar's way at walking pace, soon after it sets off.
    passer = t > 0.4 && t < 3.9 ? { x: -2.1 + (t - 0.4) * 1.2, z: -0.4 } : undefined
    room.update(
      frameOf([flat(0, rect(0, 0, 8, 9), 'floor')], depth),
      space,
      poseAt(visitor.x, 1.6, visitor.z, [view]),
      t * 1000
    )
    walker.tick(1 / 60, room.area, visitor, heading(visitor, walker.position))
    if (room.area.circles.length) saw++
    // Somebody that close is let by.
    if (passer && distance(walker.position, passer) < 0.5 && walker.speed === 0) waited++
    expect(walker.mode).toBe('Follow')
  }
  expect(saw).toBeGreaterThan(60)
  expect(waited).toBeGreaterThan(20)
  expect(distance(walker.position, visitor)).toBeLessThan(1.9)
})
