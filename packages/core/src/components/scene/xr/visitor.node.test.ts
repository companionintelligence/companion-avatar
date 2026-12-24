import { Euler, Group, Quaternion, Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import {
  Director,
  delta,
  distance,
  free,
  heading,
  personalSpace,
  route,
  segmentDistance,
  type Area,
  type Point
} from '@ci-avatar/engine/walk'
import { SCENES } from '../environment/scenes'
import {
  Stepper,
  Visit,
  facingAvatar,
  fromOrigin,
  inScene,
  originFor,
  sightline,
  standing,
  stride,
  toOrigin,
  turnAbout
} from './visitor'

const rect = (x: number, z: number, w: number, d: number): Point[] => [
  { x: x - w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z + d / 2 },
  { x: x - w / 2, z: z + d / 2 }
]
const area: Area = { bounds: [rect(0, 0, 8, 6)], objects: [rect(1.5, 0, 1.2, 2)], circles: [] }
const avatar = { x: 0, z: -2, yaw: 0 }

const near = (a: Point, b: Point) => {
  expect(a.x).toBeCloseTo(b.x)
  expect(a.z).toBeCloseTo(b.z)
}

describe('the origin a headset hangs from', () => {
  const origin = { x: 1.2, z: -0.7, yaw: 0.8 }

  test('is the same maths as the group that carries it', () => {
    const group = new Group()
    group.position.set(origin.x, 0, origin.z)
    group.rotation.y = origin.yaw
    group.updateMatrixWorld()
    near(fromOrigin(origin, { x: 0.4, z: -1.1 }), new Vector3(0.4, 1.6, -1.1).applyMatrix4(group.matrixWorld))
    near(toOrigin(origin, fromOrigin(origin, { x: 0.4, z: -1.1 })), { x: 0.4, z: -1.1 })
  })

  test('takes a tracked head without its tilt', () => {
    const look = (x: number, y: number) => {
      const q = new Quaternion().setFromEuler(new Euler(x, y, 0.3, 'YXZ'))
      return { position: { x: 0.4, y: 1.6, z: -1.1 }, orientation: q } as unknown as XRRigidTransform
    }
    const pose = standing(look(-0.8, 0.7))
    // A head that has not turned looks along -Z.
    expect(delta(pose.yaw, 0.7 + Math.PI)).toBeCloseTo(0)
    expect(pose).toMatchObject({ x: 0.4, y: 1.6, z: -1.1 })
    expect(standing(look(-Math.PI / 2, 0.7), 0.2).yaw).toBe(0.2)
    const there = inScene({ ...origin, y: 0.1 }, pose)
    near(there, fromOrigin(origin, pose))
    expect(there.y).toBeCloseTo(1.7)
    expect(delta(there.yaw, 0.8 + 0.7 + Math.PI)).toBeCloseTo(0)
  })

  test('points along a tracked line the way three does', () => {
    const group = new Group()
    group.position.set(origin.x, 0.2, origin.z)
    group.rotation.y = origin.yaw
    const head = new Group()
    head.position.set(0.4, 1.6, -1.1)
    head.quaternion.setFromEuler(new Euler(-0.6, 0.9, 0.2, 'YXZ'))
    group.add(head)
    group.updateMatrixWorld(true)
    const tracked = { position: head.position, orientation: head.quaternion } as unknown as XRRigidTransform
    const { from, toward } = sightline({ ...origin, y: 0.2 }, tracked)
    expect(new Vector3(from.x, from.y, from.z).distanceTo(head.getWorldPosition(new Vector3()))).toBeLessThan(
      1e-6
    )
    // An object's own direction is +Z, and a head looks the other way.
    const ahead = head.getWorldDirection(new Vector3()).negate()
    expect(ahead.distanceTo(new Vector3(toward.x, toward.y, toward.z))).toBeLessThan(1e-6)
  })

  test('turns about the head, wherever in the play area it is', () => {
    const head = { x: 0.9, z: 0.6, yaw: 2.5 }
    const next = turnAbout(origin, head, 0.5)
    near(fromOrigin(next, head), fromOrigin(origin, head))
    expect(delta(origin.yaw + head.yaw, next.yaw + head.yaw)).toBeCloseTo(0.5)
  })

  test('stands a visitor in front of the avatar, looking at it', () => {
    const head = { x: -0.7, z: 0.4, yaw: 1 }
    const stand = facingAvatar(avatar, area)
    near(stand, { x: 0, z: -0.2 })
    const moved = originFor(head, stand)
    near(fromOrigin(moved, head), stand)
    expect(delta(moved.yaw + head.yaw, heading(stand, avatar))).toBeCloseTo(0)
  })

  test('never stands a visitor in the furniture', () => {
    const stand = facingAvatar({ x: 1.5, z: -1.6, yaw: 0 }, area)
    expect(free(stand, area)).toBe(true)
    expect(distance(stand, { x: 1.5, z: -1.6 })).toBeGreaterThan(0.9)
  })

  test('stands a visitor beside the way that an avatar still has to go, with room where it ends', () => {
    const way = [
      { x: -0.4, z: -0.6 },
      { x: -0.4, z: 0.8 }
    ]
    const stand = facingAvatar(avatar, area, way)
    expect(free(stand, area)).toBe(true)
    expect(segmentDistance(stand, avatar, way[0])).toBeGreaterThan(personalSpace)
    expect(segmentDistance(stand, way[0], way[1])).toBeGreaterThan(personalSpace)
    expect(distance(stand, way[1])).toBeGreaterThan(1.4)
    expect(delta(stand.yaw, heading(stand, avatar))).toBeCloseTo(0)
    // Where the whole room is on its way, a place in front of it is still a place.
    const narrow: Area = { bounds: [rect(0, -0.5, 1.4, 4.4)], objects: [], circles: [] }
    expect(free(facingAvatar(avatar, narrow, [{ x: 0, z: 1.2 }]), narrow)).toBe(true)
  })
})

describe('stepping about', () => {
  const walk = (from: Point, way: number, metres: number) => {
    let at = from
    for (let i = 0; i < metres / 0.02; i++) at = stride(at, way, 0.02, area, avatar) ?? at
    return at
  }

  test('stops at the walls and slides along furniture', () => {
    const wall = walk({ x: -2, z: 0 }, -Math.PI / 2, 5)
    expect(wall.x).toBeGreaterThan(-3.71)
    expect(wall.x).toBeLessThan(-3.6)
    // Into the side of the table at a slant, and on past it.
    const past = walk({ x: 0, z: -0.6 }, 0.5, 4)
    expect(past.z).toBeGreaterThan(1.4)
    expect(free(past, area)).toBe(true)
  })

  test('keeps out of the avatar, and lets a visitor who is too near step away', () => {
    expect(distance(walk({ x: 0, z: 1.5 }, Math.PI, 5), avatar)).toBeGreaterThan(0.86)
    const close = { x: 0, z: -1.6 }
    expect(stride(close, Math.PI, 0.02, area, avatar)).toBeUndefined()
    expect(stride(close, 0, 0.02, area, avatar)).toBeDefined()
  })

  test('leads somebody who has really walked through a wall back in', () => {
    const outside = { x: -4.4, z: 0 }
    expect(stride(outside, -Math.PI / 2, 0.02, area, avatar)).toBeUndefined()
    expect(walk(outside, Math.PI / 2, 2).x).toBeGreaterThan(-3)
  })

  test('goes nowhere without a floor', () => {
    expect(stride({ x: 0, z: 0 }, 0, 0.1, { bounds: [], objects: [], circles: [] }, avatar)).toBeUndefined()
  })
})

describe('the sticks', () => {
  const still = { right: 0, forward: 0, turn: 0 }

  test('turn in snaps, once for each push', () => {
    const stepper = new Stepper()
    const turns = [0, 0.5, 0.9, 1, 0.8, 0.5, 0.2, 0.9, -0.1, -1].map(
      (turn) => stepper.read({ ...still, turn }, 1 / 72, false).turn
    )
    expect(turns.map((turn) => Math.round((turn * 180) / Math.PI) + 0)).toEqual([
      0, 0, -30, 0, 0, 0, 0, -30, 0, 30
    ])
  })

  test('glide in the direction pushed, faster the further, and not at all at rest', () => {
    const stepper = new Stepper()
    const read = (right: number, forward: number) => stepper.read({ ...still, right, forward }, 0.02, false)
    expect(read(0.1, 0.1)).toMatchObject({ length: 0, gliding: false })
    expect(read(0, 1)).toMatchObject({ way: -0, gliding: true })
    expect(read(0, 1).length).toBeCloseTo(0.026)
    expect(read(0, 0.5).length).toBeLessThan(0.013)
    // To the right is a smaller yaw.
    expect(read(1, 0).way).toBeCloseTo(-Math.PI / 2)
  })

  test('hop instead when less motion is asked for, with nothing gliding', () => {
    const stepper = new Stepper()
    const lengths = [0, 0.6, 1, 1, 0.9, 0.1, 1].map((forward) => {
      const move = stepper.read({ ...still, forward }, 0.02, true)
      expect(move.gliding).toBe(false)
      return move.length
    })
    expect(lengths).toEqual([0, 0, 0.5, 0, 0, 0, 0.5])
  })
})

describe('a visit', () => {
  const rest = { right: 0, forward: 0, turn: 0 }
  const head = { x: 0.6, y: 1.65, z: -0.9, yaw: 2 }
  const go = (visit: Visit, seconds: number, sticks = rest, calm = false, tracked = head) => {
    for (let i = 0; i < seconds * 72; i++) visit.update(tracked, sticks, 1 / 72, calm, avatar, area)
  }

  test('starts face to face, wherever in the play area the headset is', () => {
    const visit = new Visit()
    go(visit, 0.1)
    expect(distance(visit.eyes!, avatar)).toBeCloseTo(1.8)
    expect(delta(visit.eyes!.yaw, heading(visit.eyes!, avatar))).toBeCloseTo(0)
    expect(visit.eyes!.y).toBeCloseTo(1.65)
    // Walking for real moves the visitor and not the origin.
    const { origin } = visit
    go(visit, 0.1, rest, false, { ...head, x: 0.9 })
    expect(visit.origin).toEqual(origin)
  })

  test('goes where the stick says, darkens while it glides, and comes back when asked', () => {
    const visit = new Visit()
    go(visit, 0.1)
    const start = visit.eyes!
    go(visit, 0.5, { ...rest, forward: -1 })
    expect(visit.gliding).toBe(true)
    expect(distance(visit.eyes!, avatar)).toBeGreaterThan(2.3)
    expect(free(visit.eyes!, area)).toBe(true)
    go(visit, 0.1)
    expect(visit.gliding).toBe(false)
    go(visit, 0.2, { ...rest, turn: 1 })
    expect(delta(start.yaw, visit.eyes!.yaw)).toBeCloseTo(-Math.PI / 6)
    visit.recenter()
    go(visit, 0.1)
    near(visit.eyes!, start)
    expect(delta(start.yaw, visit.eyes!.yaw)).toBeCloseTo(0)
  })

  test('comes back on the visitor’s own side of a busy avatar, wherever that is turned', () => {
    const visit = new Visit()
    go(visit, 0.1)
    const at = { x: -1.5, z: -0.5, yaw: -2 }
    const again = (way?: Point[]) => {
      visit.recenter()
      visit.update(head, rest, 1 / 72, false, { ...at, way }, area)
      return heading(at, visit.eyes!)
    }
    const own = heading(at, visit.eyes!)
    expect(Math.abs(delta(own, again([])))).toBeLessThan(0.1)
    // At leisure it is met face to face.
    expect(Math.abs(delta(at.yaw, again()))).toBeLessThan(0.3)
  })

  test('stops before the avatar, but gets somebody past it who goes on pushing', () => {
    for (const calm of [false, true]) {
      const visit = new Visit()
      go(visit, 0.1)
      const forward = { ...rest, forward: 1 }
      // A hop goes by the stick being pushed over again.
      const push = (seconds: number) => {
        for (let i = 0; i < seconds * 2; i++) {
          go(visit, 0.4, forward, calm)
          go(visit, 0.1, calm ? rest : forward, calm)
        }
      }
      push(1)
      expect(distance(visit.eyes!, avatar)).toBeGreaterThan(personalSpace - 0.01)
      const before = heading(avatar, visit.eyes!)
      push(5)
      // Past it, and as far as the wall behind.
      expect(Math.abs(delta(before, heading(avatar, visit.eyes!)))).toBeGreaterThan(2)
      expect(free(visit.eyes!, area)).toBe(true)
      // Back in front of it they are stopped again.
      visit.recenter()
      go(visit, 0.1)
      push(1)
      expect(distance(visit.eyes!, avatar)).toBeGreaterThan(personalSpace - 0.01)
    }
  })

  test('never glides for somebody who asks for less motion, or against a wall', () => {
    const calm = new Visit()
    for (let i = 0; i < 40; i++) {
      go(calm, 1 / 72, { ...rest, forward: -1 }, true)
      expect(calm.gliding).toBe(false)
    }
    const visit = new Visit()
    go(visit, 8, { ...rest, forward: -1 })
    expect(free(visit.eyes!, area)).toBe(true)
    expect(visit.gliding).toBe(false)
  })
})

test.each(SCENES)('an avatar who follows never shuts its visitor in: $id', ({ stage }) => {
  const { floor, start } = stage
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const [xs, zs] = [floor.bounds.flat().map((p) => p.x), floor.bounds.flat().map((p) => p.z)]
  const among = (values: number[]) =>
    Math.min(...values) + random() * (Math.max(...values) - Math.min(...values))
  const director = new Director(stage, { random })
  const visit = new Visit()
  const dt = 1 / 30
  const go = (toward?: Point) => {
    const { position, yaw } = director
    const look = toward && visit.eyes ? heading(visit.eyes, toward) - visit.origin.yaw : start.yaw
    const sticks = { right: 0, forward: toward ? 1 : 0, turn: 0 }
    visit.update({ x: 0, y: 1.6, z: 0, yaw: look }, sticks, dt, false, { ...position, yaw }, floor)
    const { x, z, yaw: looking } = visit.eyes!
    director.tick(dt, { viewer: { x, z }, look: looking, area: floor })
  }
  go()
  director.order({ do: 'follow' })
  let ways = 0
  for (let i = 0; i < 400 && ways < 25; i++) {
    const goal = { x: among(xs), z: among(zs) }
    const way = free(goal, floor) ? route(visit.eyes!, goal, floor).slice(1) : []
    if (!way.length || distance(goal, visit.eyes!) < 1.2) continue
    ways++
    for (const point of way) {
      let frames = 0
      while (distance(visit.eyes!, point) > 0.12 && frames < 600) {
        go(point)
        frames++
      }
      expect(frames).toBeLessThan(600)
    }
    for (let rest = 0; rest < 30; rest++) go()
  }
  expect(ways).toBe(25)
})
