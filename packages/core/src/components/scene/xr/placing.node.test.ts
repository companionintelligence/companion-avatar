import { describe, expect, test } from 'vitest'
import { distance, free, route, type Point, type Surface } from '@ci-avatar/engine/walk'
import {
  FloorHits,
  Pointing,
  RingHolder,
  Taps,
  chooseSpot,
  onFloor,
  openFloor,
  pointedAt,
  withinReach
} from './placing'

const rect = (x: number, z: number, w: number, d: number): Point[] => [
  { x: x - w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z - d / 2 },
  { x: x + w / 2, z: z + d / 2 },
  { x: x - w / 2, z: z + d / 2 }
]
const table: Surface = {
  label: 'table',
  upright: false,
  points: rect(0, -2, 1.4, 0.8).map((p) => ({ ...p, y: 0.75 }))
}
const wall: Surface = {
  label: 'wall',
  upright: true,
  points: [
    { x: -3, y: 0, z: -4 },
    { x: 3, y: 0, z: -4 },
    { x: 3, y: 2.6, z: -4 },
    { x: -3, y: 2.6, z: -4 }
  ]
}
const eye = { x: 0, y: 1.6, z: 0 }
const toward = (x: number, y: number, z: number) => {
  const [dx, dy, dz] = [x - eye.x, y - eye.y, z - eye.z]
  const length = Math.hypot(dx, dy, dz)
  return { from: eye, toward: { x: dx / length, y: dy / length, z: dz / length } }
}

describe('pointing', () => {
  test('finds the floor under a ray, and nothing for one that is level or goes up', () => {
    expect(onFloor(toward(1, 0, -2))).toMatchObject({ x: expect.closeTo(1), z: expect.closeTo(-2) })
    expect(onFloor(toward(0, 1.6, -2))).toBeUndefined()
    expect(onFloor(toward(0, 2, -2))).toBeUndefined()
  })

  test('at a table means the table, not the floor behind it', () => {
    const spot = pointedAt(toward(0.2, 0.75, -2.1), [table, wall])
    expect(spot).toMatchObject({ x: expect.closeTo(0.2), z: expect.closeTo(-2.1) })
    // Past its edge the floor is what is pointed at.
    expect(pointedAt(toward(1.5, 0, -2.4), [table, wall])).toMatchObject({ x: expect.closeTo(1.5) })
  })

  test('at a wall means the floor in front of it', () => {
    expect(pointedAt(toward(1, 1.4, -4), [table, wall])).toMatchObject({
      x: expect.closeTo(1),
      z: expect.closeTo(-4)
    })
    // Over the top of a low one, the ray goes on.
    const low = { ...wall, points: wall.points.map((p) => ({ ...p, y: p.y / 4 })) }
    expect(pointedAt(toward(0, 1, -4), [low])?.z).toBeLessThan(-10)
  })
})

test('pointing through a marked door means the floor of the next room', () => {
  const door: Surface = {
    label: 'door',
    upright: true,
    points: [
      { x: 0.6, y: 0, z: -3.95 },
      { x: 1.5, y: 0, z: -3.95 },
      { x: 1.5, y: 2.1, z: -3.95 },
      { x: 0.6, y: 2.1, z: -3.95 }
    ]
  }
  const next = toward(1.3, 0, -5)
  expect(pointedAt(next, [wall, door])).toMatchObject({ x: expect.closeTo(1.3), z: expect.closeTo(-5) })
  expect(pointedAt(next, [wall])).toMatchObject({ z: expect.closeTo(-4) })
  // Beside the door, and over it, the wall is still a wall.
  expect(pointedAt(toward(-1, 0, -5), [wall, door])).toMatchObject({ z: expect.closeTo(-4) })
  expect(pointedAt(toward(1, 2.4, -4), [wall, door])).toMatchObject({ z: expect.closeTo(-4) })
})

test('a hand means a spot by staying on it, and not by passing over it', () => {
  const pointing = new Pointing()
  // Up from the floor by the feet to a spot, and still there, but for a tremor.
  for (let now = 0; now < 500; now += 16) expect(pointing.hold({ x: 0, z: -now / 200 }, now)).toBeUndefined()
  const spot = { x: 0, z: -2.5 }
  expect(pointing.hold(spot, 520)).toBeUndefined()
  expect(pointing.hold({ x: 0.1, z: -2.4 }, 700)).toBeUndefined()
  expect(pointing.hold({ x: 0.05, z: -2.45 }, 900)).toEqual({ x: 0.05, z: -2.45 })
  // And down again, which does not change what was meant.
  for (let now = 900; now < 1300; now += 16)
    expect(pointing.hold({ x: 0, z: -2.5 + (now - 900) / 200 + 0.3 }, now)).toBeUndefined()
})

