import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LLMSettingsState } from '../../config/settingsStore'
import { llmCloud } from '../llm/models/llmCloud'
import { llmOllama } from '../llm/models/llmOllama'
import { llmProxy } from '../llm/models/llmProxy'
import type { LLMParams } from '../llm/llmTypes'
import { useLLMService } from '../llm/llmService'
import { transcribeRemote } from '../stt/remoteStt'
import { useTTSService } from '../tts/ttsService'
import {
  __resetConsentForTests,
  answerConsent,
  askConsent,
  consentApplies,
  CONSENT_STORAGE_KEY,
  ConsentDeclinedError,
  ConsentStore,
  hasConsent,
  registerConsentPresenter,
  requireConsent,
  serverDestination,
  SYSTEM_SPEECH_ID,
  useVoiceBlocked,
  voiceDestination,
  withdrawConsent
} from './remoteConsent'

type Shell = Window & { Capacitor?: unknown; webkitSpeechRecognition?: unknown }

const SERVER = 'https://box.example:8787'
const destination = { id: SERVER, name: 'box.example:8787' }

/** Runs the test as the iPhone app does, where consent applies. */
function inTheIPhoneApp() {
  ;(window as Shell).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }
}

/** The sheet's side of a question: waits for it, then answers. */
async function answer(allowed: boolean) {
  await waitFor(() => expect(ConsentStore.get().question).not.toBeNull())
  const { question } = ConsentStore.get()
  act(() => answerConsent(allowed))
  return question
}

const sse = () => new Response('data: {"type":"chunk","content":"ok."}\n\ndata: {"type":"done"}\n\n')

const params = (llmUrl: string): LLMParams => ({
  userMessage: 'something private',
  interrupt: 1,
  latestInterrupt: 1,
  messages: [{ role: 'system', content: 'be kind' }],
  llmUrl,
  llmModel: 'm',
  llmAuth: 'test-key'
})

let unregister: () => void = () => {}

beforeEach(() => {
  localStorage.clear()
  __resetConsentForTests()
  unregister = registerConsentPresenter()
})

