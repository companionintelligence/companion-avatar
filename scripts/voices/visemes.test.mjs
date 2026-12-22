import { describe, expect, it } from 'vitest'

import { lastSound, timingsOf } from './visemes.mjs'

/** Frames of 25 ms before the first sound, and one word given as its sounds and the frames of each. */
const word = (text, ...sounds) => [text, sounds]
/** Kokoro's sound runs 60 ms ahead of its frames, so after four frames of silence it starts at 40 ms. */
const lead = 4

describe('mouth shapes from Kokoro’s sounds', () => {
  it('has a shape for every English sound', () => {
    for (const sound of 'AIOQWYTbdfijklmnpstuvwzæðŋɑɐɒɔəɛɜɡɪɹɾʃʊʌʒʤʧθᵊᵻ') {
      const { visemes } = timingsOf({ lead, words: [word('x', [sound, 4])] })
      expect(visemes.slice(1), sound).not.toHaveLength(0)
    }
  })

  it('follows a word through its sounds, each shape held until the next, and rests before and after it', () => {
    // “Tea.”
    const spoken = { lead, words: [word('Tea.', ['t', 4], ['ˈ', 1], ['i', 6], ['.', 8])] }
    expect(timingsOf(spoken, { end: 315, length: 365.4 })).toEqual({
      words: ['Tea'],
      wtimes: [40],
      wdurations: [275],
      visemes: ['sil', 'DD', 'I', 'sil'],
      vtimes: [0, 40, 140, 315],
      vdurations: [40, 100, 175, 50]
    })
  })

  it('glides through a diphthong, and spends the longer part on its first shape', () => {
    // “I.”
    const { visemes, vtimes, vdurations } = timingsOf({ lead, words: [word('I', ['I', 8])] }, { end: 240 })
    expect([visemes, vtimes, vdurations]).toEqual([
      ['sil', 'aa', 'I'],
      [0, 40, 160],
      [40, 120, 80]
    ])
  })

  it('makes the vowel already while an h or a stress is spoken', () => {
    // “Hey.”
    const { visemes, vtimes } = timingsOf({ lead, words: [word('Hey', ['h', 3], ['ˈ', 1], ['A', 10])] })
    expect(visemes[1]).toBe('E')
    expect(vtimes[1]).toBe(40)
  })

  it('makes one shape of two sounds that look the same', () => {
    // “It does.”
    const words = [word('It', ['ɪ', 3], ['t', 3], [' ', 1]), word('does', ['d', 3], ['ʌ', 4], ['z', 4])]
    expect(timingsOf({ lead, words }).visemes).toEqual(['sil', 'I', 'DD', 'aa', 'SS'])
  })

  it('leaves out punctuation that stands alone', () => {
    const words = [
      word('Now', ['n', 3], ['W', 6], [' ', 1]),
      word('—', ['—', 6]),
      word('you.', ['j', 3], ['u', 5])
    ]
    expect(timingsOf({ lead, words }).words).toEqual(['Now', 'you'])
  })

  const pause = {
    lead,
    words: [word('Now,', ['n', 4], ['W', 6], [',', 8], [' ', 4]), word('you.', ['j', 4], ['u', 6], ['.', 4])]
  }

  it('rests in a pause, and is ready for the word after it', () => {
    // The sound stopped at 300 and starts again at 620, and the shape of “you” starts at 590.
    const { visemes, vtimes, vdurations, wtimes, wdurations } = timingsOf(pause, {
      end: 800,
      pauses: [[300, 620]]
    })
    const at = visemes.lastIndexOf('sil')
    expect(visemes.slice(at - 1, at + 2)).toEqual(['U', 'sil', 'I'])
    expect(vtimes.slice(at, at + 2)).toEqual([300, 590])
    expect(vdurations[at]).toBe(290)
    expect(wtimes[0] + wdurations[0]).toBeLessThanOrEqual(300)
  })

  it('places every time in the file, runs forward, and ends with the sound', () => {
    const place = (time) => 250 + time * 1.02
    const { visemes, vtimes, vdurations, wtimes, wdurations } = timingsOf(pause, { place, end: 1000 })
    expect(vtimes.slice(0, 2)).toEqual([0, Math.round(place(40))])
    visemes.forEach((_, i) => {
      expect(vdurations[i]).toBeGreaterThan(0)
      expect(vtimes[i] + vdurations[i]).toBe(vtimes[i + 1] ?? 1000)
    })
    wtimes.forEach((time, i) => expect(time + wdurations[i]).toBeLessThanOrEqual(wtimes[i + 1] ?? 1000))
  })
})

describe('the last sound of a line', () => {
  it('is the last that has a mouth shape, and starts where its frames do', () => {
    // “My way.”
    const words = [
      word('My', ['m', 3], ['I', 4], [' ', 1]),
      word('way.', ['w', 2], ['ˈ', 1], ['A', 19], ['.', 8])
    ]
    expect(lastSound({ lead, words })).toEqual({ sound: 'A', at: 40 + 11 * 25 })
  })
})
