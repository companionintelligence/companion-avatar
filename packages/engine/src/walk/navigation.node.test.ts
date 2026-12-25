import { describe, expect, test } from 'vitest'
import {
  Walker,
  clear,
  delta,
  distance,
  free,
  heading,
  personalSpace,
  route,
  step,
  type Area,
  type Motion,
  type Point
} from './navigation'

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

  /** The view of a headset, of slim glasses and of two phones held upright: how far each shows to a side, radians. */
  const views = { headset: 0.95, glasses: 0.6, 'wide phone': 0.38, phone: 0.28 }
  const open: Area = { bounds: [box(0, 20, 60, 100)], objects: [], circles: [] }
  /** A place so far before the avatar's feet. */
  const ahead = ({ position, yaw }: Walker, far: number): [number, number] => {
    const { x, z } = step(position, yaw, far)
    return [x, z]
  }
  /** How far off straight ahead the avatar is for a visitor who looks this way, radians. */
  const off = (walker: Walker, visitor: Point, look: number) =>
    Math.abs(delta(look, heading(visitor, walker.position)))

  test.each(
    Object.entries(views).flatMap(([device, view]) =>
      Object.entries({ front: { x: 0.2, z: 1.6 }, side: { x: 1.3, z: 0 }, back: { x: -0.2, z: -1.9 } }).map(
        ([where, from]) => [device, where, view, from] as const
      )
    )
  )('comes along where a %s shows it, from the %s of a visitor who walks', (_, _where, view, from) => {
    const walker = follower()
    walker.position = from
    walker.yaw = heading(from, { x: 0, z: 0 })
    const visitor = { x: 0, z: 0 }
    let speed = 0
    for (let t = 0; t < 14; t += 1 / 60) {
      if (t > 1) visitor.z += 0.8 / 60
      walker.tick(1 / 60, open, visitor, 0, view)
      expect(distance(walker.position, visitor)).toBeGreaterThan(0.8)
      if (t > 9) {
        expect(off(walker, visitor, 0)).toBeLessThan(view)
        expect(distance(walker.position, visitor)).toBeLessThan(1.8)
        // Side by side they go the same way at an even pace.
        expect(Math.abs(delta(walker.yaw, 0))).toBeLessThan(0.1)
        expect(walker.speed).toBeCloseTo(0.8, 1)
        expect(Math.abs(walker.speed - speed)).toBeLessThan(0.02)
      }
      speed = walker.speed
    }
    // When the visitor stops, it takes a last step and turns to them.
    let braked = 0
    for (let t = 0; t < 4; t += 1 / 60) {
      walker.tick(1 / 60, open, visitor, 0, view)
      braked = Math.max(braked, speed - walker.speed)
      speed = walker.speed
    }
    expect(braked).toBeLessThan(0.08)
    expect(walker.status).toBe('Beside you')
    expect(walker.speed).toBe(0)
    expect(off(walker, visitor, 0)).toBeLessThan(view + 0.1)
    expect(Math.abs(delta(walker.yaw, heading(walker.position, visitor)))).toBeLessThan(0.05)
  })

  test('keeps to the side it is on, and changes over behind the visitor when there is no room on it', () => {
    const walker = follower()
    walker.position = { x: 1.2, z: 0 }
    const visitor = { x: 0, z: 0 }
    // A long wardrobe on the left, from four metres on.
    const area: Area = { ...open, objects: [box(1.9, 9, 2.6, 10)] }
    const sides: number[] = []
    for (let t = 0; t < 14; t += 1 / 60) {
      if (t > 1) visitor.z += 0.8 / 60
      const before = walker.position.x
      walker.tick(1 / 60, area, visitor, 0)
      if (before > 0 !== walker.position.x > 0) expect(walker.position.z).toBeLessThan(visitor.z)
      sides.push(Math.sign(walker.position.x))
    }
    expect(sides[180]).toBe(1)
    expect(sides.at(-1)).toBe(-1)
    // Once across, and not to and fro.
    expect(sides.filter((side, i) => i && side !== sides[i - 1])).toHaveLength(1)
    expect(off(walker, visitor, 0)).toBeLessThan(views.headset)
  })

  test('goes on ahead where there is no room for two side by side', () => {
    const walker = follower()
    walker.position = { x: 0.2, z: 1.6 }
    walker.yaw = Math.PI
    const visitor = { x: 0, z: 0 }
    for (let t = 0; t < 12; t += 1 / 60) {
      if (t > 1) visitor.z += 1 / 60
      walker.tick(1 / 60, corridor(), visitor, 0)
      expect(distance(walker.position, visitor)).toBeGreaterThan(0.8)
      if (t > 6) {
        expect(walker.status).toBe('Following')
        expect(walker.position.z - visitor.z).toBeGreaterThan(1.4)
        expect(walker.position.z - visitor.z).toBeLessThan(1.9)
      }
    }
    run(walker, 5, corridor(), () => visitor)
    expect(walker.status).toBe('Beside you')
    expect(Math.abs(delta(walker.yaw, heading(walker.position, visitor)))).toBeLessThan(0.05)
  })

  test.each(
    Object.entries(views).flatMap(([device, view]) =>
      [0.7, 1, 1.3].map((pace) => [device, pace, view] as const)
    )
  )(
    'goes evenly in a passage, however the steps of somebody with a %s swing: %f m a second',
    (_, pace, view) => {
      const walker = follower()
      walker.position = { x: 0.2, z: 1.6 }
      walker.yaw = Math.PI
      let gone = 0
      let speed = 0
      let status = ''
      let said = 0
      let across = 0
      for (let t = 0; t < 14; t += 1 / 60) {
        const swing = t > 1 ? 1 : 0
        gone += (swing * pace) / 60
        const visitor = {
          x: swing * 0.03 * Math.sin(5.7 * t),
          z: gone + swing * 0.015 * Math.sin(11.4 * t)
        }
        const { x } = walker.position
        walker.tick(1 / 60, corridor(), visitor, 0, view)
        if (walker.status !== status) said++
        status = walker.status
        // Never from one speed to another in no time, and never at a stand once it has set off.
        expect(speed - walker.speed).toBeLessThan(0.08)
        expect(walker.speed - speed).toBeLessThan(0.14)
        speed = walker.speed
        if (t > 6) {
          expect(speed).toBeGreaterThan(pace / 2)
          expect(walker.position.z - visitor.z).toBeGreaterThan(0.9)
          if (x > 0 !== walker.position.x > 0) across++
        }
      }
      expect(said).toBeLessThan(7)
      expect(across).toBeLessThan(4)
    }
  )

  /** Somebody who goes straight on, with the swing of their steps. */
  const swinging = (gone: number, t: number) => ({
    x: 0.025 * Math.sin(3.5 * t),
    z: gone + 0.012 * Math.sin(7 * t)
  })

  test.each(
    Object.entries(views).flatMap(([device, view]) => [0.2, 0.3].map((pace) => [device, pace, view] as const))
  )('stays where a %s shows it beside somebody who goes slowly: %f m a second', (_, pace, view) => {
    const walker = follower()
    walker.position = { x: 1, z: 1.2 }
    let shown = 0
    let frames = 0
    let stops = 0
    for (let t = 0; t < 30; t += 1 / 60) {
      const visitor = swinging(pace * t, t)
      const { speed } = walker
      walker.tick(1 / 60, open, visitor, 0, view)
      if (t < 5) continue
      frames++
      if (off(walker, visitor, 0) < view) shown++
      if (speed > 0.02 && walker.speed <= 0.02) stops++
    }
    expect(shown / frames).toBeGreaterThan(0.95)
    expect(stops).toBeLessThan(3)
  })

  test.each(
    Object.entries(views).flatMap(([device, view]) =>
      [0.5, 1, 1.3].map((pace) => [device, pace, view] as const)
    )
  )('stops where a %s shows it when somebody does who walks %f m a second', (_, pace, view) => {
    const walker = follower()
    walker.position = { x: 1, z: 1.2 }
    let visitor = swinging(0, 0)
    for (let t = 0; t < 9; t += 1 / 60) walker.tick(1 / 60, open, (visitor = swinging(pace * t, t)), 0, view)
    const { travelled } = walker
    for (let t = 0; t < 8; t += 1 / 60) {
      walker.tick(1 / 60, open, visitor, 0, view)
      expect(off(walker, visitor, 0)).toBeLessThan(view)
    }
    // It does not walk on, and back again.
    expect(walker.travelled - travelled).toBeLessThan(0.6)
    expect(walker.status).toBe('Beside you')
  })

  test.each(Object.entries(views))(
    'comes to where a %s shows it from just outside the picture',
    (_, view) => {
      const walker = follower()
      walker.position = step({ x: 0, z: 0 }, view + 0.1, 1.5)
      for (let t = 0; t < 4; t += 1 / 60) walker.tick(1 / 60, open, { x: 0, z: 0 }, 0, view)
      expect(off(walker, { x: 0, z: 0 }, 0)).toBeLessThan(view)
    }
  )

  test.each(Object.entries(views))('is where a %s shows it after a step at a time', (_, view) => {
    const walker = follower()
    walker.position = { x: 1, z: 1.2 }
    const visitor = { x: 0, z: 0 }
    for (let i = 0; i < 13; i++) {
      const to = visitor.z + 0.3
      for (let t = 0; t < 2; t += 1 / 60) {
        visitor.z = Math.min(to, visitor.z + 0.6 / 60)
        walker.tick(1 / 60, open, visitor, 0, view)
      }
      expect(off(walker, visitor, 0)).toBeLessThan(view + 0.4)
    }
  })

  test.each([
    ['a headset on', 0.1, views.headset, 0.01],
    ['a phone close before them', 0.3, views.phone, 1.2],
    ['a phone held out', 0.45, views.phone, 1.5]
  ])('does not run round somebody who turns on the spot with %s', (_, arm, view, most) => {
    for (const turn of [Math.PI / 2, Math.PI])
      for (const long of [1, 3]) {
        const walker = follower()
        walker.position = step({ x: 0, z: 0 }, 0.1, arm + 1.45)
        let look = 0
        const watch = () => {
          const at = step({ x: 0, z: 0 }, look, arm)
          walker.tick(1 / 60, open, at, look, view, view < 0.5)
        }
        for (let t = 0; t < 5; t += 1 / 60) watch()
        const { travelled } = walker
        for (let t = 0; t < long + 4; t += 1 / 60) {
          look = Math.min(turn, (turn * t) / long)
          watch()
        }
        // On a phone that is further off now it comes a little nearer, and that is all.
        expect(walker.travelled - travelled).toBeLessThan(most)
      }
  })

  test.each([0.3, 0.4, 0.5])(
    'comes to rest while somebody who has stopped looks for it with a phone %f m before them',
    (arm) => {
      const walker = follower()
      walker.position = { x: 0.2, z: arm + 1.5 }
      const feet = { x: 0, z: 0 }
      let look = 0
      const watch = () => walker.tick(1 / 60, open, step(feet, look, arm), look, views.phone, true)
      for (let t = 0; t < 2; t += 1 / 60) watch()
      // They turn away from it and go three metres.
      for (let t = 0; t < 3; t += 1 / 60) {
        look = Math.min(Math.PI, look + 3 / 60)
        feet.z -= 1 / 60
        watch()
      }
      // Now they only turn, to have it in the picture again. The phone swings to a side as they do.
      for (let t = 0; t < 12; t += 1 / 60) {
        const to = delta(look, heading(feet, walker.position))
        if (Math.abs(to) > 0.12) look += (Math.sign(to) * Math.min(1.2, 3 * Math.abs(to))) / 60
        const { travelled } = walker
        watch()
        if (t > 8) expect(walker.travelled).toBe(travelled)
      }
      expect(off(walker, step(feet, look, arm), look)).toBeLessThan(views.phone)
    }
  )

  test.each(
    (['headset', 'glasses'] as const).flatMap((device) =>
      [0.5, 0.7].flatMap((far) => [2, 2.6, Math.PI].map((turn) => [device, far, turn] as const))
    )
  )('comes before the eyes of somebody with a %s who goes %f m as they turn by %f', (device, far, turn) => {
    const view = views[device]
    const walker = follower()
    walker.position = { x: 0.1, z: 1.6 }
    let feet = { x: 0, z: 0 }
    let look = 0
    const watch = () => walker.tick(1 / 60, open, step(feet, look, 0.1), look, view)
    for (let t = 0; t < 2; t += 1 / 60) watch()
    for (let t = 0; t < 1; t += 1 / 60) {
      look = turn * Math.min(1, t * 1.2)
      feet = step({ x: 0, z: 0 }, turn, far * t)
      watch()
    }
    for (let t = 0; t < 8; t += 1 / 60) watch()
    expect(off(walker, step(feet, look, 0.1), look)).toBeLessThan(view)
  })

  /** Somebody goes round a bend a metre a second, and looks where they go. */
  const round = (bend: number, arm: number, tick: (at: Point, look: number, settled: boolean) => void) => {
    let feet = { x: 0, z: 0 }
    for (let t = 0; t < 14; t += 1 / 60) {
      const way = t / bend
      feet = step(feet, way, 1 / 60)
      tick(step(feet, way, arm), way, t > 4)
    }
  }

  test.each([2.5, 4, 6, -2.5, -4, -6])('goes evenly round a bend of %f m beside somebody', (bend) => {
    const walker = follower()
    walker.position = { x: 0.95, z: 1.1 }
    round(bend, 0.1, (at, look, settled) => {
      const { yaw } = walker
      walker.tick(1 / 60, open, at, look, views.headset)
      // Its body turns with the bend, and neither back nor on its heel.
      if (settled) expect(Math.abs(delta(yaw, walker.yaw) * 60 - 1 / bend)).toBeLessThan(0.4)
    })
  })

  test.each([6, -6])('stays in the picture of a phone round a bend of %f m', (bend) => {
    const walker = follower()
    // On the inside of the bend.
    walker.position = { x: 0.3 * Math.sign(bend), z: 1.9 }
    let shown = 0
    let frames = 0
    round(bend, 0.4, (at, look, settled) => {
      walker.tick(1 / 60, open, at, look, views.phone, true)
      if (!settled) return
      frames++
      if (off(walker, at, look) < views.phone) shown++
    })
    expect(shown / frames).toBeGreaterThan(0.8)
  })

  test.each(Object.entries(views))('stays where a %s shows it across a table', (_, view) => {
    const visitor = { x: 0, z: 0 }
    for (const before of [0.35, 0.55, 0.8])
      for (const from of [
        { x: 0.3, z: -1.6 },
        { x: -1.4, z: -0.6 }
      ]) {
        const walker = follower()
        walker.position = from
        const table: Area = { ...open, objects: [box(0, before + 0.35, 1.2, 0.7)] }
        let came = false
        for (let t = 0; t < 16; t += 1 / 60) {
          walker.tick(1 / 60, table, visitor, 0, view)
          if (came) expect(off(walker, visitor, 0)).toBeLessThan(view)
          came ||= walker.speed === 0 && off(walker, visitor, 0) < view
        }
        expect(came).toBe(true)
      }
  })

  test('faces a visitor who has it before a wall, where it cannot get away from them', () => {
    const hall: Area = { bounds: [box(0, 0, 1.4, 8)], objects: [], circles: [] }
    const walker = follower()
    walker.position = { x: 0.2, z: -0.9 }
    const visitor = { x: 0, z: -2.4 }
    run(walker, 3, hall, () => visitor)
    // On down the hall together, until the visitor stops a little before its end.
    run(walker, 12, hall, () => ({ x: 0, z: (visitor.z = Math.min(3.2, visitor.z + 1 / 60)) }))
    expect(distance(walker.position, visitor)).toBeLessThan(personalSpace)
    expect(Math.abs(delta(walker.yaw, heading(walker.position, visitor)))).toBeLessThan(0.1)
  })

  test('does not stop dead when the visitor turns round, nor turn on its heel', () => {
    for (const pace of [0.8, 1.3]) {
      const walker = follower()
      walker.position = { x: 1.2, z: 0.8 }
      const visitor = { x: 0, z: 0 }
      let speed = 0
      for (let t = 0; t < 20; t += 1 / 60) {
        const back = t % 10 > 5
        visitor.z += ((back ? -1 : 1) * pace) / 60
        walker.tick(1 / 60, open, visitor, back ? Math.PI : 0)
        expect(speed - walker.speed).toBeLessThan(0.08)
        speed = walker.speed
      }
    }
  })

  test.each([0.35, 0.5, 0.8])('slows down before what comes into its way %f m ahead', (far) => {
    // At other moments of its looking ahead, which it does three times a second.
    for (const when of [2, 2.1, 2.2, 2.3]) {
      const walker = follower()
      const visitor = { x: 0, z: 7 }
      let area = open
      let speed = 0
      for (let t = 0; t < 14; t += 1 / 60) {
        if (area === open && t > when) {
          const [x, z] = ahead(walker, 0.3 + far + 0.2)
          area = { ...open, objects: [box(x, z, 1.4, 0.4)] }
        }
        walker.tick(1 / 60, area, visitor, Math.PI)
        expect(free(walker.position, area)).toBe(true)
        expect(speed - walker.speed).toBeLessThan(0.08)
        speed = walker.speed
      }
      expect(walker.status).toBe('Beside you')
    }
  })

  test('stands further off where furniture takes the best places, and does not wait behind the visitor', () => {
    const walker = follower()
    walker.position = { x: 0, z: -1.6 }
    const visitor = { x: 0, z: 0 }
    const at = (angle: number) => step(visitor, angle, 1.42)
    const area: Area = {
      ...open,
      objects: [-0.83, 0.83].map((side) => box(at(side).x, at(side).z, 0.3, 0.3))
    }
    run(walker, 8, area, () => visitor)
    expect(walker.status).toBe('Beside you')
    expect(off(walker, visitor, 0)).toBeLessThan(views.headset)
  })

  /** Two rooms side by side with a thin wall between them, which has its only gap at the lower end. */
  const joined = (long: number): Area => ({
    bounds: [
      [
        { x: -4, z: -4 },
        { x: 4, z: -4 },
        { x: 4, z: long },
        { x: 0.05, z: long },
        { x: 0.05, z: -2 },
        { x: -0.05, z: -2 },
        { x: -0.05, z: long },
        { x: -4, z: long }
      ]
    ],
    objects: [],
    circles: []
  })

  test('comes into view on the visitor’s side of a wall, though the floor behind it is nearer', () => {
    const walker = follower()
    walker.position = { x: -0.6, z: -2.4 }
    run(walker, 8, joined(4), () => ({ x: 0.6, z: 0 }))
    expect(walker.position.x).toBeGreaterThan(0)
    expect(walker.status).toBe('Beside you')
  })

  test('does not walk along behind a wall, but comes through the gap', () => {
    const walker = follower()
    walker.position = { x: -0.5, z: -1 }
    // So close to the wall that the place beside them is behind it.
    const visitor = { x: 0.5, z: -1.6 }
    run(walker, 8, joined(12), () => {
      visitor.z += 0.8 / 60
      return visitor
    })
    run(walker, 6, joined(12), () => visitor)
    expect(walker.position.x).toBeGreaterThan(0)
    expect(distance(walker.position, visitor)).toBeLessThan(1.87)
  })

  test('does not go all round the house to where it is seen a little better', () => {
    const walker = follower()
    walker.position = { x: 0, z: -1.4 }
    // Two long shelves with the visitor in between, who fills the way.
    const area: Area = { bounds: [box(0, 0, 12, 12)], objects: [], circles: [] }
    area.objects = [box(-0.95, 0, 0.3, 9), box(0.95, 0, 0.3, 9)]
    run(walker, 8, area, () => ({ x: 0, z: 0 }))
    expect(walker.position).toEqual({ x: 0, z: -1.4 })
    expect(walker.status).toBe('Beside you')
  })

  test('finds another way into view when something comes to stand in the one it has', () => {
    const walker = follower()
    walker.position = { x: -0.2, z: -1.9 }
    const visitor = { x: 0, z: 0 }
    let area = open
    let speed = 0
    for (let t = 0; t < 12; t += 1 / 60) {
      if (area === open && walker.speed > 1)
        area = { ...open, objects: [box(...ahead(walker, 0.9), 0.5, 0.5)] }
      walker.tick(1 / 60, area, visitor, 0)
      expect(speed - walker.speed).toBeLessThan(0.08)
      speed = walker.speed
    }
    expect(area).not.toBe(open)
    expect(walker.status).toBe('Beside you')
    expect(off(walker, visitor, 0)).toBeLessThan(views.headset)
  })

  test('stays before the eyes of somebody who walks backwards', () => {
    const walker = follower()
    walker.position = { x: 0, z: 1.5 }
    const visitor = { x: 0, z: 0 }
    for (let t = 0; t < 10; t += 1 / 60) {
      // Looking at it all the while, and going away from it.
      if (t > 1) visitor.z -= 0.6 / 60
      walker.tick(1 / 60, open, visitor, 0)
      expect(off(walker, visitor, 0)).toBeLessThan(0.3)
    }
    expect(walker.position.z).toBeLessThan(-2)
  })

  test.each([
    ['in the way', 'steps aside', { x: 0, z: 1.5 }, 0.84],
    ['behind them', 'comes round', { x: 0.1, z: -1.5 }, 0.84],
    ['beside them', 'stays', { x: 1.2, z: 0.6 }, undefined]
  ])('asked along by somebody who has it %s, it %s', (_, _what, from, ends) => {
    const walker = new Walker(from, heading(from, { x: 0, z: 0 }))
    walker.yields = true
    const visitor = { x: 0, z: 0 }
    for (let t = 0; t < 1; t += 1 / 60) walker.tick(1 / 60, open, visitor, 0)
    walker.command('Follow')
    run(walker, 6, open, () => visitor)
    expect(walker.status).toBe('Beside you')
    if (ends) expect(off(walker, visitor, 0)).toBeCloseTo(ends, 1)
    else expect(walker.position).toEqual(from)
    // Who only looks round does not send it on.
    const there = { ...walker.position }
    for (let t = 0; t < 6; t += 1 / 60) walker.tick(1 / 60, open, visitor, t)
    expect(walker.position).toEqual(there)
  })

  test('comes to where a visitor sees it who has come through a door and stopped', () => {
    const walker = follower()
    walker.position = { x: 0, z: -1.6 }
    const visitor = { x: 0, z: 0 }
    // The way is a metre wide for the first seven metres, and then there is a room.
    const area: Area = { ...open, objects: [box(-3, 0, 5, 14), box(3, 0, 5, 14)] }
    for (let t = 0; t < 11; t += 1 / 60) {
      if (visitor.z < 8.4) visitor.z += 1 / 60
      walker.tick(1 / 60, area, visitor, 0)
      // Behind them on the way, and evenly.
      if (t > 3 && t < 7) expect(visitor.z - walker.position.z).toBeCloseTo(1.45, 0)
    }
    run(walker, 5, area, () => visitor)
    expect(off(walker, visitor, 0)).toBeLessThan(views.headset + 0.4)
    expect(walker.status).toBe('Beside you')
  })

  test('on a flat screen nothing of this happens, where the visitor is only a camera', () => {
    const walker = follower()
    walker.solid = false
    walker.position = { x: 0, z: 1.5 }
    run(walker, 4, open, () => ({ x: 0, z: 0 }))
    expect(walker.position).toEqual({ x: 0, z: 1.5 })
  })

  test('on a flat screen it stands still while the view is dragged round it', () => {
    const walker = follower()
    walker.solid = false
    for (let t = 0; t < 9; t += 1 / 60) {
      const camera = step({ x: 0, z: 0 }, Math.min(t, 4) * 0.8, 1.7)
      walker.tick(1 / 60, open, camera, heading(camera, walker.position))
      expect(walker.position).toEqual({ x: 0, z: 0 })
    }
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

test.each<[Motion, number]>([
  ['Stay', 0.7],
  ['Stay', 1],
  ['Stay', 1.3],
  ['Follow', 0.7],
  ['Follow', 1],
  ['Follow', 1.3]
])('gets out of the way of somebody who walks right at it: %s, %f m a second', (mode, pace) => {
  for (const x of [0, 0.02, -0.3, 0.6]) {
    const walker = new Walker({ x, z: 2 }, Math.PI)
    walker.yields = true
    walker.command(mode)
    const visitor = { x: 0, z: 0 }
    const area: Area = { bounds: [box(0, 5, 8, 20)], objects: [], circles: [] }
    let nearest = Infinity
    for (let t = 0; t < 7; t += 1 / 60) {
      visitor.z += pace / 60
      const before = { ...walker.position }
      walker.tick(1 / 60, area, visitor, 0)
      nearest = Math.min(nearest, distance(walker.position, visitor))
      // Quickly, but in steps.
      expect(distance(before, walker.position)).toBeLessThan(1.65 / 60)
    }
    expect(nearest, `from ${x}`).toBeGreaterThan(0.75)
    // The visitor has got past, or it has come along.
    if (mode === 'Stay') expect(visitor.z - walker.position.z).toBeGreaterThan(0.5)
  }
})

test('steps off to a side for somebody who walks right at it when a wall is behind it', () => {
  for (const x of [0, 0.1, -0.3]) {
    const walker = new Walker({ x, z: 2.69 }, Math.PI)
    walker.yields = true
    const visitor = { x: 0, z: -1 }
    let nearest = Infinity
    for (let t = 0; t < 6; t += 1 / 60) {
      visitor.z = Math.min(2.5, visitor.z + 1 / 60)
      walker.tick(1 / 60, room([]), visitor, 0)
      nearest = Math.min(nearest, distance(walker.position, visitor))
    }
    expect(nearest, `from ${x}`).toBeGreaterThan(0.6)
  }
})

test.each([0.9, 1.1, 1.4, 1.8])('is not driven into a hall %f m wide that ends', (wide) => {
  // The hall is two and a half metres long, behind the middle of a wall.
  const w = wide / 2
  const outline = [box(0, 0, 5, 4)[0], box(0, 0, 5, 4)[1], { x: 2.5, z: 2 }, { x: w, z: 2 }, { x: w, z: 4.5 }]
  const mirrored = [
    { x: -w, z: 4.5 },
    { x: -w, z: 2 },
    { x: -2.5, z: 2 }
  ]
  const area: Area = { bounds: [[...outline, ...mirrored]], objects: [], circles: [] }
  for (const pace of [0.7, 1, 1.39])
    for (const x of [0, 0.1, -0.25]) {
      const walker = new Walker({ x, z: 0 }, Math.PI)
      walker.yields = true
      walker.command('Follow')
      // Right at the avatar, and on to the end of the hall.
      const visitor = { x: 0, z: -1.6 }
      let nearest = Infinity
      for (let t = -1; t < 14; t += 1 / 60) {
        if (t > 0) visitor.z = Math.min(3.4, visitor.z + pace / 60)
        walker.tick(1 / 60, area, visitor, 0)
        nearest = Math.min(nearest, distance(walker.position, visitor))
      }
      expect(nearest, `from ${x}, ${pace} m a second`).toBeGreaterThan(0.7)
      expect(walker.status).toBe('Beside you')
    }
})

test('stands still for somebody who will pass it by', () => {
  // Its back to a wall. To run along that wall would only put it in their way again.
  const walker = new Walker({ x: 2.69, z: 0 }, -Math.PI / 2)
  walker.yields = true
  for (let t = 0; t < 5; t += 1 / 60) {
    walker.tick(1 / 60, room([]), { x: 1.86, z: t - 2.6 }, 0)
    expect(distance(walker.position, { x: 2.69, z: 0 })).toBeLessThan(0.02)
  }
})

test('runs out of the way of somebody who walks at the wall behind it, and does not stop dead there', () => {
  const walker = new Walker({ x: 2.69, z: -1 })
  walker.yields = true
  let visitor = { x: 1.6, z: -1.5 }
  let speed = 0
  let fastest = 0
  for (let t = 0; t < 5; t += 1 / 60) {
    if (t < 2) visitor = step(visitor, 0.6, 1 / 60)
    walker.tick(1 / 60, room([]), visitor, 0.6)
    expect(speed - walker.speed).toBeLessThan(0.08)
    speed = walker.speed
    fastest = Math.max(fastest, speed)
  }
  expect(fastest).toBeGreaterThan(1)
  expect(speed).toBe(0)
  expect(distance(walker.position, visitor)).toBeGreaterThan(0.86)
})

test('goes as far off as a corner allows', () => {
  // Between two cupboards at a wall, where there are 90 cm to stand on.
  const corner: Area = {
    bounds: [box(0, 0, 3, 6)],
    objects: [box(1, 2.3, 1, 1), box(1, -0.2, 1, 1)],
    circles: []
  }
  const walker = new Walker({ x: 1.19, z: 1 }, -Math.PI / 2)
  walker.yields = true
  const visitor = { x: 0.85, z: 1 }
  for (let t = 0; t < 6; t += 1 / 60) walker.tick(1 / 60, corner, visitor, Math.PI / 2)
  expect(distance(walker.position, visitor)).toBeGreaterThan(0.5)
})

test('makes room once for somebody who comes a little too near, and not again at every breath', () => {
  const walker = new Walker({ x: 0, z: 0 })
  walker.yields = true
  const said: string[] = []
  let farthest = 0
  const stand = (seconds: number, z: (t: number) => number) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      walker.tick(1 / 60, room([]), { x: 0, z: z(t) }, Math.PI)
      farthest = Math.max(farthest, -walker.position.z)
      if (walker.status !== said.at(-1)) said.push(walker.status)
    }
  }
  stand(1, () => 1)
  // Somebody who stands is never quite still.
  stand(8, (t) => 0.84 + 0.015 * Math.sin(2 * t))
  expect(said.filter((status) => status === 'Giving you space')).toHaveLength(1)
  expect(walker.position.z).toBeLessThan(-0.08)
  // It has come to a stand going back, and not with a last step toward them.
  const there = { ...walker.position }
  stand(2, () => 0.84)
  expect(walker.position).toEqual(there)
  expect(farthest).toBe(-there.z)
  // Who comes on slowly, half a metre in all, is given room a few times.
  stand(10, (t) => 0.84 - 0.05 * t)
  expect(said.filter((status) => status === 'Giving you space').length).toBeLessThan(8)
  expect(distance(walker.position, { x: 0, z: 0.34 })).toBeGreaterThan(0.86)
})

test.each<Motion>(['Stay', 'Follow'])(
  'does not go through a wall to the only floor that is known: %s',
  (mode) => {
    // Ten centimetres of wall between two rooms, and the visitor has gone into the other one.
    const near = { bounds: [box(0, 0, 4, 4)], objects: [], circles: [] }
    const far = { bounds: [box(0, 4.1, 4, 4)], objects: [], circles: [] }
    const walker = new Walker({ x: 1.2, z: 1.7 })
    walker.yields = true
    for (let t = 0; t < 1; t += 1 / 60) walker.tick(1 / 60, near, { x: 0, z: 1.2 }, 0)
    walker.command(mode)
    for (let t = 0; t < 20; t += 1 / 60) {
      walker.tick(1 / 60, far, { x: 0, z: 4 }, 0)
      expect(walker.position.z).toBeLessThan(2)
    }
    // An outline that was only drawn anew, a little further in, is another matter.
    const drawn = { ...near, bounds: [box(0, 0, 4, 3.3)] }
    walker.command(mode)
    for (let t = 0; t < 4; t += 1 / 60) walker.tick(1 / 60, drawn, { x: 0, z: -1 }, Math.PI)
    expect(free(walker.position, drawn)).toBe(true)
  }
)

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
