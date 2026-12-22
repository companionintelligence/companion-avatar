import { describe, expect, it } from 'vitest'

import { AvatarOptions } from '../../components/scene/avatar/AvatarOptions'
import { defaultTTSConfig } from '../tts/ttsConfig'
import { CAST, castVoice, characterFor, characterName } from '.'

describe('the cast', () => {
  it('are avatars the app has, each playing one part', () => {
    const sources = Object.values(AvatarOptions) as string[]
    for (const { source, name } of CAST) expect(sources, name).toContain(source)
    for (const key of ['id', 'source', 'name'] as const)
      expect(new Set(CAST.map((character) => character[key])).size).toBe(CAST.length)
  })

  it('have names nobody else in the list answers to', () => {
    for (const { name, source } of CAST) {
      const other = (AvatarOptions as Record<string, string>)[name]
      expect(other === undefined || other === source, name).toBe(true)
    }
  })

  it('give their name to their avatar, and the rest keep their own', () => {
    expect(characterName(AvatarOptions['Rocketbox Female 07'])).toBe('June')
    expect(characterName(AvatarOptions.Aria)).toBe('Aria')
    expect(characterName('https://example.com/me.vrm')).toBeUndefined()
    expect(characterFor(null)).toBeUndefined()
  })
})

describe('the voice of a character', () => {
  const [june] = CAST
  const settings = { ...defaultTTSConfig, mode: 'browser' as const, voice: undefined }

  it('is recorded only where every word is written in advance', () => {
    expect(castVoice(settings, june, true)).toMatchObject({ voice: 'female', recordings: 'june' })
    expect(castVoice(settings, june, false).recordings).toBeUndefined()
  })

  it('gives way to one the person chose', () => {
    const chosen = { ...settings, voice: 'Samantha' }
    expect(castVoice(chosen, june, true)).toBe(chosen)
  })

  it('leaves an avatar outside the cast as it was', () => {
    expect(castVoice(settings, undefined, true)).toBe(settings)
  })
})
