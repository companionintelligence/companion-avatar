import { describe, expect, it } from 'vitest'

import { keepsUp, median, missedFrames, mostBehind, paceOf, rateToReach, screenRate, slowestHundredth, timeOfOne, wasHeldUp } from './frames'

const steady = (count: number, time: number): number[] => Array.from({ length: count }, () => time)

describe('screenRate', () => {
  it('finds the usual rates', () => {
    for (const rate of [30, 60, 90, 120, 144, 240]) expect(screenRate(steady(100, 1000 / rate))).toBe(rate)
  })

  it('finds 60 and 120 on a clock that only counts whole milliseconds', () => {
    expect(screenRate(Array.from({ length: 60 }, (_, i) => (i % 3 === 0 ? 16 : 17)))).toBe(60)
    expect(screenRate(Array.from({ length: 120 }, (_, i) => (i % 3 === 0 ? 9 : 8)))).toBe(120)
  })

  it('is not misled by a few late frames', () => {
    expect(screenRate([...steady(55, 16.7), 33.4, 50, 120])).toBe(60)
  })

  it('is not misled by the short frame that follows a late one', () => {
    const late = [27, 12]
    expect(screenRate([...steady(50, 1000 / 60), ...late, ...late, ...late, ...late, ...late])).toBe(60)
  })

  it('tells neighbouring rates apart', () => {
    for (const rate of [72, 75, 165, 180, 200]) expect(screenRate(steady(200, 1000 / rate))).toBe(rate)
  })

  it('keeps an unusual rate as it is', () => {
    expect(screenRate(steady(60, 1000 / 40))).toBe(40)
  })
})

describe('rateToReach', () => {
  it('is the rate of the screen, unless the browser does not wait for it', () => {
    expect([30, 60, 240, 1100].map(rateToReach)).toEqual([30, 60, 240, 60])
  })
})

describe('median and slowestHundredth', () => {
  it('take the middle, and the mean of the slowest hundredth or of one frame', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(slowestHundredth([16, 40, 16])).toBe(40)
    expect(slowestHundredth([...steady(198, 16), 30, 50])).toBe(40)
  })
})

describe('missedFrames', () => {
  it('counts the pictures the screen showed again', () => {
    expect(missedFrames([16.7, 33.3, 50, 16.7], 60)).toBe(3)
    expect(missedFrames([8.3, 16.7], 120)).toBe(1)
  })

  it('forgives a frame that is a little late or early', () => {
    expect(missedFrames([15, 18, 24, 10], 60)).toBe(0)
  })
})

describe('keepsUp', () => {
  it('forgives one miss in a short time, and one in thirty in a longer one', () => {
    expect(keepsUp(paceOf([...steady(40, 16.7), 33.3], 60))).toBe(true)
    expect(keepsUp(paceOf([...steady(40, 16.7), 33.3, 33.3], 60))).toBe(false)
    expect(keepsUp(paceOf([...steady(180, 16.7), 50, 50], 60))).toBe(true)
  })

  it('does not take half the rate for keeping up', () => {
    const pace = paceOf(steady(21, 33.3), 60)
    expect(pace).toMatchObject({ rate: 30, median: 33.3, missed: 21 })
    expect(keepsUp(pace)).toBe(false)
  })
})

describe('mostBehind', () => {
  it('allows three frames at any rate, also where power saving halves it, but not four', () => {
    for (const rate of [24, 30, 60, 120]) expect(mostBehind(rate), `${rate} a second`).toBeGreaterThan(3.2 * (1000 / rate))
    expect(mostBehind(30)).toBeLessThan(4 * (1000 / 30))
    expect([60, 120].map(mostBehind)).toEqual([100, 100])
  })
})

describe('wasHeldUp', () => {
  it('knows a drawing that cannot have taken so long, because the frames were shorter', () => {
    expect(wasHeldUp(71, paceOf(steady(40, 16.7), 60))).toBe(true)
    expect(wasHeldUp(92, paceOf([...steady(40, 16.7), 160], 60))).toBe(true)
  })

  it('believes a slow chip, also one whose queue has only begun to grow', () => {
    expect(wasHeldUp(20, paceOf(steady(40, 16.7), 60))).toBe(false)
    expect(wasHeldUp(90, paceOf(steady(8, 100), 60))).toBe(false)
  })
})

describe('timeOfOne', () => {
  /** A chip that needs `each` milliseconds for a drawing, and what else held up the runs. */
  const chip = (each: number, heldUp: number[] = []) => {
    const runs: number[] = []
    const run = (drawings: number) => {
      runs.push(drawings)
      return drawings * each + (heldUp[runs.length - 1] ?? 0)
    }
    return { runs, run }
  }

  it('finds the time of a fast and of a slow chip', () => {
    for (const each of [0.09, 0.4, 3, 20, 90]) expect(timeOfOne(chip(each).run, 60)).toBeCloseTo(each)
  })

  it('works with a clock that only counts whole milliseconds', () => {
    const { run } = chip(0.3)
    expect(timeOfOne((drawings) => Math.floor(run(drawings)), 60)).toBeCloseTo(0.3, 1)
  })

  it('is not misled when one run of two is held up', () => {
    expect(timeOfOne(chip(0.4, [150, 0, 0, 90, 200]).run, 60)).toBeCloseTo(0.4)
  })

  it('draws for a moment only', () => {
    for (const each of [0.09, 0.4, 3, 20, 90]) {
      const { run, runs } = chip(each)
      timeOfOne(run, 60)
      expect(runs.reduce((total, drawings) => total + drawings * each, 0)).toBeLessThan(350)
    }
  })
})