afterEach(() => {
  unregister()
  delete (window as Shell).Capacitor
  delete (window as Shell).webkitSpeechRecognition
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('where a request goes', () => {
  it('names the server by its host, and keeps its port', () => {
    expect(serverDestination(`${SERVER}/api/chat`)).toEqual(destination)
    expect(serverDestination('wss://talk.example/room')).toEqual({ id: 'wss://talk.example', name: 'talk.example' })
  })

  it('is nowhere for the app’s own files', () => {
    expect(serverDestination('/api/chat')).toBeNull()
    expect(serverDestination(`${window.location.origin}/api/chat`)).toBeNull()
    expect(serverDestination('capacitor://localhost/api/chat')).toBeNull()
  })

  // Server transcription goes to the proxy in Settings (voiceRouteUrl), so that is the one asked about.
  it('names the proxy in Settings for server transcription', () => {
    const saved = LLMSettingsState.get()
    try {
      LLMSettingsState.set({ ...saved, llm_provider: 'proxy', proxy_url: `${SERVER}/api/chat` })
      expect(voiceDestination(true)).toEqual(destination)
    } finally {
      LLMSettingsState.set(saved)
    }
  })

  it('names Apple for the iPhone’s speech recognition, and nothing without a recognizer', () => {
    inTheIPhoneApp()
    expect(voiceDestination(false)).toBeNull()
    ;(window as Shell).webkitSpeechRecognition = class {}
    expect(voiceDestination(false)).toEqual({ id: SYSTEM_SPEECH_ID, name: 'Apple' })
  })
})

// A sheet of ours before the system's alert would be a custom message ahead of a permission request (App
// Review guideline 5.1.1(iv)), so iOS is left to ask about Apple's recognizer.
describe('Apple’s recognizer on iOS', () => {
  beforeEach(() => {
    inTheIPhoneApp()
    ;(window as Shell).webkitSpeechRecognition = class {}
  })

  it('is not asked about in the app, and voice input does not wait for an answer', async () => {
    const { result } = renderHook(() => useVoiceBlocked(false))
    expect(result.current).toBe(false)

    await expect(askConsent(voiceDestination(false), 'audio')).resolves.toBe(true)
    expect(ConsentStore.get().question).toBeNull()
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBeNull()
  })

  it('leaves a server’s transcription to be asked about', async () => {
    const answered = askConsent(destination, 'audio')
    await expect(answer(false)).resolves.toEqual({ destination, kind: 'audio' })
    await expect(answered).resolves.toBe(false)
  })

  // A build that still showed the sheet stored a yes. Withdraw could not take that back from iOS.
  it('is not listed from an answer an earlier build stored', () => {
    localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify([
        { id: SYSTEM_SPEECH_ID, name: 'Apple', kinds: ['audio'] },
        { ...destination, kinds: ['chat'] }
      ])
    )
    __resetConsentForTests()
    expect(ConsentStore.get().grants).toEqual([{ ...destination, kinds: ['chat'] }])
  })
})

describe('asking', () => {
  it('keeps a yes, per destination and kind, and does not ask again', async () => {
    const first = askConsent(destination, 'chat')
    await answer(true)

    await expect(first).resolves.toBe(true)
    await expect(askConsent(destination, 'chat')).resolves.toBe(true)
    expect(ConsentStore.get().question).toBeNull()
    expect(hasConsent(SERVER, 'audio')).toBe(false)
    expect(JSON.parse(localStorage.getItem(CONSENT_STORAGE_KEY)!)).toEqual([{ ...destination, kinds: ['chat'] }])
  })

  it('does not keep a no, so the next send asks again', async () => {
    const first = askConsent(destination, 'chat')
    await answer(false)
    await expect(first).resolves.toBe(false)

    const second = askConsent(destination, 'chat')
    await expect(answer(true)).resolves.toEqual({ destination, kind: 'chat' })
    await expect(second).resolves.toBe(true)
  })

  it('answers everyone waiting on the same question at once, and asks the others in turn', async () => {
    const chat = [askConsent(destination, 'chat'), askConsent(destination, 'chat')]
    const audio = askConsent(destination, 'audio')
    await answer(true)
    await expect(Promise.all(chat)).resolves.toEqual([true, true])
    expect(ConsentStore.get().question).toEqual({ destination, kind: 'audio' })
    await answer(false)
    await expect(audio).resolves.toBe(false)
  })

  it('refuses a send that is cancelled while it waits', async () => {
    const controller = new AbortController()
    const waiting = askConsent(destination, 'chat', controller.signal)
    controller.abort()
    await expect(waiting).resolves.toBe(false)
    expect(hasConsent(SERVER, 'chat')).toBe(false)
  })

  it('refuses when there is nothing on screen to ask with', async () => {
    unregister()
    await expect(askConsent(destination, 'chat')).resolves.toBe(false)
    unregister = () => {}
  })

  it('forgets a destination that is withdrawn', async () => {
    const first = askConsent(destination, 'chat')
    await answer(true)
    await first

    act(() => withdrawConsent(SERVER))
    expect(hasConsent(SERVER, 'chat')).toBe(false)
    expect(localStorage.getItem(CONSENT_STORAGE_KEY)).toBe('[]')
  })

  it('ignores stored answers it cannot read', () => {
    localStorage.setItem(CONSENT_STORAGE_KEY, '[{"id":"x","name":"y","kinds":["everything"]},{"id":1}]')
    __resetConsentForTests()
    expect(ConsentStore.get().grants).toEqual([])
  })
})

describe('senders in the app', () => {
  beforeEach(() => {
    inTheIPhoneApp()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  const senders: Array<[string, () => Promise<unknown>]> = [
    ['the proxy', () => llmProxy(params(`${SERVER}/api/chat`))],
    ['Ollama', () => llmOllama(params(SERVER))],
    ['an OpenAI-compatible server', () => llmCloud(params(`${SERVER}/v1/chat/completions`))],
    ['server transcription', () => transcribeRemote(new ArrayBuffer(8), 16000, { url: `${SERVER}/api/stt` })]
  ]

  it.each(senders)('sends nothing to %s until the person allows it', async (_name, send) => {
    const fetchMock = vi.fn(async () => sse())
    vi.stubGlobal('fetch', fetchMock)

    const sent = send()
    await waitFor(() => expect(ConsentStore.get().question?.destination).toEqual(destination))
    expect(fetchMock).not.toHaveBeenCalled()
    await answer(false)
    await sent

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sends once allowed, and does not follow a redirect to another host', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => sse())
    vi.stubGlobal('fetch', fetchMock)

    const sent = llmProxy(params(`${SERVER}/api/chat`))
    await answer(true)
    await expect(sent).resolves.toMatchObject({ success: true })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1]?.redirect).toBe('error')
  })

  // The Ollama client turns a bare host:port into an http:// address, so that is the one asked about.
  it('asks about the address the Ollama client really uses', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const sent = llmOllama(params('192.168.1.20:11434'))
    await expect(answer(false)).resolves.toMatchObject({
      destination: { id: 'http://192.168.1.20:11434', name: '192.168.1.20:11434' }
    })
    const result = await sent

    expect(result.error).toBeInstanceOf(ConsentDeclinedError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not send a reply to a server voice that was not allowed', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { result } = renderHook(() => useTTSService({ config: { mode: 'pocket', pocketTts: { serverUrl: SERVER, voice: 'v' } } }))

    await act(async () => {
      await result.current.actions.speak('A private reply.')
    })
    await expect(answer(false)).resolves.toEqual({ destination, kind: 'speech' })
    await act(async () => {})

    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('the chat in the app', () => {
  const config = { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: `${SERVER}/api/chat` } as const
  const request = { text: 'something private', human: true, final: true, bargein: true, interrupt: 1 }

  beforeEach(() => {
    inTheIPhoneApp()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  it('says a refused message was not sent, and never sends it with a later one', async () => {
    const bodies: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        bodies.push(String(init?.body))
        return sse()
      })
    )
    const onResponse = vi.fn()
    const { result } = renderHook(() => useLLMService({ config, onResponse }))
    await waitFor(() => expect(result.current.state.ready).toBe(true))

    let turn!: Promise<void>
    act(() => {
      turn = result.current.actions.processUserInput(request) as unknown as Promise<void>
    })
    await answer(false)
    await act(() => turn)

    expect(bodies).toEqual([])
    expect(onResponse).toHaveBeenCalledWith(
      expect.objectContaining({ breath: 'Not sent. You haven’t allowed sharing your chat with box.example:8787.', notice: true })
    )
    expect(result.current.state.messages).toHaveLength(1)

    act(() => {
      turn = result.current.actions.processUserInput({ ...request, text: 'a later message', interrupt: 2 }) as unknown as Promise<void>
    })
    await answer(true)
    await act(() => turn)

    expect(bodies).toHaveLength(1)
    expect(bodies[0]).toContain('a later message')
    expect(bodies[0]).not.toContain('something private')
  })

  it('does not record a message that was cancelled while the question was open', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => sse()))
    const { result } = renderHook(() => useLLMService({ config }))
    await waitFor(() => expect(result.current.state.ready).toBe(true))

    act(() => {
      void result.current.actions.processUserInput(request)
    })
    await waitFor(() => expect(ConsentStore.get().question).not.toBeNull())
    await act(async () => result.current.actions.cancel())

    expect(result.current.state.messages).toHaveLength(1)
    expect(fetch).not.toHaveBeenCalled()
  })
})

// The visionOS build calls requireConsent(). Its bundle comes from a server, so that server is a destination too.
describe('the visionOS build', () => {
  const own = { id: window.location.origin, name: window.location.host }

  beforeEach(() => {
    requireConsent()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  it('counts its own server as a destination, where a native shell does not', () => {
    expect(serverDestination(`${window.location.origin}/api/chat`)).toEqual(own)
    expect(consentApplies()).toBe(true)
  })

  it('asks before a request to its own server, and sends once allowed', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => sse())
    vi.stubGlobal('fetch', fetchMock)

    const sent = llmProxy(params(`${window.location.origin}/api/chat`))
    await waitFor(() => expect(ConsentStore.get().question?.destination).toEqual(own))
    expect(fetchMock).not.toHaveBeenCalled()
    await answer(true)
    await expect(sent).resolves.toMatchObject({ success: true })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1]?.redirect).toBe('error')
  })

  it('remembers a yes for that server and kind, and asks again once it is withdrawn', async () => {
    const first = askConsent(own, 'chat')
    await answer(true)
    await expect(first).resolves.toBe(true)
    await expect(askConsent(own, 'chat')).resolves.toBe(true)
    expect(ConsentStore.get().question).toBeNull()

    act(() => withdrawConsent(own.id))
    const again = askConsent(own, 'chat')
    await expect(answer(false)).resolves.toEqual({ destination: own, kind: 'chat' })
    await expect(again).resolves.toBe(false)
  })

  it('keeps the microphone off until the server’s transcription is allowed', async () => {
    const saved = LLMSettingsState.get()
    try {
      LLMSettingsState.set({ ...saved, llm_provider: 'proxy', proxy_url: `${window.location.origin}/api/chat` })
      const { result } = renderHook(() => useVoiceBlocked(true))
      expect(result.current).toBe(true)

      const asked = askConsent(own, 'audio')
      await answer(true)
      await expect(asked).resolves.toBe(true)
      expect(result.current).toBe(false)
    } finally {
      LLMSettingsState.set(saved)
    }
  })
})

describe('the web build', () => {
  it('sends as before, with no question', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => sse())
    vi.stubGlobal('fetch', fetchMock)
    vi.spyOn(console, 'log').mockImplementation(() => {})

    await llmProxy(params(`${SERVER}/api/chat`))

    expect(ConsentStore.get().question).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1]).not.toHaveProperty('redirect')
  })
})
