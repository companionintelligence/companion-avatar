import { Matrix4, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import type { Action } from './commands'
import { Director, emptyStage, seatDepth, type Pose, type StageEvent } from './director'
import { Walker, apart, delta, distance, free, heading, route, step, type Point } from './navigation'
import { walkRelative } from './relative'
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

const lens = new PerspectiveCamera(90, 1.3)
/** Level eyes there, looking down the room. */
const viewFrom = ({ x, z }: Point) => ({
  projectionMatrix: lens.projectionMatrix.elements,
  transform: { matrix: new Matrix4().makeTranslation(x, 1.6, z).elements }
})
/** How far off posts so wide are along the optical axis of those eyes, for a point of the picture. */
const depthOf = (eye: Point, posts: readonly Point[], wide: number) => (u: number, v: number) => {
  const ray = new Vector3(2 * u - 1, 1 - 2 * v, 0.5).applyMatrix4(lens.projectionMatrixInverse)
  ray.multiplyScalar(-1 / ray.z)
  const hits = posts.flatMap((post) => {
    const away = eye.z - post.z
    const [x, y] = [eye.x + ray.x * away, 1.6 + ray.y * away]
    return away > 0.5 && Math.abs(x - post.x) < wide / 2 && y > 0 && y < 1.8 ? [away] : []
  })
  return Math.min(8, ...hits)
}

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

  test('is found at once on a chair exactly as wide as a body', () => {
    // With these corners the sides come out a rounding error longer than 0.6 m.
    const chair = flat(0.45, rect(1.1, -0.4, 0.6, 0.6), 'chair')
    const [seat] = seatsIn([chair], 0, area(chair), visitor)
    expect(distance(seat, { x: 1.1, z: -0.4 })).toBeCloseTo(0.1)
  })

  test('is the one a visitor taps, anywhere on the couch', () => {
    const surfaces = [flat(0, floor, 'floor'), couch, low]
    const seats = seatsIn(surfaces, 0, area(couch, low), visitor)
    expect(seatAt({ x: 2.2, z: -0.8 }, surfaces, seats)).toBe(seats[0])
    expect(seatAt({ x: 1.1, z: -0.35 }, surfaces, seats)).toBeUndefined()
    expect(seatAt({ x: 0, z: 1 }, surfaces, seats)).toBeUndefined()
    expect(seatAt(undefined, surfaces, seats)).toBeUndefined()
  })

  describe('behind a coffee table as long as the couch', () => {
    const table = flat(0.45, rect(1.1, 0, 0.6, 1.8), 'table')
    const room = area(couch, table)
    const seats = seatsIn([couch, table], 0, room, visitor)
    const sitting = () => {
      const director = new Director(
        { ...emptyStage, start: { x: -1, z: -2, yaw: 0 }, seats },
        { solid: true }
      )
      const frame = { viewer: visitor, look: Math.PI / 2, area: room }
      const run = (seconds: number, until: () => boolean) => {
        for (let t = 0; t < seconds && !until(); t += 1 / 60) {
          director.tick(1 / 60, frame)
          // Legs in the gap keep a hand's breadth from the table and the couch.
          expect(free(director.position, room, -0.2)).toBe(true)
        }
      }
      director.tick(0.02, frame)
      director.order({ do: 'sit' })
      return { director, run }
    }

    test('has a way in from the end', () => {
      expect(seats).toHaveLength(1)
      const [seat] = seats
      expect(free(seat.from!, room)).toBe(true)
      expect(distance(seat.from!, step(seat, seat.yaw, seatDepth))).toBeLessThan(0.81)
    })

    test('is gone in to with the face forward, and left again the same way', () => {
      const { director, run } = sitting()
      run(20, () => director.posture === 'seated')
      expect(director.posture).toBe('seated')
      expect(delta(director.yaw, seats[0].yaw)).toBeCloseTo(0)
      director.order({ do: 'come' })
      run(20, () => director.posture === 'stand' && director.status === 'Ready')
      expect(free(director.position, room)).toBe(true)
      expect(distance(director.position, visitor)).toBeLessThan(1.6)
    })

    test('leaves nobody stuck in the gap who is told to stop there', () => {
      const { director, run } = sitting()
      run(20, () => !free(director.position, room))
      expect(director.posture).toBe('stand')
      director.order({ do: 'stop' })
      run(4, () => false)
      expect(free(director.position, room)).toBe(true)
    })

    test('is not for squeezing past a visitor, or anything tall', () => {
      // On the couch at the end that it would come in by, so it takes the other one.
      const there = { x: 2, z: Math.sign(seats[0].z || 1) * 0.6 }
      const [other] = seatsIn([couch, table], 0, room, there)
      expect(Math.sign(other.z)).toBe(-Math.sign(there.z))
      const tall = flat(1.1, rect(1.1, 0, 0.6, 1.8), 'shelf')
      expect(seatsIn([couch, tall], 0, area(couch, tall), visitor)).toEqual([])
    })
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
  let waited = 0
  // Across the avatar's way at walking pace, a little sooner or later each time.
  for (const from of [-0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8]) {
    const room = new Room()
    const walker = new Walker({ x: 0, z: -3 })
    walker.yields = true
    walker.command('Follow')
    let saw = 0
    for (let t = 0; t < 16; t += 1 / 60) {
      const passer = t > from && t < from + 3.5 ? { x: -2.1 + (t - from) * 1.2, z: -0.4 } : undefined
      room.update(
        frameOf([flat(0, rect(0, 0, 8, 9), 'floor')], depthOf(visitor, passer ? [passer] : [], 0.4)),
        space,
        poseAt(visitor.x, 1.6, visitor.z, [viewFrom(visitor)]),
        t * 1000
      )
      walker.tick(1 / 60, room.area, visitor, heading(visitor, walker.position))
      if (room.area.circles.length) saw++
      // Somebody that close is let by, and not walked into.
      const near = passer ? distance(walker.position, passer) : Infinity
      if (near < 0.8 && walker.speed === 0) waited++
      expect(near, `${from}`).toBeGreaterThan(0.25)
      expect(walker.mode).toBe('Follow')
    }
    expect(saw).toBeGreaterThan(60)
    expect(distance(walker.position, visitor)).toBeLessThan(1.9)
  }
  expect(waited).toBeGreaterThan(20)
})

describe('a home of two rooms', () => {
  /** Something upright between two places on the floor. */
  const upright = (label: string, a: Point, b: Point, top = 2.5): Surface => ({
    label,
    upright: true,
    points: [
      { ...a, y: 0 },
      { ...b, y: 0 },
      { ...b, y: top },
      { ...a, y: top }
    ]
  })
  // Four metres square each, with ten centimetres of wall between them. As a headset has it, each room has walls of its
  // own, and they run right across the doorway.
  const near = [flat(0, rect(0, 0, 4, 4), 'floor'), upright('wall', { x: -2, z: -2 }, { x: 2, z: -2 })]
  const far = [
    flat(0, rect(0, -4.1, 4, 4).reverse(), 'floor'),
    upright('wall', { x: 2, z: -2.1 }, { x: -2, z: -2.1 }),
    flat(0.7, rect(1.4, -5.4, 1, 1), 'table')
  ]
  const door = upright('door', { x: 0.57, z: -2 }, { x: -0.33, z: -2 }, 2.1)
  const hatch = upright('door', { x: 1.8, z: -2 }, { x: 1.3, z: -2 }, 2.1)

  /** Follows a visitor who walks there at an easy pace, while the headset sees this. */
  const together = (posts?: Point[]) => {
    const room = new Room()
    const walker = new Walker({ x: 0.3, z: -0.2 })
    walker.yields = true
    walker.command('Follow')
    const visitor = { x: 0, z: 1.4 }
    let now = 0
    const go = (to: Point, seconds: number, seen: (at: Point) => Surface[]) => {
      for (let t = 0; t < seconds; t += 1 / 60) {
        const left = distance(visitor, to)
        Object.assign(visitor, step(visitor, heading(visitor, to), Math.min(left, 0.9 / 60)))
        const depth = posts && depthOf(visitor, posts, 0.1)
        const pose = poseAt(visitor.x, 1.6, visitor.z, [viewFrom(visitor)])
        room.update(frameOf(seen(visitor), depth), space, pose, (now += 1000 / 60))
        walker.tick(1 / 60, room.area, visitor, heading(visitor, to))
        expect(walker.mode).toBe('Follow')
      }
      return distance(walker.position, visitor)
    }
    return { room, walker, go }
  }

  test.each([
    ['', [door], undefined],
    [
      ', whose frame the headset also sees',
      [door],
      [
        { x: -0.33, z: -2.05 },
        { x: 0.57, z: -2.05 }
      ]
    ],
    [', and not where one is too narrow to walk through', [hatch, door], undefined]
  ])('is one floor where a door joins them%s', (_, doors, posts) => {
    const { room, walker, go } = together(posts)
    const seen = () => [...near, ...far, ...doors]
    go({ x: 0, z: 1.4 }, 1, seen)
    // The doorway is as wide as the door, and beside it the wall stands as before.
    expect(free({ x: 0.12, z: -2.05 }, room.area)).toBe(true)
    expect(free({ x: 0.3, z: -2.05 }, room.area)).toBe(false)
    expect(route({ x: 1, z: -1 }, { x: 1, z: -3 }, room.area).length).toBeGreaterThan(2)
    expect(free({ x: 1.4, z: -5.4 }, room.area)).toBe(false)
    expect(go({ x: 0, z: -4.5 }, 12, seen)).toBeLessThan(1.9)
    expect(walker.position.z).toBeLessThan(-2.4)
    // And back again, though the outline now starts from the other floor.
    expect(go({ x: 0, z: 1 }, 12, seen)).toBeLessThan(1.9)
    expect(walker.position.z).toBeGreaterThan(-1.7)
  })

  test('has the avatar come to where it sees the visitor, and not to the other side of the wall', () => {
    const { room, walker, go } = together()
    const seen = () => [...near, ...far, door]
    go({ x: -1.4, z: 0.6 }, 3, seen)
    // Close to the wall between the rooms, and the avatar just behind it.
    const visitor = { x: -1.3, z: -2.7 }
    for (const order of ['Come', 'Follow'] as const) {
      walker.position = { x: -1.3, z: -1.6 }
      expect(apart(walker.position, visitor, room.area)).toBe(true)
      if (order === 'Come') walkRelative('Come', walker, room.area, visitor, 0)
      else walker.command('Follow')
      for (let t = 0; t < 14; t += 1 / 60) walker.tick(1 / 60, room.area, visitor, 0)
      expect(apart(walker.position, visitor, room.area), order).toBe(false)
      expect(distance(walker.position, visitor), order).toBeLessThan(1.87)
    }
  })

  const couch = flat(0.45, rect(-1.25, -1.5, 1.4, 0.8), 'couch')
  const armchair = flat(0.45, rect(-1.6, 0.4, 0.7, 0.7), 'chair')
  const next = flat(0.45, rect(1.3, -3.4, 0.65, 0.65), 'chair')

  test.each<[string, Action, Pose, Surface[], 'done' | 'refused']>([
    [
      'get behind a visitor who has it behind them',
      { do: 'behind' },
      { x: -1.2, z: -1.4, yaw: 0 },
      [],
      'refused'
    ],
    ['walk around a visitor who stands close to it', { do: 'orbit' }, { x: 0, z: -0.8, yaw: 0 }, [], 'done'],
    [
      'go behind a couch that stands against it',
      { do: 'go', to: 'couch', behind: true },
      { x: -1.2, z: 1.5, yaw: Math.PI },
      [couch],
      'refused'
    ],
    [
      'walk around that couch',
      { do: 'round', what: 'couch' },
      { x: -1.2, z: 1.5, yaw: Math.PI },
      [couch],
      'refused'
    ],
    [
      'sit across from the visitor',
      { do: 'sit', across: true },
      { x: 1.2, z: 1.5, yaw: Math.PI },
      [next, armchair],
      'done'
    ],
    [
      'sit across from a visitor who has no seat on their side',
      { do: 'sit', across: true },
      { x: 1.2, z: 1.5, yaw: Math.PI },
      [next],
      'refused'
    ],
    ['sit down', { do: 'sit' }, { x: 1.2, z: 1.5, yaw: Math.PI }, [next, armchair], 'done']
  ])('does not send the avatar behind the wall to %s', (_, order, viewer, things, end) => {
    const room = new Room()
    room.update(frameOf([...near, ...far, door, ...things]), space, poseAt(viewer.x, 1.6, viewer.z), 0)
    const { area, surfaces } = room
    const seats = seatsIn(surfaces, 0, area, viewer)
    const events: StageEvent[] = []
    const director = new Director(
      { ...emptyStage, start: { x: 1.2, z: -1.4, yaw: 0 }, seats },
      { solid: true, onEvent: (event) => events.push(event) }
    )
    const frame = { viewer, look: viewer.yaw, area }
    director.tick(0.02, frame)
    director.order(order)
    for (let t = 0; t < 40 && director.busy; t += 1 / 60) {
      director.tick(1 / 60, frame)
      expect(apart(director.position, viewer, area)).toBe(false)
    }
    expect(events.map(({ type }) => type)).toEqual([end])
  })

  test.each([
    ['joined', [door]],
    ['apart', []]
  ])('has nobody sit on a chair through the wall, with the rooms %s', (_, doors) => {
    const chair = flat(0.45, rect(1.3, -2.5, 0.65, 0.65), 'chair')
    const viewer = { x: 1.2, z: 1.5 }
    const room = new Room()
    room.update(frameOf([...near, ...far, ...doors, chair]), space, poseAt(viewer.x, 1.6, viewer.z), 0)
    for (const seat of seatsIn(room.surfaces, 0, room.area, viewer))
      expect(step(seat, seat.yaw, seatDepth).z).toBeLessThan(-2.1)
  })

  test.each([
    ['nothing says how they are joined', () => [...near, ...far]],
    ['the headset knows only the one the visitor is in', (at: Point) => (at.z > -2.05 ? near : far)]
  ])('has the avatar wait for the visitor to come back when %s', (_, seen) => {
    const { walker, go } = together()
    go({ x: 0, z: 0.8 }, 2, seen)
    const before = walker.position
    go({ x: 0, z: -4.5 }, 30, seen)
    expect(walker.position.z).toBeGreaterThan(-1.7)
    expect(distance(walker.position, before)).toBeLessThan(2.5)
    expect(walker.speed).toBe(0)
    expect(go({ x: 1.5, z: 1.4 }, 14, seen)).toBeLessThan(1.9)
    expect(walker.status).toBe('Beside you')
  })
})
