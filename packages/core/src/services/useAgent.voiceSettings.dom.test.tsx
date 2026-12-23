import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentCallbacks, AgentConfig } from './useAgent'
import { createFakeMicrophone, createFakeVad, flush, type FakeVad } from './vad/micVad.fake'
import type { MicStreamHooks } from './vad/micVadController'

/**
 * What is spoken after a settings change, through the real useAgent. The browser recognizer is made once, on the
 * first speech the VAD hears, and is kept. So every case here speaks once, changes something, and speaks again.
 * MicVAD, SpeechRecognition and the chat proxy are faked, and so are the face and body services, which import
 * three (the jsdom project cannot resolve it).
 */
vi.mock('./emote/useEmoteService', () => {
  const service = { state: {}, actions: { performAction: () => {}, reset: () => {}, onBargeIn: () => {} } }
  return { useEmoteService: () => service }
})
vi.mock('./visemes/useVisemeService', () => {
  const service = { state: {}, actions: { generateSequence: () => {}, reset: () => {} } }
  return { useVisemeService: () => service }
})
vi.mock('./animation/useAnimationService', () => {
  const service = { state: {}, actions: { performAction: () => {}, clearQueue: () => {}, setPersonality: () => {} } }
  return { useAnimationService: () => service }
})

type VADOptions = MicStreamHooks & { onSpeechStart: () => void; onSpeechEnd: (audio: Float32Array) => void }

const library = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('@ricky0123/vad-web', () => ({ MicVAD: { new: library.create } }))
vi.mock('./vad/vadAssets', () => ({ vadAssetPaths: () => ({ baseAssetPath: '/vad/', onnxWASMBasePath: '/vad/' }) }))

class FakeRecognition {
  static last: FakeRecognition
  static made = 0
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: ((event: unknown) => void) | null = null
  onresult: ((event: unknown) => void) | null = null
  constructor() {
    FakeRecognition.made++
    FakeRecognition.last = this
  }
  start() {
    this.onstart?.()
  }
  stop() {}
  abort() {}
  deliver(text: string, isFinal: boolean) {
    this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text, confidence: 1 }], { isFinal })] })
  }
}

const OLD_SERVER = 'http://old.test/api/chat'
const NEW_SERVER = 'http://new.test/api/chat'

const config = ({ server = OLD_SERVER, autoSubmitEnabled = true } = {}): AgentConfig => ({
  llm: { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: server },
  stt: { remote: false, language: 'en-US', continuous: true },
  vad: { microphoneEnabled: true, vadEnabled: true },
  autoSubmitEnabled,
  bargeInEnabled: true
})

/** Chat requests sent, oldest first. Each is answered at once with an empty reply. */
let requests: Array<{ url: string; messages: Array<{ role: string; content: string }> }>

let options: VADOptions
let useAgent: typeof import('./useAgent').useAgent

const settle = () =>
  act(async () => {
    await flush()
    await flush()
  })

async function mount(callbacks: AgentCallbacks = {}) {
  const view = renderHook((props) => useAgent(props.config, props.callbacks), {
    initialProps: { config: config(), callbacks }
  })
  // The language model service is ready 100 ms after it starts.
  await act(() => new Promise((resolve) => setTimeout(resolve, 150)))
  expect(view.result.current.state.llmReady).toBe(true)

  const change = async (next: AgentConfig, nextCallbacks = callbacks) => {
    view.rerender({ config: next, callbacks: nextCallbacks })
    await settle()
  }
  /** One utterance: the VAD hears it, the recognizer returns it, the VAD hears it end. */
  const say = async (text: string, interim?: string) => {
    await act(async () => options.onSpeechStart())
    await settle()
    if (interim) await act(async () => FakeRecognition.last.deliver(interim, false))
    await act(async () => FakeRecognition.last.deliver(text, true))
    await act(async () => options.onSpeechEnd(new Float32Array(160)))
    await settle()
  }
  /** The visitor's messages, as the chat shows them. */
  const chat = () => {
    const { messages, messageMap } = view.result.current.services.conversation.state
    return messages.map((id) => messageMap[id]).flatMap(({ isUser, text }) => (isUser ? [text] : []))
  }
  return { ...view, change, say, chat }
}

beforeEach(async () => {
  const microphone = createFakeMicrophone()
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: microphone.openStream } })
  library.create.mockReset().mockImplementation((given: VADOptions) => {
    options = given
    return Promise.resolve<FakeVad>(createFakeVad(given))
  })
  requests = []
  vi.stubGlobal('SpeechRecognition', FakeRecognition)
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    requests.push({ url, messages: JSON.parse(String(init.body)).messages })
    return new Response('data: {"type":"done"}\n\n')
  })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  FakeRecognition.made = 0
  vi.resetModules()
  ;({ useAgent } = await import('./useAgent'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('speech after a settings change, with the same browser recognizer', () => {
  it('goes to the chat server that is set now', async () => {
    const agent = await mount()
    await agent.say('first')

    await agent.change(config({ server: NEW_SERVER }))
    await agent.say('second')

    expect(requests.map((request) => request.url)).toEqual([OLD_SERVER, NEW_SERVER])
    expect(FakeRecognition.made).toBe(1)
  })

  it.each([
    ['off', true, ['first']],
    ['on', false, ['second']]
  ])('follows Auto-submit when it is turned %s', async (_to, before, shown) => {
    const agent = await mount()
    await agent.change(config({ autoSubmitEnabled: before }))
    await agent.say('first')

    await agent.change(config({ autoSubmitEnabled: !before }))
    await agent.say('second')

    expect(agent.chat()).toEqual(shown)
  })

  it('is sent with the conversation as it is now', async () => {
    const agent = await mount()
    await agent.say('first')

    await act(async () => agent.result.current.actions.submitMessage('my name is Ada'))
    await settle()
    await agent.say('what is my name')

    expect(requests.at(-1)!.messages.map((message) => message.content)).toEqual(
      expect.arrayContaining(['first', 'my name is Ada', 'what is my name'])
    )
  })

  it('is reported to the callbacks given now', async () => {
    const before = { onSTTResult: vi.fn(), onInterimTranscript: vi.fn() }
    const now = { onSTTResult: vi.fn(), onInterimTranscript: vi.fn() }
    const agent = await mount(before)
    await agent.say('first')
    before.onSTTResult.mockClear()
    before.onInterimTranscript.mockClear()

    await agent.change(config(), now)
    await agent.say('second', 'sec')

    expect(now.onSTTResult).toHaveBeenLastCalledWith(expect.objectContaining({ text: 'second', final: true }))
    expect(now.onInterimTranscript.mock.calls).toEqual([['sec'], ['']])
    expect(before.onSTTResult).not.toHaveBeenCalled()
    expect(before.onInterimTranscript).not.toHaveBeenCalled()
  })
})
