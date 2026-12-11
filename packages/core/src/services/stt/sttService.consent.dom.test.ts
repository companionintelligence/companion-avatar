import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  __resetConsentForTests,
  answerConsent,
  askConsent,
  registerConsentPresenter,
  SYSTEM_SPEECH_ID,
  withdrawConsent
} from '../consent/remoteConsent'
import { useSTTService } from './sttService'

type Shell = Window & { Capacitor?: unknown; __TAURI_INTERNALS__?: unknown; webkitSpeechRecognition?: unknown }

/** Records what is asked of the system recognizer. */
const calls: string[] = []

class FakeRecognition {
  lang = ''
  continuous = false
  interimResults = false
  onstart = null
  onend = null
  onerror = null
  onresult = null
  start() {
    calls.push('start')
  }
  stop() {
    calls.push('stop')
  }
  abort() {
    calls.push('abort')
  }
}

let unregister: () => void = () => {}

beforeEach(() => {
  calls.length = 0
  localStorage.clear()
  __resetConsentForTests()
  unregister = registerConsentPresenter()
  ;(window as Shell).webkitSpeechRecognition = FakeRecognition
})

afterEach(() => {
  unregister()
  delete (window as Shell).Capacitor
  delete (window as Shell).__TAURI_INTERNALS__
  delete (window as Shell).webkitSpeechRecognition
  vi.restoreAllMocks()
})

const allowSystemSpeech = async () => {
  const answered = askConsent({ id: SYSTEM_SPEECH_ID, name: 'your device’s speech service' }, 'audio')
  act(() => answerConsent(true))
  await answered
}

describe('the system recognizer in the app', () => {
  it('is not started until its audio is allowed, and is dropped when that is withdrawn', async () => {
    ;(window as Shell).__TAURI_INTERNALS__ = {}
    const { result } = renderHook(() => useSTTService())

    act(() => result.current.actions.startListening())
    expect(calls).not.toContain('start')

    await allowSystemSpeech()
    expect(calls).toContain('start')

    calls.length = 0
    act(() => withdrawConsent(SYSTEM_SPEECH_ID))
    expect(calls).toContain('abort')
    expect(calls).not.toContain('start')
  })

  it('starts at once on iOS, whose own alert asks', () => {
    ;(window as Shell).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }
    const { result } = renderHook(() => useSTTService())

    act(() => result.current.actions.startListening())

    expect(calls).toContain('start')
  })

  it('starts at once on the web, where no consent applies', () => {
    const { result } = renderHook(() => useSTTService())

    act(() => result.current.actions.startListening())

    expect(calls).toContain('start')
  })
})
