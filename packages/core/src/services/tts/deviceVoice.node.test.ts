import { describe, expect, it } from 'vitest'

import { deviceVoice } from './deviceVoice'

const voice = (name: string, lang: string, localService = true, voiceURI = name) =>
  ({ name, lang, localService, voiceURI, default: false }) as SpeechSynthesisVoice

const mac = [
  voice('Albert', 'en-US'),
  voice('Daniel', 'en-GB', true, 'com.apple.voice.compact.en-GB.Daniel'),
  voice('Moira', 'en-IE'),
  voice('Samantha', 'en-US'),
  voice('Thomas', 'fr-FR'),
  voice('Google UK English Female', 'en-GB', false),
  voice('Google UK English Male', 'en-GB', false)
]
const windows = [
  voice('Microsoft David - English (United States)', 'en-US'),
  voice('Microsoft Hazel - English (United Kingdom)', 'en-GB'),
  voice('Microsoft Zira - English (United States)', 'en-US'),
  voice('Microsoft Sonia Online (Natural) - English (United Kingdom)', 'en-GB', false)
]
const android = [voice('English United States', 'en_US'), voice('English United Kingdom', 'en_GB')]
const named = (...args: Parameters<typeof deviceVoice>) => deviceVoice(...args)?.name

describe('the voice of the device', () => {
  it('is the one chosen in the settings, by its address or its name', () => {
    expect(named(mac, 'com.apple.voice.compact.en-GB.Daniel')).toBe('Daniel')
    expect(named(mac, 'Albert')).toBe('Albert')
  })

  it('sounds like the character: a woman or a man, with their accent', () => {
    expect(named(mac, 'male', 'en-GB')).toBe('Daniel')
    expect(named(mac, 'female', 'en-US')).toBe('Samantha')
    expect(named(windows, 'female', 'en-GB')).toBe('Microsoft Hazel - English (United Kingdom)')
    expect(named(windows, 'female', 'en-US')).toBe('Microsoft Zira - English (United States)')
    expect(named(windows, 'male', 'en-GB')).toBe('Microsoft David - English (United States)')
  })

  it('keeps the words on the device where it can, even when the accent is wrong', () => {
    expect(named(mac, 'female', 'en-GB')).toBe('Samantha')
    expect(named(mac.slice(-2), 'female', 'en-GB')).toBe('Google UK English Female')
  })

  it('is the finer of two that suit', () => {
    const finer = voice('Ava (Premium)', 'en-US')
    expect(named([...mac, finer], 'female', 'en-US')).toBe('Ava (Premium)')
  })

  it('goes by the accent where the names say nothing', () => {
    expect(named(android, 'female', 'en-GB')).toBe('English United Kingdom')
  })

  it('is left to the device for anything else', () => {
    expect(named(mac, '')).toBeUndefined()
    expect(named(mac, 'marius')).toBeUndefined()
    expect(named([voice('Thomas', 'fr-FR')], 'male', 'en-GB')).toBeUndefined()
    expect(named([], 'female', 'en-GB')).toBeUndefined()
  })
})
