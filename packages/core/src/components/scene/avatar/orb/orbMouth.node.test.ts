import { describe, expect, it } from 'vitest'

import { mouthShape } from './orbMouth'
import { ORB_SPECTRUM_BANDS } from './orbVoice'

/**
 * A row of the analyser, which shows -100 to -30 dB, with a voice in it. Each loud place is [hertz, decibels under the
 * loudest], and it falls off by 14 dB an octave.
 */
const sound = (...places: [number, number][]): Uint8Array =>
  Uint8Array.from({ length: ORB_SPECTRUM_BANDS }, (_, band) => {
    const hertz = 80 * 100 ** ((band + 0.5) / ORB_SPECTRUM_BANDS)
    const level = Math.max(...places.map(([at, under]) => -34 - under - 14 * Math.abs(Math.log2(hertz / at))))
    return Math.max(0, (255 * (level + 100)) / 70)
  })
// The first three formants of a man's vowels, as Peterson and Barney measured them in 1952
const AH = sound([730, 0], [1090, 4], [2440, 27])
const EE = sound([270, 0], [2290, 20], [3010, 24])
const OO = sound([300, 0], [870, 16], [2240, 40])

describe('mouthShape', () => {
  it('keeps the mouth shut in silence, whatever noise is left in the spectrum', () => {
    expect(mouthShape(AH, 0, 0)).toEqual({ open: 0, wide: 0, round: 0 })
  })

  it('drops the jaw for "ah", draws the lips apart for "ee" and pushes them forward for "oo"', () => {
    const [ah, ee, oo] = [AH, EE, OO].map((row) => mouthShape(row, 0.6, 0))
    expect(ah.open).toBeGreaterThan(2 * Math.max(ee.open, oo.open))
    expect(ee.wide).toBeGreaterThan(0.25)
    expect(ee.wide).toBeGreaterThan(2 * Math.max(ah.wide, oo.wide))
    expect(oo.round).toBeGreaterThan(0.5)
    expect(oo.round).toBeGreaterThan(2 * Math.max(ah.round, ee.round))
  })

  it('shows the teeth for an "s": the lips wide, the jaw nearly shut', () => {
    const s = mouthShape(sound([5000, 0]), 0.6, 1)
    expect(s.wide).toBeGreaterThan(0.9)
    expect(s.open).toBeLessThan(0.45)
    expect(s.round).toBe(0)
  })

  it('stays between 0 and 1 for every spectrum', () => {
    for (const level of [0, 128, 255]) {
      for (const value of Object.values(mouthShape(new Uint8Array(ORB_SPECTRUM_BANDS).fill(level), 1, 0))) {
        expect(value).toBeGreaterThanOrEqual(0)
        expect(value).toBeLessThanOrEqual(1)
      }
    }
  })
})
