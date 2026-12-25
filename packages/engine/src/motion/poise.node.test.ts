import { describe, expect, it } from 'vitest'

import { Poise, type Occasion, type Poised } from './poise'
import { seeded } from './testing'

const FRAME = 1 / 30
const SEEDS = [1, 7, 42, 1234, 99_991]

/** Somebody standing there for so many seconds, frame by frame. */
const watch = (seconds: number, occasion: Occasion, restless = 0.5, busy = false, seed = 7): Poised[] => {
  const poise = new Poise(seeded(seed))
  return Array.from({ length: Math.round(seconds / FRAME) }, () =>
    poise.update(FRAME, occasion, restless, busy)
  )
}

/** Seconds at which something about the pose changes from one frame to the next. */
const when = (poses: Poised[], changed: (now: Poised, was: Poised) => boolean) =>
  poses.flatMap((pose, i) => (i && changed(pose, poses[i - 1]) ? [i * FRAME] : []))
const shifts = (poses: Poised[]) => when(poses, (now, was) => Math.sign(now.weight) !== Math.sign(was.weight))
const nods = (poses: Poised[]) => when(poses, (now, was) => now.nod > 0.002 && was.nod <= 0.002)
/** How much there is to see. */
const stir = (poses: Poised[]) =>
  poses.reduce(
    (sum, { weight, yaw }, i) =>
      i ? sum + Math.abs(weight - poses[i - 1].weight) + Math.abs(yaw - poses[i - 1].yaw) : 0,
    0
  )

describe('Poise', () => {
  it.each(SEEDS)('never freezes and never repeats in two minutes alone (seed %i)', (seed) => {
    const poses = watch(120, 'idle', 0.5, false, seed)
    const times = shifts(poses)
    expect(times.length).toBeGreaterThan(5)
    const gaps = times.slice(1).map((time, i) => time - times[i])
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(3)

    let quiet = 0
    let longest = 0
    poses.forEach(({ weight, yaw }, i) => {
      const moved = i && Math.abs(weight - poses[i - 1].weight) + Math.abs(yaw - poses[i - 1].yaw) > 0.0015
      quiet = moved ? 0 : quiet + FRAME
      longest = Math.max(longest, quiet)
    })
    expect(longest).toBeLessThan(18)

    expect(Math.max(...poses.map(({ yaw }) => yaw))).toBeGreaterThan(0.25)
    expect(Math.min(...poses.map(({ yaw }) => yaw))).toBeLessThan(-0.25)
    expect(poses.filter(({ fidget }) => fidget).length).toBeGreaterThan(0)
  })

  it.each(['idle', 'speaking'] as const)('moves without a jerk: %s', (occasion) => {
    const poses = watch(120, occasion, 1)
    // The most of each in one frame. A glance or a shift of weight is over in half a second at the least.
    const most = { weight: 0.12, yaw: 0.12, pitch: 0.12, lean: 0.01, nod: 0.02, turn: 0.02, tilt: 0.02 }
    for (const [part, limit] of Object.entries(most) as [keyof typeof most, number][]) {
      const steps = poses.slice(1).map((pose, i) => Math.abs(pose[part] - poses[i][part]))
      expect(Math.max(...steps), part).toBeLessThan(limit)
    }
  })

  it.each(SEEDS)('has its head go with the words, and stop with them (seed %i)', (seed) => {
    const poise = new Poise(seeded(seed))
    const during = (seconds: number, occasion: Occasion) =>
      Array.from({ length: seconds / FRAME }, () => poise.update(FRAME, occasion, 0.5, false))
    const talk = during(20, 'speaking')
    for (const part of ['turn', 'tilt'] as const) {
      const values = talk.map((pose) => pose[part])
      expect(Math.max(...values) - Math.min(...values), part).toBeGreaterThan(0.05)
      expect(Math.max(...values.map(Math.abs)), part).toBeLessThan(0.1)
    }
    expect(nods(talk).length).toBeGreaterThan(3)
    const after = during(2, 'idle').at(-1)!
    expect(Math.abs(after.turn) + Math.abs(after.tilt) + after.nod).toBeLessThan(0.005)
  })

  it.each(SEEDS)(
    'listens leaning in, with a small nod now and then and its eyes on the visitor (seed %i)',
    (seed) => {
      const poses = watch(40, 'listening', 1, false, seed)
      expect(poses.at(-1)!.lean).toBeGreaterThan(0.04)
      expect(nods(poses).length).toBeGreaterThan(2)
      expect(nods(poses).length).toBeLessThan(13)
      expect(Math.max(...poses.map(({ nod }) => nod))).toBeLessThan(0.1)
      expect(poses.every(({ yaw, fidget }) => Math.abs(yaw) < 0.001 && !fidget)).toBe(true)
    }
  )

  it('hardly stirs in the middle of a conversation', () => {
    const alone = stir(watch(120, 'idle'))
    for (const occasion of ['listening', 'thinking', 'speaking'] as const)
      expect(stir(watch(120, occasion)), occasion).toBeLessThan(alone / 2)
  })

  it('looks back at the visitor as soon as somebody speaks', () => {
    const poise = new Poise(seeded(7))
    for (let time = 0; Math.abs(poise.update(FRAME, 'idle', 1, false).yaw) < 0.25; time += FRAME)
      expect(time, 'a glance to interrupt').toBeLessThan(60)
    let pose = poise.update(FRAME, 'listening', 1, false)
    for (let i = 0; i < 30; i++) pose = poise.update(FRAME, 'listening', 1, false)
    expect(Math.abs(pose.yaw)).toBeLessThan(0.05)
  })

  it('stands about more or less, as its manner is', () => {
    const [calm, lively] = [0.2, 1].map((restless) =>
      SEEDS.reduce((sum, seed) => sum + stir(watch(120, 'idle', restless, false, seed)), 0)
    )
    expect(lively).toBeGreaterThan(calm * 2)
  })

  it('starts nothing while the body is busy', () => {
    const poses = [...watch(120, 'idle', 1, true), ...watch(20, 'speaking', 1, true)]
    expect(stir(poses)).toBe(0)
    expect(poses.some(({ nod, turn, fidget }) => nod > 0.001 || turn || fidget)).toBe(false)
  })
})
