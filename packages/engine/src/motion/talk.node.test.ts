import { describe, expect, it } from 'vitest'

import { Talk } from './talk'
import { seeded } from './testing'

const FRAME = 1 / 30
const SEEDS = [1, 7, 42, 1234, 99_991]
/** Gestures of two, four and six seconds. */
const PHRASES = [
  { from: 1, to: 3 },
  { from: 5, to: 9 },
  { from: 12, to: 18 }
]

interface Line {
  often?: number
  size?: number
  seed?: number
  /** The line is broken off here, seconds. */
  cut?: number
}

/** The hands while a line of so many seconds is said, and for two seconds after it. */
const say = (seconds: number, { often = 1, size = 1, seed = 7, cut = seconds }: Line = {}) => {
  const talk = new Talk(PHRASES, seeded(seed))
  return Array.from({ length: Math.round((seconds + 2) / FRAME) }, (_, i) => {
    const at = i * FRAME
    const left = Math.max(0, seconds - at)
    return { at, ...talk.update(FRAME, { speaking: at < cut, left, often, size }) }
  })
}
const highest = (frames: ReturnType<typeof say>) => Math.max(...frames.map(({ share }) => share))
const shareAt = (frames: ReturnType<typeof say>, time: number) => frames[Math.round(time / FRAME)].share

describe('Talk', () => {
  it.each(SEEDS)('joins in soon, and has its hands down when the line is over (seed %i)', (seed) => {
    for (const seconds of [2.5, 4, 7, 12]) {
      const frames = say(seconds, { seed })
      expect(highest(frames.filter(({ at }) => at < 1.6)), `${seconds} s`).toBeGreaterThan(0.6)
      expect(shareAt(frames, seconds + 0.6), `${seconds} s`).toBeLessThan(0.12)
      expect(shareAt(frames, seconds + 1.5), `${seconds} s`).toBeLessThan(0.01)
    }
  })

  it('stops when the line is broken off', () => {
    const frames = say(12, { cut: 2 })
    expect(shareAt(frames, 1.9)).toBeGreaterThan(0.5)
    expect(shareAt(frames, 2.9)).toBeLessThan(0.1)
  })

  it('lifts no hand for a word or two', () => {
    for (const seed of SEEDS) expect(highest(say(1, { seed }))).toBe(0)
  })

  it.each(SEEDS)('takes a gesture that fits what is left to say (seed %i)', (seed) => {
    for (const { time, share } of say(3, { seed }))
      if (share > 0.01) {
        expect(time).toBeGreaterThanOrEqual(1)
        expect(time).toBeLessThanOrEqual(3 + FRAME)
      }
  })

  it('never makes the same gesture twice running', () => {
    const begun: number[] = []
    say(60).forEach(({ time }) => {
      const phrase = PHRASES.findIndex(({ from, to }) => time >= from && time <= to + FRAME)
      if (phrase >= 0 && phrase !== begun.at(-1)) begun.push(phrase)
    })
    // Each of them lasts six seconds at most, so a minute without a repeat has at least ten.
    expect(begun.length).toBeGreaterThan(9)
  })

  it('rests its hands more, and lifts them less, as its manner is', () => {
    const mean = (line: Line) => {
      const frames = SEEDS.flatMap((seed) => say(40, { ...line, seed }))
      return frames.reduce((sum, { share }) => sum + share, 0) / frames.length
    }
    expect(mean({ often: 0.4 })).toBeLessThan(mean({ often: 1 }) * 0.85)
    expect(highest(say(20, { size: 0.5 }))).toBeLessThanOrEqual(0.5)
  })
})
