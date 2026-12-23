import { Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { sides, type Side } from './figure'
import { Stance, type Footing } from './stance'

const FRAME = 1 / 60
const UP = new Vector3(0, 1, 0)
const ball = 0.02
const footing = (x: number): Footing => ({ at: new Vector3(x, ball, 0), heading: 0, low: 0 })

describe('Stance', () => {
  it('lifts a foot off and puts it down without a jerk', () => {
    const stance = new Stance()
    const heights: number[] = []
    const places: number[] = []
    // The pose stands still, and then a hand's breadth to the side of where it was.
    for (let i = 0; i < 90; i++) {
      const aside = i < 10 ? 0 : 0.1
      const wanted = { left: footing(0.1 + aside), right: footing(-0.1 + aside) }
      stance.settle(FRAME, wanted, 0, 0, 1)
      heights.push(wanted.left.at.y - ball)
      places.push(wanted.left.at.x)
    }
    expect(places[10]).toBeCloseTo(0.1, 3)
    expect(places.at(-1)).toBeCloseTo(0.2, 3)
    expect(Math.max(...heights)).toBeGreaterThan(0.035)
    // A knee that is almost straight moves four times as far as its foot is lifted, so a foot that sets off at full
    // speed throws it forward.
    const jerks = heights.slice(2).map((y, i) => Math.abs(y - 2 * heights[i + 1] + heights[i]))
    expect(Math.max(...jerks)).toBeLessThan(0.003)
  })

  it('steps round with a body that turns, one foot at a time, and neither skates or stays behind too far', () => {
    for (const rate of [2.4, -2.4]) {
      const stance = new Stance()
      const last: Partial<Record<Side, { place: Vector3; high: number }>> = {}
      const most = { skated: 0, high: 0, out: 0, in: 0 }
      let steps = 0
      for (let i = 0; i < 180; i++) {
        const wanted = { left: footing(0.1), right: footing(-0.1) }
        stance.settle(FRAME, wanted, 0, rate * FRAME, 1)
        const heights = sides.map((side) => {
          const { at, heading } = wanted[side]
          // Seen from above, in the room.
          const place = at
            .clone()
            .setY(0)
            .applyAxisAngle(UP, rate * FRAME * i)
          const now = { place, high: at.y - ball }
          const before = last[side] ?? now
          const touching = Math.max(now.high, before.high) < 0.005
          if (touching) most.skated = Math.max(most.skated, now.place.distanceTo(before.place))
          if (now.high >= 0.005 && before.high < 0.005) steps++
          const out = side === 'left' ? heading : -heading
          most.out = Math.max(most.out, out)
          most.in = Math.max(most.in, -out)
          last[side] = now
          return now.high
        })
        most.high = Math.max(most.high, Math.min(...heights))
      }
      expect(steps).toBeGreaterThan(5)
      expect(most.high).toBeLessThan(0.001)
      expect(most.skated).toBeLessThan(0.0005)
      expect(most.out).toBeLessThan(1.2)
      expect(most.in).toBeLessThan(0.85)
    }
  })
})
