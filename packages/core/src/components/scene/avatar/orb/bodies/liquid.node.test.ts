import { describe, expect, it } from 'vitest'

import { ORB_SPECTRUM_BANDS } from '../orbVoice'
import { cubeSphere, liquidGeometry } from './liquidGeometry'
import { LiquidPeaks } from './liquidPeaks'

const row = (level: number) => new Uint8Array(ORB_SPECTRUM_BANDS).fill(Math.round(255 * level))
const run = (peaks: LiquidPeaks, level: number, seconds: number, dt: number) => {
  for (let t = 0; t < seconds; t += dt) peaks.step(row(level), 1, dt)
}

describe('LiquidPeaks', () => {
  it.each([1 / 120, 1 / 60, 1 / 20, 0.5])('rises with a voice and comes to rest after it, in steps of %f seconds', (dt) => {
    const peaks = new LiquidPeaks()
    run(peaks, 0.7, 3, dt)
    for (const height of peaks.heights) expect(height).toBeCloseTo(1, 1)
    run(peaks, 0, 6, dt)
    for (const height of peaks.heights) expect(Math.abs(height)).toBeLessThan(0.05)
  })

  it('lies still while the avatar is not the one who speaks', () => {
    const peaks = new LiquidPeaks()
    for (let i = 0; i < 60; i++) peaks.step(row(0.9), 0, 1 / 60)
    expect([...peaks.heights]).toEqual(Array(peaks.heights.length).fill(0))
  })
})

describe('the drop', () => {
  it('is a unit sphere without a pole: its squares differ in size by less than two', () => {
    const position = cubeSphere(12).getAttribute('position')
    for (let i = 0; i < position.count; i++) expect(Math.hypot(position.getX(i), position.getY(i), position.getZ(i))).toBeCloseTo(1, 5)
    const sides = Array.from({ length: 12 }, (_, i) =>
      Math.hypot(position.getX(i + 1) - position.getX(i), position.getY(i + 1) - position.getY(i), position.getZ(i + 1) - position.getZ(i))
    )
    expect(Math.max(...sides) / Math.min(...sides)).toBeLessThan(2)
  })

  it('has droplets, told apart by their size', () => {
    const bead = liquidGeometry(8).getAttribute('aBead')
    const sizes = new Set(Array.from({ length: bead.count }, (_, i) => bead.getX(i)))
    expect(sizes.has(0)).toBe(true)
    expect(sizes.size).toBe(5)
  })
})
