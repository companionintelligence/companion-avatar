import { PATH_MAP } from '@diffusionstudio/vits-web'
import { describe, expect, it } from 'vitest'

import { defaultTTSConfig, type TTSMode } from '../tts/ttsConfig'
import { CAST, castVoice, characterFor } from '.'

const [june] = CAST
const settings = (mode: TTSMode, change = {}) => ({ ...defaultTTSConfig, mode, voice: '', ...change })

describe('the voice of a character', () => {
  it('is recorded only where every word is written in advance', () => {
    expect(castVoice(settings('browser'), june, true).recordings).toBe('june')
    expect(castVoice(settings('browser'), june, false).recordings).toBeUndefined()
  })

  it('has their gender and accent in a voice of the device', () => {
    for (const character of CAST) {
      const { gender, accent } = character.voice
      expect(castVoice(settings('browser'), character, false)).toMatchObject({ voice: gender, accent })
    }
  })

  it('is their own Kokoro voice in HeadTTS, and is kept apart from one that was chosen', () => {
    for (const character of CAST) {
      const { voice, kokoro } = castVoice(settings('headtts'), character, true)
      expect([voice, kokoro]).toEqual(['', character.voice.kokoro])
    }
  })

  it('is one the local engine has, a different one for each gender and accent', () => {
    const voices = new Map(
      CAST.map((character) => [
        `${character.voice.gender} ${character.voice.accent}`,
        castVoice(settings('local'), character, true).voice
      ])
    )
    for (const [who, voice] of voices) {
      expect(Object.hasOwn(PATH_MAP, voice), voice).toBe(true)
      expect(voice.startsWith(who.endsWith('en-GB') ? 'en_GB-' : 'en_US-'), `${who}: ${voice}`).toBe(true)
    }
    expect(new Set(voices.values()).size).toBe(voices.size)
  })

  it('is one of Pocket TTS’s own', () => {
    const { pocketTts } = castVoice(settings('pocket'), june, true)
    expect(pocketTts).toEqual({ ...defaultTTSConfig.pocketTts, voice: 'fantine' })
  })

  it.each(['remote', 'synthetic'] as const)('is not sent to an engine that may not know it: %s', (mode) => {
    const theirs = settings(mode)
    expect(castVoice(theirs, june, true)).toBe(theirs)
  })

  it.each(['browser', 'headtts', 'local', 'remote', 'synthetic'] as const)(
    'gives way to one the person chose: %s',
    (mode) => {
      const chosen = settings(mode, { voice: 'Samantha' })
      expect(castVoice(chosen, june, true)).toBe(chosen)
    }
  )

  it('gives way to one the person chose: pocket', () => {
    const chosen = settings('pocket', { pocketTts: { serverUrl: 'http://localhost:8000', voice: 'alba' } })
    expect(castVoice(chosen, june, true)).toBe(chosen)
  })

  it.each([
    ['orb:jane', 'af_heart'],
    ['orb:john', 'bm_george'],
    ['orb:sasha', 'bf_emma'],
    ['orb:jack', 'am_michael']
  ])('keeps the neural presenter’s own voice on %s unless a voice is chosen', (source, kokoro) => {
    const presenter = characterFor(source)
    expect(presenter?.source).toBe(source)
    expect(castVoice(settings('headtts'), presenter, false).kokoro).toBe(kokoro)
    expect(castVoice(settings('browser'), presenter, false).recordings).toBeUndefined()
    const chosen = settings('headtts', { voice: 'af_bella' })
    expect(castVoice(chosen, presenter, false)).toBe(chosen)
  })

  it('leaves an avatar outside the cast as it was', () => {
    for (const mode of ['browser', 'headtts', 'local', 'pocket', 'remote'] as const) {
      const theirs = settings(mode)
      expect(castVoice(theirs, undefined, true)).toBe(theirs)
    }
  })
})
