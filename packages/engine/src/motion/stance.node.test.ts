import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { sides, type Side } from './figure'
import { Stance, type Footing, type Place } from './stance'

const FRAME = 1 / 60
const UP = new Vector3(0, 1, 0)
const still: Place = { x: 0, z: 0, yaw: 0 }
/** An ankle over the one spot its foot stands on, `x` to the left and `z` ahead of the body. */
const footing = (x: number, z = 0): Footing => ({
  at: new Vector3(x, 0, z),
  rolled: new Vector3(),
  ankle: new Vector3(x, 0.1, z),
  heading: 0,
  low: 0
})
const high = ({ ankle }: Footing) => ankle.y - 0.1

/** How far each foot moves over the floor of the room while it is on it, and how much its speed changes in a frame. */
const watch = () => {
  const most = { skated: 0, high: 0, jerk: 0 }
  const last: Partial<Record<Side, { place: Vector3; high: number; step?: Vector3 }>> = {}
  const look = (wanted: Record<Side, Footing>, { x, z, yaw }: Place) => {
    const heights = sides.map((side) => {
      const place = wanted[side].ankle.clone().applyAxisAngle(UP, yaw).add(new Vector3(x, 0, z))
      const now = { place, high: high(wanted[side]) }
      const before = last[side]
      const step = before && place.clone().sub(before.place)
      if (step && Math.max(now.high, before.high) < 0.003)
        most.skated = Math.max(most.skated, Math.hypot(step.x, step.z))
      if (step && before.step) most.jerk = Math.max(most.jerk, step.distanceTo(before.step))
      last[side] = { ...now, step }
      return now.high
    })
    most.high = Math.max(most.high, Math.min(...heights))
  }
  return { most, look }
}

describe('Stance', () => {
  it('lifts a foot off and puts it down without a jerk', () => {
    const stance = new Stance()
    const { most, look } = watch()
    const places: number[] = []
    let highest = 0
    // The pose stands still, and then a hand's breadth to the side of where it was.
    for (let i = 0; i < 90; i++) {
      const aside = i < 10 ? 0 : 0.1
      const wanted = { left: footing(0.1 + aside), right: footing(-0.1 + aside) }
      stance.settle(FRAME, wanted, still, 1)
      if (i > 1) look(wanted, still)
      highest = Math.max(highest, high(wanted.left))
      places.push(wanted.left.ankle.x)
    }
    expect(places[10]).toBeCloseTo(0.1, 3)
    expect(places.at(-1)).toBeCloseTo(0.2, 3)
    expect(highest).toBeGreaterThan(0.035)
    // A knee that is almost straight moves four times as far as its foot is lifted, so a foot that sets off at full
    // speed throws it forward.
    expect(most.jerk).toBeLessThan(0.003)
  })

  it('steps round with a body that turns, one foot at a time, and neither skates or stays behind too far', () => {
    for (const rate of [2.4, -2.4]) {
      const stance = new Stance()
      const { most, look } = watch()
      const turned = { out: 0, in: 0 }
      for (let i = 0; i < 180; i++) {
        const wanted = { left: footing(0.1), right: footing(-0.1) }
        stance.settle(FRAME, wanted, { ...still, yaw: rate * FRAME }, 1)
        look(wanted, { ...still, yaw: rate * FRAME * i })
        for (const side of sides) {
          const out = side === 'left' ? wanted.left.heading : -wanted.right.heading
          turned.out = Math.max(turned.out, out)
          turned.in = Math.max(turned.in, -out)
        }
      }
      expect(most.high).toBeLessThan(0.002)
      expect(most.skated).toBeLessThan(0.0001)
      expect(turned.out).toBeLessThan(1.06)
      expect(turned.in).toBeLessThan(0.71)
    }
  })

  /** Where a clip has a foot at a moment of its loop, a metre long and a second: half of it stands, and half swings. */
  const walked = (side: Side, time: number): Footing => {
    const at = (time + (side === 'left' ? 0 : 0.5)) % 1
    const done = Math.max(0, at - 0.5) * 2
    const z = done ? -0.25 + 0.5 * done : 0.25 - at
    const foot = footing(side === 'left' ? 0.1 : -0.1, z)
    const up = 0.08 * Math.sin(done * Math.PI)
    foot.ankle.y += up
    return { ...foot, low: up, swing: done && 1 - done }
  }

  it.each([0.8, 1, 1.2])('holds the feet of a walk on their spots at %s times the pace of its clip', (pace) => {
    const stance = new Stance()
    const { most, look } = watch()
    let behind = 0
    for (let i = 0; i < 360; i++) {
      const wanted = { left: walked('left', i * FRAME), right: walked('right', i * FRAME) }
      const clip = wanted.left.at.z
      stance.settle(FRAME, wanted, { ...still, z: pace * FRAME }, 1)
      if (i < 60) continue
      look(wanted, { ...still, z: pace * FRAME * i })
      behind = Math.max(behind, Math.abs(wanted.left.ankle.z - clip))
    }
    expect(most.skated).toBeLessThan(0.0001)
    expect(most.high).toBeLessThan(0.005)
    expect(behind).toBeLessThan(0.3)
  })

  it('lets the foot go first that the clip swings', () => {
    for (const time of [0.3, 0.8]) {
      const stance = new Stance()
      const at = (i: number) => ({
        left: walked('left', time + Math.max(0, i - 20) * FRAME),
        right: walked('right', time + Math.max(0, i - 20) * FRAME)
      })
      const wanted = [0, 21, 22, 23, 24, 25, 26, 27, 28].map((i) => {
        const now = i ? at(i) : { left: footing(0.1), right: footing(-0.1) }
        stance.settle(FRAME, now, { ...still, z: FRAME * 0.2 }, 1)
        return now
      })
      const { left, right } = wanted.at(-1)!
      expect(high(left) > high(right)).toBe(time === 0.8)
    }
  })

  it('leaves the feet to a gesture that has the legs, and holds them again where it puts them down', () => {
    const stance = new Stance()
    const settle = (x: number, grip: number) => {
      const wanted = { left: footing(x), right: footing(x - 0.2) }
      stance.settle(FRAME, wanted, still, grip)
      return wanted.left.ankle
    }
    for (let i = 0; i < 10; i++) settle(0.1, 1)
    for (let i = 0; i < 10; i++) expect(settle(0.1 + i * 0.05, 0).x).toBeCloseTo(0.1 + i * 0.05, 5)
    for (let i = 0; i < 10; i++) expect(settle(0.55 + i * 0.002, 1)).toMatchObject({ x: 0.55, y: 0.1 })
  })
})
