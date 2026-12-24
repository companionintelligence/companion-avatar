import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { heard, hush, lengthOf, listen, peakOf, rate, save, soundOf, tame } from './audio.mjs'

/** A hum with these times, in milliseconds, and strengths. Everything between is silent. */
function hum(length, ...parts) {
  const samples = new Float32Array((length * rate) / 1000)
  for (const [from, to, strength] of parts)
    for (let i = (from * rate) / 1000; i < (to * rate) / 1000; i++)
      samples[i] = strength * Math.sin((2 * Math.PI * 200 * i) / rate)
  return samples
}

describe('where a sound is', () => {
  it('starts and ends with the voice, and not with a tick in the silence', () => {
    const samples = hum(1000, [40, 50, 0.001], [200, 700, 0.3], [900, 910, 0.001])
    expect(soundOf(samples)).toEqual({ start: 200, end: 700, pauses: [] })
  })

  it('has its pauses, but not the short silence before a p or a t', () => {
    const samples = hum(1500, [100, 400, 0.3], [460, 700, 0.3], [900, 1300, 0.2])
    expect(soundOf(samples).pauses).toEqual([[700, 900]])
  })
})

describe('the end of a line', () => {
  /** A line of this sound in letters of 20 ms: v for a voice, h for a hiss and a dot for quiet. */
  const said = (letters) =>
    Float32Array.from({ length: letters.length * 0.02 * rate }, (_, i) => {
      const letter = letters[Math.floor(i / (0.02 * rate))]
      if (letter === 'v') return 0.3 * Math.sin((2 * Math.PI * 200 * i) / rate)
      return letter === 'h' ? 0.1 * Math.sin((2 * Math.PI * 6000 * i) / rate) : 0
    })
  /** The letters of what is left of a line whose last sound starts at the fifth. */
  const left = (line, sound) =>
    [...heard(hush(said(line), { sound, at: 80 }))].filter((_, i) => i % 4 === 2).join('')

  it('is where a vowel turns into a hiss, or an s into a murmur', () => {
    expect(left('vvhhvvvvvvhhhhh.', 'u')).toBe('vvhhvvvvvv......')
    expect(left('vvvvhhhhhvvvvhh.', 's')).toBe('vvvvhhhhh.......')
    expect(left('vvvvhhhh.hhhhhh.', 'v')).toBe('vvvvhhhh........')
  })

  it('keeps the hiss of a t after its silence, but no murmur after that, and not a hiss like that of an s', () => {
    expect(left('vvvh..hhhhvvvvv.', 't')).toBe('vvvh..hhhh......')
    expect(left('vvvv..hhhhhhhhh.', 'd')).toBe('vvvv..hhh.......')
  })

  it('is left as it is when nothing was added', () => {
    for (const [line, sound] of [
      ['vvhhvvvvvv......', 'u'],
      ['vvvvhhhhhh......', 's'],
      ['vvvh..hhhh......', 't'],
      // A k that is hardly heard.
      ['vvvvvv..........', 'k']
    ]) {
      const samples = said(line)
      expect(hush(samples, { sound, at: 80 })).toBe(samples)
    }
  })
})

describe('the loudest moments', () => {
  it('are turned down smoothly, and the rest is left alone', () => {
    const samples = hum(600, [100, 110, 0.9], [110, 500, 0.2])
    const tamed = tame(samples, 0.45)
    expect(Math.max(...tamed.map(Math.abs))).toBeLessThanOrEqual(0.45)
    expect(tamed.slice(0.13 * rate)).toEqual(samples.slice(0.13 * rate))
    const gains = tamed.map((sample, i) => (samples[i] ? sample / samples[i] : NaN)).filter((gain) => gain)
    expect(Math.max(...gains.slice(1).map((gain, i) => Math.abs(gain - gains[i])))).toBeLessThan(0.02)
  })
})

const installed = ['ffmpeg', 'lame'].every((tool) => !spawnSync(tool, ['--help']).error)

describe.skipIf(!installed)('a saved line', () => {
  it('is as loud as every other, below the limit, with 50 ms before and after it', () => {
    const folder = mkdtempSync(join(tmpdir(), 'voices-test-'))
    try {
      const [spoken, file] = [join(folder, 'line.f32'), join(folder, 'line.mp3')]
      // A voice that starts with a click.
      writeFileSync(spoken, hum(2000, [300, 304, 0.8], [304, 1500, 0.1]))
      const line = listen(spoken)
      const { from, length } = save(line, soundOf(line.samples), file)
      expect(from).toBe(250)
      const saved = listen(file)
      expect(saved.lufs).toBeGreaterThan(-24.5)
      expect(saved.lufs).toBeLessThan(-21.5)
      expect(peakOf(saved.samples)).toBeLessThan(-5)
      const { start, end } = soundOf(saved.samples)
      expect(Math.abs(start - 50)).toBeLessThanOrEqual(10)
      expect(lengthOf(saved.samples)).toBe(length)
      expect(Math.abs(length - end - 50)).toBeLessThanOrEqual(30)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
    // It waits for ffmpeg and lame, which can take many seconds on a busy machine.
  }, 60_000)

  it('is no quieter for having many loud moments, which are all turned down', () => {
    const folder = mkdtempSync(join(tmpdir(), 'voices-test-'))
    try {
      const [spoken, file] = [join(folder, 'line.f32'), join(folder, 'line.mp3')]
      const clicks = Array.from({ length: 12 }, (_, i) => [300 + i * 100, 303 + i * 100, 0.9])
      writeFileSync(spoken, hum(2000, [300, 1500, 0.05], ...clicks))
      const line = listen(spoken)
      save(line, soundOf(line.samples), file)
      const saved = listen(file)
      expect(saved.lufs).toBeGreaterThan(-24.5)
      expect(peakOf(saved.samples)).toBeLessThan(-5)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  }, 60_000)
})
