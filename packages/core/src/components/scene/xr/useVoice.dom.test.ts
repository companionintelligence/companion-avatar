import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AppConfigState, initialAppConfig } from '../../../app/appConfig'
import { STTSettingsState } from '../../../config/settingsStore'
import { __resetConsentForTests, requireConsent } from '../../../services/consent/remoteConsent'
import type { JuneTalk } from '../../../services/stt/useJuneTalk'
import { useVoice } from './useVoice'

const on = () => AppConfigState.get().microphone
const page = (microphone: boolean) => act(() => AppConfigState.set((now) => ({ ...now, microphone })))
const inHeadset = (talk?: JuneTalk) => renderHook(() => useVoice('Maya', talk)).result

beforeEach(() => vi.stubGlobal('webkitSpeechRecognition', class {}))
afterEach(() => {
  vi.unstubAllGlobals()
  __resetConsentForTests()
  AppConfigState.set(initialAppConfig)
  STTSettingsState.set((now) => ({ ...now, remote: false }))
})

it('turns the microphone on at a press, and off at the next', () => {
  const voice = inHeadset()
  expect([on(), voice.current?.label, voice.current?.live]).toEqual([false, 'Talk to Maya', false])
  act(() => voice.current?.toggle())
  expect([on(), voice.current?.label, voice.current?.live]).toEqual([true, 'Stop listening', true])
  act(() => voice.current?.toggle())
  expect([on(), voice.current?.error]).toEqual([false, undefined])
})

it('takes back what was turned on in the headset when the visitor leaves, and nothing else', () => {
  const voice = inHeadset()
  act(() => voice.current?.toggle())
  act(() => voice.current?.cancel())
  expect([on(), voice.current?.error]).toEqual([false, undefined])
  page(true)
  act(() => voice.current?.cancel())
  expect(on()).toBe(true)
})

it('says so when the page had to turn it off again, until the next press', () => {
  const voice = inHeadset()
  act(() => voice.current?.toggle())
  page(false)
  expect(voice.current?.error).toMatch(/could not be turned on/)
  act(() => voice.current?.toggle())
  expect(voice.current?.error).toBeUndefined()
})

it('leaves a guide its own way to talk', () => {
  const talk = { label: 'Send voice', stage: 'recording', toggle: vi.fn(), cancel: vi.fn() } as const
  expect(inHeadset(talk).current).toMatchObject({ ...talk, live: true })
})

it('is not offered where nothing could hear, or before the visitor has allowed it', () => {
  vi.unstubAllGlobals()
  expect(inHeadset().current).toBeUndefined()
  act(() => STTSettingsState.set((now) => ({ ...now, remote: true })))
  expect(inHeadset().current).toBeDefined()
  requireConsent()
  expect(inHeadset().current).toBeUndefined()
})
