import { describe, expect, it } from 'vitest'

import { ORB_SPECTRUM_BANDS, ORB_WAVE_SAMPLES, OrbVoice } from './orbVoice'

const SAMPLE_RATE = 24000
const FFT_SIZE = 512

/** An analyser that hears one tone. */
const toneAnalyser = (hertz: number, level = 1): AnalyserNode =>
  ({
    fftSize: FFT_SIZE,
    frequencyBinCount: FFT_SIZE / 2,
    context: { sampleRate: SAMPLE_RATE },
    getByteFrequencyData: (bins: Uint8Array) => {
      bins.fill(0)
      bins[Math.round((hertz * FFT_SIZE) / SAMPLE_RATE)] = 255 * level
    },
    getByteTimeDomainData: (samples: Uint8Array) => {
      for (let i = 0; i < samples.length; i++) {
        samples[i] = Math.round(128 + 127 * level * Math.sin((2 * Math.PI * hertz * i) / SAMPLE_RATE))
      }
    }
  }) as unknown as AnalyserNode

const loudestBand = (voice: OrbVoice) => voice.spectrum.indexOf(Math.max(...voice.spectrum))

describe('OrbVoice', () => {
  it('is silent until there is a voice', () => {
    const voice = new OrbVoice()
    voice.update(null, 0, 1 / 60)
    expect(Math.max(...voice.spectrum)).toBe(0)
    expect(new Set(voice.wave)).toEqual(new Set([128]))
  })

  it('puts a higher tone further along the spectrum, and leaves no gap between the bands', () => {
    const bands = [200, 500, 1200, 3000, 7000].map((hertz) => {
      const voice = new OrbVoice()
      voice.update(toneAnalyser(hertz), 1, 1 / 60)
      expect(Math.max(...voice.spectrum)).toBe(255)
      return loudestBand(voice)
    })
    expect(bands).toEqual([...bands].sort((a, b) => a - b))
    expect(new Set(bands).size).toBe(bands.length)
    expect(bands.at(-1)).toBeLessThan(ORB_SPECTRUM_BANDS)
  })

  it('draws the waveform it hears', () => {
    const voice = new OrbVoice()
    voice.update(toneAnalyser(300), 1, 1 / 60)
    expect(voice.wave).toHaveLength(ORB_WAVE_SAMPLES)
    expect(Math.max(...voice.wave)).toBeGreaterThan(240)
    expect(Math.min(...voice.wave)).toBeLessThan(16)
  })

  it('lets a band fall away over a few frames after the sound stops', () => {
    const voice = new OrbVoice()
    voice.update(toneAnalyser(500), 1, 1 / 60)
    const band = loudestBand(voice)
    voice.update(toneAnalyser(500, 0), 0, 1 / 60)
    expect(voice.spectrum[band]).toBeGreaterThan(150)
    for (let i = 0; i < 60; i++) voice.update(toneAnalyser(500, 0), 0, 1 / 60)
    expect(voice.spectrum[band]).toBeLessThan(3)
  })

  it('makes both rows up from the pulse of a voice that cannot be measured', () => {
    const voice = new OrbVoice()
    voice.update(null, 0.8, 1 / 60)
    expect(Math.max(...voice.spectrum)).toBeGreaterThan(80)
    expect(Math.max(...voice.wave)).toBeGreaterThan(150)
    expect(Math.min(...voice.wave)).toBeLessThan(106)
  })
})