describe('choosing a spot', () => {
  const visitor = { x: 1, z: 1 }

  test('keeps the avatar within reach, and out of the visitor', () => {
    expect(withinReach({ x: 1, z: -2 }, visitor)).toEqual({ x: 1, z: -2 })
    expect(distance(withinReach({ x: 1, z: 0.7 }, visitor), visitor)).toBeCloseTo(1.1)
    const far = withinReach({ x: 1, z: -40 }, visitor)
    expect(far).toMatchObject({ x: expect.closeTo(1), z: expect.closeTo(-4) })
  })

  test('takes the clear floor beside what is in the way', () => {
    const area = { bounds: [rect(0, -1, 7, 7)], objects: [table.points], circles: [] }
    const me = { x: 0, z: 0 }
    const spot = chooseSpot(toward(0.3, 0.75, -1.75), me, area, [table, wall])
    expect(spot.free).toBe(true)
    expect(free(spot, area)).toBe(true)
    expect(distance(spot, { x: 0.3, z: -1.75 })).toBeLessThan(0.61)
    expect(distance(spot, me)).toBeGreaterThan(1)
    // The middle of a wide one has no such floor near it.
    const wide = { ...table, points: rect(0, -2, 5, 2.4).map((p) => ({ ...p, y: 0.75 })) }
    const blocked = chooseSpot(toward(0, 0.75, -2), me, { ...area, objects: [wide.points] }, [wide])
    expect(blocked).toMatchObject({ free: false, x: expect.closeTo(0), z: expect.closeTo(-2) })
  })

  test('is straight ahead for somebody who looks level, and not at the horizon', () => {
    const open = { bounds: [], objects: [], circles: [] }
    const spot = chooseSpot(toward(0, 1.6, -9), { x: 0, z: 0 }, open, [], 2.6)
    expect(spot).toMatchObject({ free: true, x: expect.closeTo(0), z: expect.closeTo(-2.6) })
  })

  test('takes an unknown floor to be open around everybody on it, and a known one as it is', () => {
    const avatar = { x: 4, z: -3 }
    const area = openFloor({ bounds: [], objects: [rect(2.5, -1, 1, 1)], circles: [] }, [visitor, avatar])
    expect(free(avatar, area)).toBe(true)
    expect(route(avatar, visitor, area).length).toBeGreaterThan(2)
    const known = { bounds: [rect(0, 0, 5, 5)], objects: [], circles: [] }
    expect(openFloor(known, [visitor, avatar])).toBe(known)
  })
})

describe('the ring', () => {
  const [left, right] = [toward(-1, 0, -2), toward(1, 0, -2)]

  test('stays with one hand while both are held out, and goes to the one that presses', () => {
    const ring = new RingHolder()
    expect(ring.at(0)).toBeUndefined()
    ring.follow(1, left, 0)
    expect(ring.at(10)).toBe(left)
    ring.follow(2, right, 10, { right: true })
    ring.follow(1, left, 11)
    expect(ring.at(12)).toBe(right)
    ring.follow(1, left, 20, { press: true })
    ring.follow(2, right, 21, { right: true })
    expect(ring.at(22)).toBe(left)
  })

  test('is given up by a hand that points at it no longer', () => {
    const ring = new RingHolder()
    ring.follow(1, left, 0, { press: true })
    ring.follow(2, right, 400, { right: true })
    expect(ring.at(400)).toBe(right)
    expect(ring.at(900)).toBeUndefined()
  })
})

describe('the floor from hit tests', () => {
  test('waits for a few that agree', () => {
    const hits = new FloorHits()
    const found = [0.3, -0.02, 0.01, 0, 0, 0.01, -0.01, 0, 0.01, 0, 0, -0.01, 0].map((y) => hits.add(y, 1.5))
    expect(found.slice(0, 12).every((level) => level === undefined)).toBe(true)
    expect(found[12]).toBeCloseTo(0)
  })

  test('is never a table, and is found at any height the device puts it', () => {
    const hits = new FloorHits()
    for (let i = 0; i < 40; i++) expect(hits.add(0.75, 1.5)).toBeUndefined()
    let level: number | undefined
    for (let i = 0; i < 12; i++) level = hits.add(-1.42, 0.05)
    expect(level).toBeCloseTo(-1.42)
  })
})

describe('a tap on the room', () => {
  test('begins and ends there', () => {
    const taps = new Taps()
    taps.press(1)
    expect(taps.release(1)).toBe(true)
    // Letting go again is not another one, and neither is a press that began on the panel.
    expect(taps.release(1)).toBe(false)
  })

  test('is not one that has been to the panel, and leaves nothing behind for the next', () => {
    const taps = new Taps()
    taps.press(1)
    taps.leave(1)
    expect(taps.release(1)).toBe(false)
  })

  test('is one for two hands that press together, and the other hand cannot take it away', () => {
    const taps = new Taps()
    taps.press(1)
    taps.press(2)
    taps.leave(1)
    expect([taps.release(1), taps.release(2)]).toEqual([false, true])
  })
})
