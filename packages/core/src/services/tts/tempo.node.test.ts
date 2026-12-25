import { describe, expect, it } from 'vitest'

import { atSpeed, timingsAt } from './tempo'

const rate = 24000

/** Beats of a voice at one pitch, each a little ring that dies away, with `gap` seconds of silence in the middle. */
function voice(pitch: number, seconds: number, gap = 0) {
  const sound = new Float32Array(Math.round(seconds * rate))
  const beat = rate / pitch
  for (let at = 0; at < sound.length; at += beat) {
    if (Math.abs(at / rate - seconds / 2) < gap / 2) continue
    for (let i = 0; i < beat * 2 && at + i < sound.length; i++)
      sound[Math.round(at) + i] += 0.3 * Math.exp(-i / 60) * Math.sin((2 * Math.PI * 700 * i) / rate)
  }
  return sound
}

const between = (sound: Float32Array, from: number, to: number) => sound.subarray(from * rate, to * rate)
const strength = (sound: Float32Array) => Math.sqrt(sound.reduce((sum, x) => sum + x * x, 0) / sound.length)

/** The pitch of a steady sound: the distance at which it is most like itself. */
function pitchOf(sound: Float32Array) {
  let best = 0
  let most = -Infinity
  for (let lag = Math.round(rate / 400); lag < rate / 60; lag++) {
    let both = 0
    for (let i = 0; i + lag < sound.length; i++) both += sound[i] * sound[i + lag]
    const likeness = both / (sound.length - lag)
    // A sound is as like itself two beats on as one, so a longer distance has to be clearly better.
    if (likeness > most * 1.05) [best, most] = [lag, likeness]
  }
  return rate / best
}

describe('speech at another speed', () => {
  it.each([0.7, 0.8, 1.2, 1.4])('takes as long as it should at %s times the speed', (speed) => {
    expect(atSpeed(voice(200, 1), rate, speed)).toHaveLength(Math.round(rate / speed))
  })

  it.each([
    [90, 0.7],
    [90, 1.4],
    [110, 0.7],
    [110, 1.4],
    [220, 0.7],
    [220, 1.4]
  ])('keeps a voice of %s beats a second at its pitch at %s times the speed', (pitch, speed) => {
    const sound = atSpeed(voice(pitch, 1), rate, speed)
    const heard = pitchOf(between(sound, 0.2, 0.5))
    expect(Math.abs(heard / pitch - 1)).toBeLessThan(0.02)
  })

  it('keeps its loudness, and is no louder anywhere than it was', () => {
    const sound = voice(110, 1)
    for (const speed of [0.7, 1.4]) {
      const other = atSpeed(sound, rate, speed)
      expect(strength(other) / strength(sound)).toBeCloseTo(1, 1)
      expect(Math.max(...other)).toBeLessThan(Math.max(...sound) * 1.1)
    }
  })

  it('keeps a pause where the timings say it is', () => {
    const sound = voice(150, 2, 0.4)
    for (const speed of [0.7, 1.4]) {
      const other = atSpeed(sound, rate, speed)
      expect(strength(between(other, 0.85 / speed, 1.15 / speed))).toBeLessThan(0.002)
      expect(strength(between(other, 0.6 / speed, 0.75 / speed))).toBeGreaterThan(0.02)
      expect(strength(between(other, 1.25 / speed, 1.4 / speed))).toBeGreaterThan(0.02)
    }
  })

  it('says nothing of silence', () => {
    expect(Math.max(...atSpeed(new Float32Array(rate / 2), rate, 1.2).map(Math.abs))).toBe(0)
  })
})

describe('the timings at another speed', () => {
  it('move with the sound, words and mouth shapes alike', () => {
    const timings = {
      words: ['Good', 'evening'],
      wtimes: [50, 300],
      wdurations: [200, 400],
      visemes: ['kk', 'U'],
      vtimes: [50, 120],
      vdurations: [70, 130]
    }
    expect(timingsAt(timings, 2)).toEqual({
      words: ['Good', 'evening'],
      wtimes: [25, 150],
      wdurations: [100, 200],
      visemes: ['kk', 'U'],
      vtimes: [25, 60],
      vdurations: [35, 65]
    })
  })

  it('stay without mouth shapes when there are none', () => {
    const { visemes, vtimes } = timingsAt({ words: ['Hi'], wtimes: [0], wdurations: [100] }, 1.2)
    expect([visemes, vtimes]).toEqual([undefined, undefined])
  })
})
