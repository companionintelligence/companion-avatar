import { describe, expect, it } from 'vitest'

import { findLimit, sharpest, together, verdictFor, type Tried } from './verdict'

const tried = (...held: string[]): Tried[] =>
  [3, 2, 1.5].flatMap((ratio) =>
    [true, false].map((shadows) => ({ ratio, shadows, held: held.includes(`${ratio}${shadows ? 's' : ''}`) }))
  )

describe('verdictFor', () => {
  it('prefers pixels to shadows, and says at what ratio shadows would keep up', () => {
    expect(verdictFor(tried('3s', '3', '2s', '2'))).toBe('3× with shadows')
    expect(verdictFor(tried('3', '2s', '2'))).toBe('3× without shadows, 2× with')
    expect(verdictFor(tried('2', '1.5'))).toBe('2× without shadows')
    expect(verdictFor(tried())).toBe('nothing keeps up')
  })
})

describe('together', () => {
  it('counts only what keeps up for every avatar', () => {
    expect(sharpest(together([tried('3s', '3', '2'), tried('3', '2')]))).toMatchObject({ ratio: 3, shadows: false })
    expect(sharpest(together([tried('3'), []]))).toBeUndefined()
    expect(together([])).toEqual([])
  })

  it('lets a heavier setting stand for the lighter ones', () => {
    expect(sharpest(together([tried('3'), tried('2')]))).toMatchObject({ ratio: 2, shadows: false })
    expect(sharpest(together([tried('3s'), tried('2s')]))).toMatchObject({ ratio: 2, shadows: true })
    expect(sharpest(together([tried('3'), tried('2s')]))).toMatchObject({ ratio: 2, shadows: false })
  })
})

/** A device that can draw the scene `most` times in a frame and shows proportionally fewer pictures beyond that. */
const device = (most: number) => {
  const asked: number[] = []
  const attempt = async (drawings: number) => {
    asked.push(drawings)
    return { held: drawings <= most, share: Math.min(1, most / drawings) }
  }
  return { asked, attempt }
}

describe('findLimit', () => {
  it('comes within an eighth of the limit in six attempts, whether the guess is good or not', async () => {
    for (const most of [1.2, 2.6, 5, 9.5, 21, 40]) {
      for (const guess of [most, most * 0.7, most * 1.6]) {
        const { asked, attempt } = device(most)
        const { factor } = await findLimit(guess, 64, attempt)
        expect(Math.abs(factor / most - 1), `limit ${most}, guess ${guess}`).toBeLessThan(0.13)
        expect(asked.length).toBeLessThanOrEqual(6)
      }
    }
  })

  it('stops at the most it may draw', async () => {
    const { asked, attempt } = device(1000)
    expect(await findLimit(500, 64, attempt)).toEqual({ factor: 64, held: 64, dropped: null })
    expect(asked).toEqual([64])
  })

  it('never reports less than one drawing, which is known to keep up', async () => {
    expect(await findLimit(0.3, 64, async () => ({ held: false, share: 0.2 }))).toEqual({ factor: 1, held: 1, dropped: 2 })
  })
})
