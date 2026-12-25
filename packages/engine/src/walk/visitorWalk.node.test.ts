import { expect, test } from 'vitest'
import type { Point } from './navigation'
import { VisitorWalk } from './visitorWalk'

/** Watches somebody for so many seconds, whose place at each moment is given. */
function watch(seconds: number, at: (t: number) => Point, walk = new VisitorWalk(), rate = 72) {
  let walked = 0
  for (let i = 0; i <= seconds * rate; i++) {
    walk.watch(1 / rate, at(i / rate))
    if (walk.walking) walked += 1 / rate
  }
  return { walk, walked }
}

test.each([0.5, 1, 1.4])('knows which way somebody walks at %f m a second, and how fast', (pace) => {
  const { walk, walked } = watch(3, (t) => ({ x: pace * t * 0.6, z: -pace * t * 0.8 }))
  expect(walk.walking).toBe(true)
  // Within a step of the first one.
  expect(walked).toBeGreaterThan(pace > 0.9 ? 2.4 : 1.4)
  expect(walk.speed).toBeCloseTo(pace, 1)
  expect(walk.way).toBeCloseTo(Math.atan2(0.6, -0.8), 2)
  expect(walk.still).toBe(0)
})

test('the swing of the steps hardly shows', () => {
  const walk = new VisitorWalk()
  let widest = 0
  watch(
    6,
    (t) => {
      if (t > 2) widest = Math.max(widest, Math.abs(walk.way))
      return { x: 0.03 * Math.sin(5.7 * t), z: t }
    },
    walk
  )
  expect(widest).toBeLessThan(0.12)
})

test.each<[string, (t: number) => Point]>([
  ['shifts from one foot to the other', (t) => ({ x: 0.12 * Math.sin(3 * t), z: 0 })],
  ['leans over to a thing and back', (t) => ({ x: 0, z: 0.17 * (1 - Math.cos(4 * t)) })],
  ['is put somewhere else', (t) => ({ x: t > 1 ? 2.5 : 0, z: 0 })],
  ['stands still', () => ({ x: 1, z: 1 })]
])('nobody has set off who %s', (_, at) => {
  const { walk, walked } = watch(5, at)
  expect(walked).toBe(0)
  expect(walk.still).toBeCloseTo(5, 0)
})

/** Where the eyes of somebody are who stands here and looks this way, or a phone held so far before them. */
const before = ({ x, z }: Point, look: number, arm: number) => ({
  x: x + arm * Math.sin(look),
  z: z + arm * Math.cos(look)
})

test.each<[string, number, boolean]>([
  ['with the eyes right over the middle of them', 0, false],
  ['with a headset on', 0.12, false],
  ['with a phone close before them', 0.28, true],
  ['with a phone', 0.4, true],
  ['with a phone held far out', 0.55, true]
])('nobody has set off who turns on the spot %s', (_, arm, phone) => {
  const walk = new VisitorWalk()
  for (let t = 0; t < 9; t += 1 / 72) {
    // More than all the way round, as fast as people do.
    const look = 1.5 * Math.min(t, 6)
    walk.watch(1 / 72, before({ x: 0, z: 0 }, look, arm), look, phone)
    expect(walk.walking).toBe(false)
  }
})

test.each([0.3, 0.4, 0.5])('somebody has stopped who only turns the phone %f m before them', (arm) => {
  const walk = new VisitorWalk()
  for (let t = 0; t < 3; t += 1 / 72) walk.watch(1 / 72, before({ x: 0, z: t }, 0, arm), 0, true)
  expect(walk.walking).toBe(true)
  // Slowly, as they follow something with it, and without a rest.
  for (let t = 0; t < 5; t += 1 / 72) walk.watch(1 / 72, before({ x: 0, z: 3 }, 0.6 * t, arm), 0.6 * t, true)
  expect(walk.still).toBeGreaterThan(3.5)
})

test('counts a walk made of hops, and knows when it is over', () => {
  // Who does not want the view to glide goes half a metre at a time.
  const { walk } = watch(4, (t) => ({ x: 0, z: 0.5 * Math.floor(t * 2) }))
  expect(walk.walking).toBe(true)
  expect(walk.way).toBeCloseTo(0)
  watch(1.5, () => ({ x: 0, z: 4 }), walk)
  expect(walk.walking).toBe(false)
  expect(walk.still).toBeGreaterThan(0.4)
})

test('takes nothing from a frame without time', () => {
  const { walk } = watch(1, () => ({ x: 0, z: 0 }))
  walk.watch(0, { x: 0.3, z: 0 })
  expect(walk.speed).toBe(0)
})
