import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentCallbacks, AgentConfig, AgentService } from './useAgent'
import { createFakeMicrophone, createFakeVad, deferred, type FakeVad } from './vad/micVad.fake'
import type { MicStreamHooks } from './vad/micVadController'

/**
 * Voice turns through the real agent: useAgent with its real VAD, STT, LLM, TTS, cue and conversation
 * services. What a browser would provide is faked: MicVAD, SpeechRecognition, Web Audio, and the proxy's
 * /api/chat (a stream the test writes), /api/tts and /api/stt. So are the face and body services, which
 * import three; the jsdom project cannot resolve it (dedupe points at the root). They are only watched.
 *
 * A "breath" is one piece of a reply that is spoken on its own.
 */

// ---- Face and body ---------------------------------------------------------

const face = vi.hoisted(() => ({
  emoteBargeIn: vi.fn(),
  visemeReset: vi.fn(),
  clearGestures: vi.fn()
}))

vi.mock('./emote/useEmoteService', () => {
  const actions = { performAction: () => {}, reset: () => {}, onBargeIn: face.emoteBargeIn }
  const service = { state: {}, actions }
  return { useEmoteService: () => service }
})

vi.mock('./visemes/useVisemeService', () => {
  const service = { state: {}, actions: { generateSequence: () => {}, reset: face.visemeReset } }
  return { useVisemeService: () => service }
})

vi.mock('./animation/useAnimationService', () => {
  const actions = { performAction: () => {}, clearQueue: face.clearGestures }
  const service = { state: {}, actions }
  return { useAnimationService: () => service }
})

// ---- MicVAD ---------------------------------------------------------------

type VADOptions = MicStreamHooks & {
  onSpeechRealStart: () => void
  redemptionMs: number
  onSpeechStart: () => void
  onSpeechEnd: (audio: Float32Array) => void
  onVADMisfire: () => void
  onFrameProcessed: (probs: { isSpeech: number }) => void
}

/** The detector of micVad.fake.ts, which opens the microphone through the streams the app gives it. */
type FakeMicVAD = FakeVad & { options: VADOptions }

const mics = vi.hoisted(() => ({
  instances: [] as unknown[],
  /** When held, MicVAD.new stays pending until a test releases it (a slow model load). */
  hold: false,
  /** When set, MicVAD.new fails with it (a model that does not load). */
  loadError: null as Error | null,
  held: [] as Array<() => void>
}))

vi.mock('@ricky0123/vad-web', () => ({
  MicVAD: {
    new: (options: VADOptions) => {
      const make = () => {
        const detector = Object.assign(createFakeVad(options), { options })
        mics.instances.push(detector)
        return detector
      }
      if (mics.loadError) return Promise.reject(mics.loadError)
      if (!mics.hold) return Promise.resolve(make())
      return new Promise((resolve) => mics.held.push(() => resolve(make())))
    }
  }
}))
vi.mock('./vad/vadAssets', () => ({ vadAssetPaths: () => ({ baseAssetPath: '/vad/', onnxWASMBasePath: '/vad/' }) }))

const micInstances = () => mics.instances as FakeMicVAD[]
const mic = () => micInstances()[0]

/** What getUserMedia hands out. Its live tracks are the microphone being open. */
let microphone: ReturnType<typeof createFakeMicrophone>
/** Set to have the browser refuse the microphone. */
let refuseMicrophone = false
const getUserMedia = () =>
  refuseMicrophone
    ? Promise.reject(new DOMException('Permission denied', 'NotAllowedError'))
    : microphone.openStream()

// ---- SpeechRecognition -----------------------------------------------------

class FakeRecognition {
  static instances: FakeRecognition[] = []
  static starts = 0
  lang = ''
  continuous = false
  interimResults = false
  running = false
  aborts = 0
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: ((event: unknown) => void) | null = null
  onresult: ((event: unknown) => void) | null = null
  constructor() {
    FakeRecognition.instances.push(this)
  }
  start() {
    FakeRecognition.starts++
    this.running = true
    this.onstart?.()
  }
  stop() {
    if (!this.running) return
    this.running = false
    this.onend?.()
  }
  abort() {
    this.aborts++
    this.stop()
  }
  final(text: string) {
    this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text, confidence: 1 }], { isFinal: true })] })
  }
}

// ---- Web Audio -------------------------------------------------------------

class FakeSource {
  static started: FakeSource[] = []
  buffer: unknown = null
  onended: (() => void) | null = null
  stopped = false
  connect() {}
  disconnect() {}
  start() {
    FakeSource.started.push(this)
  }
  stop() {
    this.stopped = true
    this.onended?.()
  }
}

class FakeAudioContext {
  state = 'running'
  currentTime = 0
  destination = {}
  createGain() {
    return { gain: { value: 0 }, connect() {}, disconnect() {} }
  }
  createBufferSource() {
    return new FakeSource()
  }
  createAnalyser() {
    return { fftSize: 256, smoothingTimeConstant: 0, frequencyBinCount: 128, connect() {}, disconnect() {} }
  }
  decodeAudioData() {
    return Promise.resolve({ duration: 1 })
  }
}

// ---- The proxy --------------------------------------------------------------

interface ChatCall {
  messages: Array<{ role: string; content: string }>
  signal: AbortSignal | undefined
  /** Streams one breath of the reply. */
  breath: (sentence: string) => Promise<void>
  done: () => Promise<void>
}
interface TTSCall {
  text: string
  signal: AbortSignal | undefined
  respond: () => Promise<void>
  /** The proxy answers that its voice server is not running. */
  fail: () => Promise<void>
}
interface STTCall {
  signal: AbortSignal | undefined
  respond: (text: string) => Promise<void>
}

let chats: ChatCall[] = []
let speeches: TTSCall[] = []
let transcriptions: STTCall[] = []

const flush = async () => {
  await act(async () => {
    for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const wait = async (ms: number) => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms))
  })
}

const aborted = () => new DOMException('The operation was aborted.', 'AbortError')

/** A response that stays pending until the test answers it, and rejects on abort as fetch does. */
const pendingResponse = (signal: AbortSignal | undefined, onAnswer: (answer: (response: Response) => void) => void) =>
  new Promise<Response>((resolve, reject) => {
    signal?.addEventListener('abort', () => reject(aborted()))
    onAnswer(resolve)
  })

const fakeFetch = vi.fn((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = String(input)
  const signal = init?.signal ?? undefined

  if (url.startsWith('/api/chat')) {
    let stream!: ReadableStreamDefaultController<Uint8Array>
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        stream = controller
      }
    })
    signal?.addEventListener('abort', () => stream.error(aborted()))
    const send = async (event: object) => {
      try {
        stream.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`))
      } catch {
        // The client has gone: it aborted the request.
      }
      await flush()
    }
    let sent = 0
    chats.push({
      messages: JSON.parse(String(init?.body)).messages,
      signal,
      breath: async (sentence) => {
        // The splitter closes a breath at the first mark after its first fragment.
        await send({ type: 'chunk', content: sent++ ? ` ${sentence}` : sentence })
        await send({ type: 'chunk', content: '.' })
      },
      done: async () => {
        await send({ type: 'done' })
        try {
          stream.close()
        } catch {
          // Already closed or errored.
        }
        await flush()
      }
    })
    return Promise.resolve(new Response(body))
  }

  if (url.startsWith('/api/tts')) {
    return pendingResponse(signal, (answer) => {
      speeches.push({
        text: JSON.parse(String(init?.body)).text,
        signal,
        respond: async () => {
          answer(new Response(new ArrayBuffer(8)))
          await flush()
        },
        fail: async () => {
          answer(new Response(null, { status: 502 }))
          await flush()
        }
      })
    })
  }

  if (url.startsWith('/api/stt')) {
    return pendingResponse(signal, (answer) => {
      transcriptions.push({
        signal,
        respond: async (text) => {
          answer(new Response(JSON.stringify({ text }), { headers: { 'content-type': 'application/json' } }))
          await flush()
        }
      })
    })
  }

  return Promise.reject(new Error(`unexpected request: ${url}`))
})

// ---- The agent --------------------------------------------------------------

let useAgent: typeof import('./useAgent').useAgent
let isAtWork: typeof import('./useAgent').isAtWork
let useCrisisHelp: typeof import('./crisis/crisisHelp').useCrisisHelp

const config = (over: Partial<AgentConfig> = {}): AgentConfig => ({
  llm: { llm_provider: 'proxy', activation_state: 'chat-only', proxy_url: '/api/chat' },
  tts: { mode: 'remote' },
  stt: { remote: false, language: 'en-US', continuous: true },
  vad: { microphoneEnabled: true, vadEnabled: true },
  autoSubmitEnabled: true,
  bargeInEnabled: true,
  ...over
})

const remoteConfig = (over: Partial<AgentConfig> = {}) =>
  config({ stt: { remote: true, language: 'en-US', continuous: true }, ...over })

async function mountAgent(initial: AgentConfig = config(), callbacks: AgentCallbacks = {}) {
  const hook = renderHook((props: AgentConfig) => useAgent(props, callbacks), { initialProps: initial })
  // The LLM service becomes ready 100 ms after mounting.
  await wait(150)
  await flush()
  const agent = (): AgentService => hook.result.current
  return { ...hook, agent }
}

type Mounted = Awaited<ReturnType<typeof mountAgent>>

const type = async ({ agent }: Mounted, text: string) => {
  await act(async () => {
    agent().actions.submitMessage(text)
  })
  await flush()
}

/** An utterance through the browser's recognizer: the VAD hears speech, and the recognizer finalizes it. */
const say = async (text: string) => {
  await act(async () => {
    mic().options.onSpeechStart()
  })
  await flush()
  await act(async () => {
    FakeRecognition.instances[0].final(text)
    mic().options.onSpeechEnd(new Float32Array(160))
  })
  await flush()
}

/** An utterance heard by the VAD, not yet transcribed (remote speech-to-text). */
const utter = async () => {
  await act(async () => {
    mic().options.onSpeechStart()
  })
  await flush()
  await act(async () => {
    mic().options.onSpeechEnd(new Float32Array(160))
  })
  await flush()
}

/** The status pill's Stop, as apps/web wires it. */
const pressStop = async ({ agent }: Mounted) => {
  await act(async () => {
    agent().actions.stopSpeaking()
    agent().actions.stopVADListening()
    agent().actions.toggleMicrophone(false)
  })
  await flush()
}

const FIRST = 'Once upon a time there was a red fox'
const SECOND = 'The fox lived beside a quiet river'
const THIRD = 'One morning the river froze over'

/**
 * Asks for a story and takes it to the middle of being spoken: the first breath is playing, the second is
 * waiting for its audio, and the model is still streaming.
 */
async function startStory(mounted: Mounted) {
  await type(mounted, 'tell me a story')
  await chats[0].breath(FIRST)
  await chats[0].breath(SECOND)
  await speeches[0].respond()
  expect(FakeSource.started).toHaveLength(1)
  expect(FakeSource.started[0].stopped).toBe(false)
}

/** What must be true once the story has been cancelled, however it was cancelled. */
async function expectStoryCancelled() {
  expect(chats[0].signal?.aborted, 'the model request is aborted').toBe(true)
  expect(FakeSource.started[0].stopped, 'the audio that was playing is stopped').toBe(true)
  for (const request of speeches.slice(1).filter((speech) => speech.text.includes('fox'))) {
    expect(request.signal?.aborted, `the pending speech request "${request.text}" is aborted`).toBe(true)
  }
  // More of the old reply arrives late. None of it is spoken.
  const before = speeches.length
  await chats[0].breath(THIRD)
  await chats[0].done()
  const later = speeches.slice(before).map((speech) => speech.text)
  expect(later.filter((text) => text.includes('froze'))).toEqual([])
  expect(speeches.map((speech) => speech.text).filter((text) => text.includes("couldn't reach"))).toEqual([])
}

beforeEach(async () => {
  mics.instances = []
  mics.hold = false
  mics.held = []
  mics.loadError = null
  microphone = createFakeMicrophone()
  refuseMicrophone = false
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
  FakeRecognition.instances = []
  FakeRecognition.starts = 0
  FakeSource.started = []
  chats = []
  speeches = []
  transcriptions = []
  fakeFetch.mockClear()
  face.emoteBargeIn.mockClear()
  face.visemeReset.mockClear()
  face.clearGestures.mockClear()

  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('fetch', fakeFetch)
  vi.stubGlobal('AudioContext', FakeAudioContext)
  vi.stubGlobal('SpeechRecognition', FakeRecognition)

  // A fresh module graph: the TTS queue's id counter and the shared audio graph are module state.
  vi.resetModules()
  ;({ useAgent, isAtWork } = await import('./useAgent'))
  // The avatar has said that it is an AI, as it does before the first answer.
  ;(await import('./safety/aiNotice')).aiNoticeTold()
  ;({ useCrisisHelp } = await import('./crisis/crisisHelp'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('audio during a visitor gesture', () => {
  it('stops and replays recorded sentences through the real queue without a mic, model call or extra messages', async () => {
    const { tourPlayback } = await import('./tts/tourPlayback')
    const { tourReply } = await import('./llm/config/bay07')
    const recordings = vi.fn(async () => new Response(new Uint8Array(4), { headers: { 'Content-Type': 'audio/mpeg' } }))
    vi.stubGlobal('fetch', recordings)
    const { agent } = await mountAgent(config({
      llm: { llm_provider: 'script' },
      tts: { mode: 'browser', recordings: 'june' },
      vad: { microphoneEnabled: false }
    }))
    act(() => { agent().actions.addMessage(tourReply('tape'), false) })
    const [id] = agent().state.messages
    const control = () => tourPlayback(agent(), agent().actions.getMessagebyId(id), { id: 'june', name: 'June' })
    expect(control()?.action).toBe('Replay')
    act(() => control()?.run())
    await flush()
    expect(FakeSource.started).toHaveLength(1)
    expect(control()?.action).toBe('Stop')
    act(() => control()?.run())
    await flush()
    expect(FakeSource.started[0].stopped).toBe(true)
    expect(agent().actions.getTTSQueueStatus().queueLength).toBe(0)
    expect(control()?.action).toBe('Replay')
    act(() => control()?.run())
    await flush()
    await act(async () => { FakeSource.started[1].onended?.() })
    await flush()
    await act(async () => { FakeSource.started[2].onended?.() })
    await flush()
    expect(control()?.action).toBe('Replay')
    // The second sentence is fetched while the first is spoken, on both tries.
    expect(recordings.mock.calls.map((args: unknown[]) => args[0])).toEqual([
      '/assets/environments/bay07/june-00.mp3',
      '/assets/environments/bay07/june-01.mp3',
      '/assets/environments/bay07/june-00.mp3',
      '/assets/environments/bay07/june-01.mp3'
    ])
    expect(agent().state.messages).toEqual([id])
    expect(FakeRecognition.starts).toBe(0)
    expect(mics.instances).toHaveLength(0)
  })

  it('resumes the tour on the tap before fetching, without waiting for sound to start', async () => {
    const resume = vi.fn(() => new Promise<void>(() => {}))
    class Suspended extends FakeAudioContext {
      state = 'suspended'
      resume = resume
    }
    vi.stubGlobal('AudioContext', Suspended)
    const mounted = await mountAgent(config({ tts: { mode: 'browser', recordings: 'june' } }))
    act(() => {
      mounted.agent().actions.submitMessage('  ')
      expect(resume).not.toHaveBeenCalled()
      mounted.agent().actions.submitMessage('Show me the tape drives')
      expect(resume).toHaveBeenCalledTimes(1)
    })
    await flush()
    expect(chats).toHaveLength(1)
  })

  it('still sends the question if the audio device cannot open', async () => {
    vi.stubGlobal('AudioContext', class { constructor() { throw new Error('unavailable') } })
    const mounted = await mountAgent()
    await type(mounted, 'What is Hub?')
    expect(chats).toHaveLength(1)
  })
})

describe('voice turns use the current state, not the state of the render that opened the mic', () => {
  it('answers by voice once the connection is verified, though the mic opened before the check', async () => {
    const unverified = config({ llm: { llm_provider: 'proxy', activation_state: 'unverified', proxy_url: '/api/chat' } })
    const mounted = await mountAgent(unverified)
    // The recognizer is made on the first speech the VAD hears, while the connection is still unverified.
    await utter()

    mounted.rerender(config())
    await wait(150)
    await say('what time is it')

    expect(chats).toHaveLength(1)
    expect(chats[0].messages.at(-1)).toEqual({ role: 'user', content: 'what time is it' })
  })

  it.each([
    ['the browser recognizer', config],
    ['remote speech-to-text', remoteConfig]
  ])('sends the conversation so far with a turn spoken through %s', async (_path, makeConfig) => {
    const mounted = await mountAgent(makeConfig())
    // The recognizer, where there is one, is made before the conversation starts.
    await utter()
    await type(mounted, 'my name is Ada')
    await chats[0].breath('It is very good to meet you')
    await chats[0].done()

    if (makeConfig === remoteConfig) {
      await utter()
      await transcriptions.at(-1)!.respond('what is my name')
    } else {
      await say('what is my name')
    }

    expect(chats).toHaveLength(2)
    expect(chats[1].messages.map((message) => message.content)).toEqual(
      expect.arrayContaining(['my name is Ada', 'It is very good to meet you.', 'what is my name'])
    )
  })

  it('restarts the recognizer after a result while the VAD still hears speech', async () => {
    await mountAgent()
    await act(async () => {
      mic().options.onSpeechStart()
    })
    await flush()
    const started = FakeRecognition.starts

    await act(async () => {
      FakeRecognition.instances[0].final('the first part')
    })
    await wait(300)

    expect(FakeRecognition.starts).toBe(started + 1)
    expect(FakeRecognition.instances[0].running).toBe(true)
  })

  it('stops the audio when a stop phrase is spoken', async () => {
    const mounted = await mountAgent()
    // The recognizer exists before the reply starts, as it does once anything has been said.
    await utter()
    await startStory(mounted)

    await say('stop')

    await expectStoryCancelled()
  })
})

describe('one way to cancel a turn', () => {
  it('Stop cancels the reply while the model is still streaming it', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)

    await pressStop(mounted)

    await expectStoryCancelled()
    expect(mounted.agent().state.llmThinking).toBe(false)
  })

  it('Stop closes the face and drops the queued gestures', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)
    face.emoteBargeIn.mockClear()
    face.visemeReset.mockClear()
    face.clearGestures.mockClear()

    await pressStop(mounted)

    expect(face.emoteBargeIn).toHaveBeenCalled()
    expect(face.visemeReset).toHaveBeenCalled()
    expect(face.clearGestures).toHaveBeenCalled()
  })

  it('interrupts on confirmed speech, before transcription, but ignores an isolated noise', async () => {
    const mounted = await mountAgent(remoteConfig())
    await startStory(mounted)
    const vad = mic().options
    expect(vad.redemptionMs).toBe(768)
    await act(async () => { vad.onSpeechStart(); vad.onVADMisfire() })
    expect(FakeSource.started[0].stopped).toBe(false)
    await act(async () => { vad.onSpeechStart(); vad.onSpeechRealStart() })
    expect(transcriptions).toHaveLength(0)
    await expectStoryCancelled()
    await act(async () => { vad.onSpeechEnd(new Float32Array(160)) })
    await flush()
    await transcriptions[0].respond('what about tomorrow')
    expect(chats).toHaveLength(2)
  })

  it('ignores confirmed speech while interruption is disabled', async () => {
    const mounted = await mountAgent(remoteConfig({ bargeInEnabled: false }))
    await startStory(mounted)
    await act(async () => { mic().options.onSpeechStart(); mic().options.onSpeechRealStart() })
    expect(FakeSource.started[0].stopped).toBe(false)
  })

  // The page says from then on that no AI is answering.
  it('a change to the scripted demo cancels the reply', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)
    mounted.rerender(config({ llm: { llm_provider: 'script', activation_state: 'demo-only' } }))
    await flush()
    await expectStoryCancelled()
  })

  it('and one that has not begun yet', async () => {
    const mounted = await mountAgent()
    await type(mounted, 'tell me a story')
    mounted.rerender(config({ llm: { llm_provider: 'script', activation_state: 'demo-only' } }))
    await flush()
    expect(chats[0].signal?.aborted).toBe(true)
    await chats[0].breath(FIRST)
    await chats[0].done()
    expect(speeches.filter(({ text }) => text.includes('fox'))).toEqual([])
    expect(mounted.agent().state.llmThinking).toBe(false)
  })

  it('a barge-in cancels the reply', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)

    await act(async () => {
      mounted.agent().actions.triggerBargein()
    })
    await flush()

    await expectStoryCancelled()
  })

  it('a typed message cancels the reply and gets its own', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)

    await type(mounted, 'what is the weather')

    await expectStoryCancelled()
    expect(chats).toHaveLength(2)
    const before = speeches.length
    await chats[1].breath('It is sunny and warm outside today')
    expect(speeches.slice(before).map((speech) => speech.text)).toEqual(['It is sunny and warm outside today.'])
    await speeches.at(-1)!.respond()
    expect(FakeSource.started).toHaveLength(2)
    expect(FakeSource.started[1].stopped).toBe(false)
  })

  it('an utterance through the browser recognizer cancels the reply', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)

    await say('what is the weather')

    await expectStoryCancelled()
    expect(chats).toHaveLength(2)
  })

  it('an utterance through remote speech-to-text cancels the reply', async () => {
    const mounted = await mountAgent(remoteConfig())
    await startStory(mounted)

    await utter()
    await transcriptions[0].respond('what is the weather')

    await expectStoryCancelled()
    expect(chats).toHaveLength(2)
  })

  it('an utterance that transcribes to nothing cancels nothing', async () => {
    const mounted = await mountAgent(remoteConfig())
    await startStory(mounted)

    await utter()
    await transcriptions[0].respond('')

    expect(chats[0].signal?.aborted).toBeFalsy()
    expect(FakeSource.started[0].stopped).toBe(false)
    expect(chats).toHaveLength(1)
  })

  it('keeps the cancelled reply apart from the next one in the chat', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)

    await type(mounted, 'what is the weather')
    await chats[1].breath('It is sunny and warm outside today')
    await chats[1].done()

    const { agent } = mounted
    const shown = agent().state.messages.map((id) => agent().services.conversation.actions.getMessagebyId(id).text)
    expect(shown).toEqual([
      'tell me a story',
      `${FIRST}. ${SECOND}.`,
      'what is the weather',
      'It is sunny and warm outside today.'
    ])
  })

  it('records a cancelled turn once, however the history is read afterwards', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)
    await pressStop(mounted)
    await chats[0].done()

    expect(mounted.agent().state.llmMessages.slice(1)).toEqual([
      { role: 'user', content: 'tell me a story' },
      { role: 'assistant', content: `${FIRST}. ${SECOND}.` }
    ])
  })

  it('adds no empty message when the chat was cleared while a reply was streaming', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)
    await act(async () => {
      mounted.agent().actions.clearAllMessages()
    })

    await pressStop(mounted)

    expect(mounted.agent().state.messages).toEqual([])
  })

  it('sends what was said of a cancelled turn with the message that cancelled it', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)

    await type(mounted, 'go on')

    expect(chats[1].messages.slice(1)).toEqual([
      { role: 'user', content: 'tell me a story' },
      { role: 'assistant', content: `${FIRST}. ${SECOND}.` },
      { role: 'user', content: 'go on' }
    ])
  })
})

// A phone's screen is kept on for as long as this says so.
describe('the agent is at work', () => {
  it('from the message to the last word, also while a slow server lets the voice wait', async () => {
    const mounted = await mountAgent()
    const state = () => mounted.agent().state
    const endSpeech = async (index: number) => {
      await act(async () => FakeSource.started[index].onended?.())
      await flush()
    }
    expect(isAtWork(state())).toBe(false)

    await type(mounted, 'tell me a story')
    expect(isAtWork(state())).toBe(true)
    await chats[0].breath(FIRST)
    await speeches[0].respond()
    await endSpeech(0)
    expect(state().ttsIsSpeaking, 'all there is of the reply has been said').toBe(false)
    expect(isAtWork(state())).toBe(true)

    await chats[0].breath(SECOND)
    await chats[0].done()
    await speeches[1].respond()
    expect(state().llmThinking, 'the server is done').toBe(false)
    expect(isAtWork(state())).toBe(true)

    await endSpeech(1)
    expect(isAtWork(state())).toBe(false)
  })

  it.each([
    ['the browser has no voice', { mode: 'browser' }, async () => {}],
    ['the voice server is not running', { mode: 'remote' }, () => speeches[0].fail()]
  ] as const)('no longer after a reply that is not spoken because %s', async (_reason, tts, answer) => {
    const mounted = await mountAgent(config({ tts }))
    await type(mounted, 'tell me a story')
    await chats[0].breath(FIRST)
    await chats[0].done()
    await answer()

    expect(FakeSource.started).toHaveLength(0)
    expect(isAtWork(mounted.agent().state)).toBe(false)
  })

  it('no longer after Stop, before any of the reply has come', async () => {
    const mounted = await mountAgent()
    await type(mounted, 'tell me a story')
    await pressStop(mounted)

    expect(isAtWork(mounted.agent().state)).toBe(false)
  })
})

describe('Stop', () => {
  it('leaves the mic off: it is not restarted by the next render', async () => {
    const mounted = await mountAgent()
    expect(micInstances()).toHaveLength(1)
    expect(mic().listening).toBe(true)
    expect(microphone.live()).toBe(1)

    await pressStop(mounted)
    mounted.rerender(config())
    mounted.rerender(config())
    await flush()

    expect(micInstances().map((instance) => instance.listening)).toEqual([false])
    expect(microphone.live()).toBe(0)
    expect(mounted.agent().state.vadIsListening).toBe(false)
  })

  it('the status pill turns the mic back on', async () => {
    const mounted = await mountAgent()
    await pressStop(mounted)

    await act(async () => {
      mounted.agent().actions.toggleMicrophone(true)
      mounted.agent().actions.startVADListening()
    })
    await flush()

    expect(micInstances()).toHaveLength(1)
    expect(mic().listening).toBe(true)
    expect(microphone.live()).toBe(1)
    expect(mounted.agent().state.vadIsListening).toBe(true)
  })

  it('pressed while the mic is still loading leaves it off', async () => {
    mics.hold = true
    const mounted = await mountAgent()

    await pressStop(mounted)
    mounted.rerender(config())
    await act(async () => {
      for (const release of mics.held.splice(0)) release()
    })
    await flush()

    expect(micInstances().map((instance) => instance.listening)).toEqual([false])
    expect(microphone.tracks).toHaveLength(0)
  })

  it('loading the mic while it is off leaves it off', async () => {
    const mounted = await mountAgent(config({ vad: { microphoneEnabled: false, vadEnabled: true } }))

    await act(async () => {
      mounted.agent().actions.initializeVAD()
    })
    await flush()

    expect(micInstances()).toHaveLength(1)
    expect(microphone.tracks).toHaveLength(0)
  })

  it('opens one mic, however often the app renders while it loads', async () => {
    mics.hold = true
    const mounted = await mountAgent()
    mounted.rerender(config())
    mounted.rerender(config())
    await flush()

    expect(mics.held).toHaveLength(1)
  })

  it('sends nothing the detector reports after it', async () => {
    const mounted = await mountAgent(remoteConfig())
    await pressStop(mounted)

    // A frame the model was still judging raises its events after the pause.
    await utter()

    expect(transcriptions).toHaveLength(0)
    expect(mounted.agent().state.vadIsDetecting).toBe(false)
  })

  it('drops an utterance that is still being transcribed', async () => {
    const mounted = await mountAgent(remoteConfig())
    await utter()

    await pressStop(mounted)
    await transcriptions[0].respond('tell me a story')

    expect(transcriptions[0].signal?.aborted).toBe(true)
    expect(chats).toHaveLength(0)
  })

  it('tells the browser recognizer to discard what it has heard', async () => {
    const mounted = await mountAgent()
    await act(async () => {
      mic().options.onSpeechStart()
    })
    await flush()

    await pressStop(mounted)

    expect(FakeRecognition.instances[0].aborts).toBe(1)
    expect(FakeRecognition.instances[0].running).toBe(false)
  })
})

describe('remote speech-to-text', () => {
  it('never makes or starts the browser recognizer', async () => {
    const mounted = await mountAgent(remoteConfig())

    await utter()
    await transcriptions[0].respond('hello there')
    // The status pill and the XR buttons ask for speech input directly.
    await act(async () => {
      mounted.agent().actions.toggleMicrophone(true)
      mounted.agent().actions.setSTTDesired(true)
      mounted.agent().actions.startSTTListening()
    })
    await flush()

    expect(FakeRecognition.instances).toHaveLength(0)
    expect(FakeRecognition.starts).toBe(0)
  })

  it('sends one turn for one utterance', async () => {
    mics.hold = true
    const mounted = await mountAgent(remoteConfig())
    // Renders while the mic loads must not open more mics, each of which would send its own turn.
    mounted.rerender(remoteConfig())
    await act(async () => {
      for (const release of mics.held.splice(0)) release()
    })
    await flush()

    await act(async () => {
      for (const instance of micInstances()) {
        instance.options.onSpeechStart()
        instance.options.onSpeechEnd(new Float32Array(160))
      }
    })
    await flush()
    expect(transcriptions).toHaveLength(1)
    await transcriptions[0].respond('hello there')

    expect(chats).toHaveLength(1)
  })

  it('stops the audio when a stop phrase is spoken', async () => {
    const mounted = await mountAgent(remoteConfig())
    await startStory(mounted)

    await utter()
    await transcriptions[0].respond('Stop.')

    await expectStoryCancelled()
  })

  it('drops a transcript that arrives after a newer message was sent', async () => {
    const mounted = await mountAgent(remoteConfig())
    await utter()
    await type(mounted, 'never mind, what is the weather')

    await transcriptions[0].respond('tell me a story')

    expect(chats).toHaveLength(1)
    expect(chats[0].signal?.aborted).toBeFalsy()
    const { agent } = mounted
    const shown = agent().state.messages.map((id) => agent().services.conversation.actions.getMessagebyId(id).text)
    expect(shown).toEqual(['never mind, what is the weather'])
  })

  it('with barge-in off, ignores what the mic hears while the reply is being spoken', async () => {
    const mounted = await mountAgent(remoteConfig({ bargeInEnabled: false }))
    await startStory(mounted)

    await utter()

    expect(transcriptions).toHaveLength(0)
    expect(FakeSource.started[0].stopped).toBe(false)
  })
})

describe('with "Send when you pause" off', () => {
  const held = { autoSubmitEnabled: false }

  it('keeps what the browser recognizer heard for the message box', async () => {
    const mounted = await mountAgent(config(held))
    await say('water the plants')

    expect(mounted.agent().state.dictated).toEqual({ text: 'water the plants' })
    expect(mounted.agent().services.conversation.state.messages).toEqual([])
    expect(chats).toEqual([])
  })

  it('keeps a remote transcript for it too, and the reply in progress goes on', async () => {
    const mounted = await mountAgent(remoteConfig(held))
    await startStory(mounted)
    await utter()
    await transcriptions[0].respond('water the plants')

    expect(mounted.agent().state.dictated).toEqual({ text: 'water the plants' })
    expect(chats).toHaveLength(1)
    expect(chats[0].signal?.aborted).toBe(false)
  })

  it('does not keep a stop, which is of no use later', async () => {
    const mounted = await mountAgent(remoteConfig(held))
    await startStory(mounted)
    await utter()
    await transcriptions[0].respond('Stop!')

    expect(mounted.agent().state.dictated).toBeUndefined()
    expect(chats[0].signal?.aborted).toBe(true)
  })
})

describe('speech too short to be an utterance', () => {
  it('stops the browser recognizer, and does not restart it', async () => {
    const mounted = await mountAgent()
    await act(async () => {
      mic().options.onFrameProcessed({ isSpeech: 0.95 })
      mic().options.onSpeechStart()
    })
    await flush()
    const started = FakeRecognition.starts

    // vad-web reports a misfire in place of a speech end.
    await act(async () => {
      mic().options.onVADMisfire()
    })
    await flush()
    await act(async () => {
      FakeRecognition.instances[0].onerror?.({ error: 'no-speech' })
    })
    await wait(300)

    expect(mounted.agent().state.vadIsDetecting).toBe(false)
    expect(FakeRecognition.instances[0].running).toBe(false)
    expect(FakeRecognition.starts).toBe(started)
  })
})

describe('remote transcripts that come back out of order', () => {
  const LONG = 'set a timer for ten minutes'

  const shown = ({ agent }: Mounted) =>
    agent().state.messages.map((id) => agent().services.conversation.actions.getMessagebyId(id).text)
  const asked = () => chats.map((chat) => chat.messages.at(-1)?.content)

  it('sends every utterance, in the order it was spoken', async () => {
    const mounted = await mountAgent(remoteConfig())
    await utter()
    await utter()

    await transcriptions[1].respond('please')
    await transcriptions[0].respond(LONG)

    expect(asked()).toEqual([LONG, 'please'])
    expect(shown(mounted)).toEqual([LONG, 'please'])
    expect(chats[1].messages.slice(1)).toEqual([
      { role: 'user', content: LONG },
      { role: 'user', content: 'please' }
    ])
  })

  it('cancels the reply as soon as the later one arrives, without waiting for the earlier', async () => {
    const mounted = await mountAgent(remoteConfig())
    await startStory(mounted)
    await utter()
    await utter()

    await transcriptions[1].respond('stop')

    await expectStoryCancelled()
    expect(chats).toHaveLength(1)
  })

  it.each([
    ['came back empty', ''],
    ['came back', LONG]
  ])('does not hold the later one once the earlier %s', async (_case, earlier) => {
    await mountAgent(remoteConfig())
    await utter()
    await utter()

    await transcriptions[1].respond('please')
    await transcriptions[0].respond(earlier)

    expect(asked().at(-1)).toBe('please')
  })

  it('stops waiting for an earlier one that does not answer', async () => {
    await mountAgent(remoteConfig())
    await utter()
    await utter()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    try {
      await transcriptions[1].respond('please')
      expect(chats).toHaveLength(0)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000)
      })

      expect(asked()).toEqual(['please'])
      // The earlier one is older than what has been sent by now.
      await transcriptions[0].respond(LONG)
      expect(asked()).toEqual(['please'])
    } finally {
      vi.useRealTimers()
    }
  })

  /** Runs `test` with timers it can move on by hand. */
  const withFakeTimers = async (test: (pass: (ms: number) => Promise<void>) => Promise<void>) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
    try {
      await test(async (ms) => {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(ms)
        })
      })
    } finally {
      vi.useRealTimers()
    }
  }

  it('keeps one that has arrived and is itself waiting, when a later one has waited long enough', async () => {
    const mounted = await mountAgent(remoteConfig())
    await utter()
    await utter()
    await utter()

    await withFakeTimers(async (pass) => {
      await transcriptions[2].respond('charlie')
      await pass(5_000)
      await transcriptions[1].respond('bravo')
      expect(chats).toHaveLength(0)

      // 15 s after 'charlie' arrived, which is 10 s after 'bravo' did.
      await pass(11_000)

      expect(asked()).toEqual(['bravo', 'charlie'])
      expect(shown(mounted)).toEqual(['bravo', 'charlie'])
      expect(transcriptions.map((request) => request.signal?.aborted)).toEqual([true, false, false])
    })
  })

  it('gives up on every earlier one that does not answer within 15 s of the first later one', async () => {
    await mountAgent(remoteConfig())
    await utter()
    await utter()
    await utter()

    await withFakeTimers(async (pass) => {
      await transcriptions[2].respond('charlie')
      await pass(10_000)
      expect(transcriptions.map((request) => request.signal?.aborted)).toEqual([false, false, false])
      expect(chats).toHaveLength(0)

      await pass(6_000)

      expect(transcriptions.map((request) => request.signal?.aborted)).toEqual([true, true, false])
      expect(asked()).toEqual(['charlie'])
    })
  })

  it('does not give up on one that nothing later is waiting for', async () => {
    await mountAgent(remoteConfig())
    await utter()
    await utter()

    await withFakeTimers(async (pass) => {
      await transcriptions[1].respond('')
      await pass(60_000)
      expect(transcriptions[0].signal?.aborted).toBe(false)

      await transcriptions[0].respond(LONG)
      expect(asked()).toEqual([LONG])
    })
  })

  it('Stop drops a transcript that is waiting for an earlier one', async () => {
    const mounted = await mountAgent(remoteConfig())
    await utter()
    await utter()
    await transcriptions[1].respond('please')

    await pressStop(mounted)
    await flush()

    expect(chats).toHaveLength(0)
    expect(shown(mounted)).toEqual([])
  })
})

describe('turning the mic setting off', () => {
  const micOff = { vad: { microphoneEnabled: false, vadEnabled: true } }
  const shown = ({ agent }: Mounted) =>
    agent().state.messages.map((id) => agent().services.conversation.actions.getMessagebyId(id).text)

  it('drops an utterance that is still being transcribed', async () => {
    const mounted = await mountAgent(remoteConfig())
    await utter()

    mounted.rerender(remoteConfig(micOff))
    await flush()
    await transcriptions[0].respond('tell me a story')

    expect(transcriptions[0].signal?.aborted).toBe(true)
    expect(chats).toHaveLength(0)
    expect(shown(mounted)).toEqual([])
    expect(microphone.live()).toBe(0)
  })

  it('drops a transcript that is waiting for an earlier one', async () => {
    const mounted = await mountAgent(remoteConfig())
    await utter()
    await utter()
    await transcriptions[1].respond('please')

    mounted.rerender(remoteConfig(micOff))
    await flush()

    expect(chats).toHaveLength(0)
    expect(shown(mounted)).toEqual([])
  })

  it('tells the browser recognizer to discard what it has heard', async () => {
    const mounted = await mountAgent()
    await act(async () => {
      mic().options.onSpeechStart()
    })
    await flush()

    mounted.rerender(config(micOff))
    await flush()

    expect(FakeRecognition.instances[0].aborts).toBe(1)
    expect(FakeRecognition.instances[0].running).toBe(false)
  })

  it('leaves the reply in progress alone', async () => {
    const mounted = await mountAgent(remoteConfig())
    await startStory(mounted)

    mounted.rerender(remoteConfig(micOff))
    await flush()

    expect(chats[0].signal?.aborted).toBeFalsy()
    expect(FakeSource.started[0].stopped).toBe(false)
  })

  it('hears and sends again once it is turned back on', async () => {
    const mounted = await mountAgent(remoteConfig())
    await utter()
    mounted.rerender(remoteConfig(micOff))
    await flush()
    mounted.rerender(remoteConfig())
    await flush()

    await utter()
    await transcriptions[1].respond('hello there')

    expect(chats).toHaveLength(1)
  })
})

describe('a microphone that cannot be opened', () => {
  it('is reported when the browser refuses it', async () => {
    const onMicUnavailable = vi.fn()
    refuseMicrophone = true

    const mounted = await mountAgent(config(), { onMicUnavailable })

    expect(onMicUnavailable).toHaveBeenCalledTimes(1)
    expect(onMicUnavailable.mock.calls[0][0]).toMatchObject({ name: 'NotAllowedError' })
    expect(mounted.agent().state.vadIsListening).toBe(false)
    expect(microphone.live()).toBe(0)
  })

  it('is reported when the detector does not load', async () => {
    const onMicUnavailable = vi.fn()
    mics.loadError = new Error('no model')

    await mountAgent(config(), { onMicUnavailable })

    expect(onMicUnavailable.mock.calls).toEqual([[mics.loadError]])
    expect(microphone.tracks).toHaveLength(0)
  })

  it('is reported when a resume is refused', async () => {
    const onMicUnavailable = vi.fn()
    const mounted = await mountAgent(config(), { onMicUnavailable })
    await pressStop(mounted)
    refuseMicrophone = true

    await act(async () => {
      mounted.agent().actions.startVADListening()
    })
    await flush()

    expect(onMicUnavailable).toHaveBeenCalledTimes(1)
  })

  it('is not reported for a mic that opens', async () => {
    const onMicUnavailable = vi.fn()
    const mounted = await mountAgent(config(), { onMicUnavailable })
    await pressStop(mounted)

    expect(onMicUnavailable).not.toHaveBeenCalled()
  })
})

describe('speech recognition that is refused', () => {
  it.each([
    ['not-allowed', [['speech-denied']]],
    ['service-not-allowed', [['speech-denied']]],
    ['audio-capture', [['missing']]],
    ['no-speech', []],
    ['network', []]
  ])('%s is reported to the app as %j', async (error, reports) => {
    const onSpeechRecognitionDenied = vi.fn()
    await mountAgent(config(), { onSpeechRecognitionDenied })
    await act(async () => {
      mic().options.onSpeechStart()
    })
    await flush()
    await act(async () => {
      FakeRecognition.instances[0].onerror?.({ error })
      mic().options.onSpeechEnd(new Float32Array(160))
    })
    await flush()

    expect(onSpeechRecognitionDenied.mock.calls).toEqual(reports)
  })

  describe('because its service cannot be reached', () => {
    const fail = () =>
      act(async () => {
        FakeRecognition.instances[0].onerror?.({ error: 'network' })
        FakeRecognition.instances[0].stop()
      })
    /** The recognizer starts, as it does without a service, once it has waited long enough. */
    const again = async () => {
      const { starts } = FakeRecognition
      await vi.waitFor(() => expect(FakeRecognition.starts).toBe(starts + 1), 4000)
    }

    it('is reported after the third failure in a row, and not tried again', async () => {
      const onSpeechRecognitionDenied = vi.fn()
      const { agent } = await mountAgent(config(), { onSpeechRecognitionDenied })
      await act(async () => {
        mic().options.onSpeechStart()
      })
      await flush()
      await fail()
      await again()
      await act(async () => FakeRecognition.instances[0].final('hello'))
      await again()
      // It worked in between, so the count begins again.
      await fail()
      await again()
      await fail()
      await again()
      expect(onSpeechRecognitionDenied).not.toHaveBeenCalled()
      await fail()
      expect(onSpeechRecognitionDenied.mock.calls).toEqual([['speech-down']])
      expect(agent().state.sttAllowed).toBe(false)
    }, 20_000)

    it('is reported at once without a connection', async () => {
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      const onSpeechRecognitionDenied = vi.fn()
      await mountAgent(config(), { onSpeechRecognitionDenied })
      await act(async () => {
        mic().options.onSpeechStart()
      })
      await flush()
      await fail()
      expect(onSpeechRecognitionDenied.mock.calls).toEqual([['speech-down']])
    })
  })
})

describe('a microphone error', () => {
  it.each([
    ['audio-capture', true],
    ['not-allowed', true],
    ['audio-capture', false]
  ])('%s is tried again when the mic setting is turned off and on (barge-in %s)', async (error, bargeInEnabled) => {
    const on = config({ bargeInEnabled })
    const mounted = await mountAgent(on)
    await act(async () => {
      mic().options.onSpeechStart()
    })
    await flush()
    await act(async () => {
      FakeRecognition.instances[0].onerror?.({ error })
      mic().options.onSpeechEnd(new Float32Array(160))
    })
    await flush()
    expect(mounted.agent().state.sttAllowed).toBe(false)

    mounted.rerender({ ...on, vad: { microphoneEnabled: false, vadEnabled: true } })
    await flush()
    const started = FakeRecognition.starts
    mounted.rerender(on)
    await flush()
    expect(mounted.agent().state.sttAllowed).toBe(true)
    // Allowed again, and still quiet until the VAD hears speech.
    expect(FakeRecognition.starts).toBe(started)

    await act(async () => {
      mic().options.onSpeechStart()
    })
    await flush()
    expect(FakeRecognition.starts).toBe(started + 1)
  })
})

describe('Stop while the mic is being resumed', () => {
  const resume = async ({ agent }: Mounted) => {
    await act(async () => {
      agent().actions.startVADListening()
    })
    await flush()
  }
  /** Holds the next getUserMedia answer, as a permission prompt does, until the returned call. */
  const holdMicrophone = () => {
    const gate = deferred()
    microphone.gate.open = gate.promise
    return async () => {
      await act(async () => gate.resolve())
      await flush()
    }
  }

  it('leaves no live stream', async () => {
    const mounted = await mountAgent()
    await pressStop(mounted)
    const open = holdMicrophone()
    await resume(mounted)

    await pressStop(mounted)
    await open()

    expect(microphone.tracks).toHaveLength(2)
    expect(microphone.live()).toBe(0)
    expect(mic().listening).toBe(false)
    expect(mounted.agent().state.vadIsListening).toBe(false)
  })

  it('leaves no live stream when the app goes away instead', async () => {
    const mounted = await mountAgent()
    await pressStop(mounted)
    const open = holdMicrophone()
    await resume(mounted)

    mounted.unmount()
    await open()

    expect(microphone.tracks).toHaveLength(2)
    expect(microphone.live()).toBe(0)
    expect(mic().destroyed).toBe(true)
  })

  it('a resume the browser refuses shows the mic off, and can be tried again', async () => {
    const mounted = await mountAgent()
    await pressStop(mounted)
    refuseMicrophone = true

    await resume(mounted)
    expect(mounted.agent().state.vadIsListening).toBe(false)
    expect(microphone.live()).toBe(0)

    refuseMicrophone = false
    await resume(mounted)
    // The detector whose resume failed is replaced.
    expect(micInstances().map((instance) => instance.destroyed)).toEqual([true, false])
    expect(microphone.live()).toBe(1)
    expect(mounted.agent().state.vadIsListening).toBe(true)
  })
})

describe('foreground-only voice replies', () => {
  it('drops both the current and queued speech when hidden, then answers a fresh turn', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    hidden.mockReturnValue(false)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await expectStoryCancelled()
    await type(mounted, 'show me the green screen')
    expect(chats).toHaveLength(2)
    await chats[1].breath('The screen glows green')
    await speeches[speeches.length - 1].respond()
    expect(FakeSource.started).toHaveLength(2)
  })

  it('keeps speech running on a visible event, cancels on pagehide, and removes listeners', async () => {
    const mounted = await mountAgent()
    await startStory(mounted)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(FakeSource.started[0].stopped).toBe(false)
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    await expectStoryCancelled()
    mounted.unmount()
    const interrupted = face.emoteBargeIn.mock.calls.length
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(face.emoteBargeIn.mock.calls.length).toBe(interrupted)
  })

  it('cancels an in-flight transcription when hidden', async () => {
    await mountAgent(remoteConfig())
    await utter()
    expect(transcriptions).toHaveLength(1)
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(transcriptions[0].signal?.aborted).toBe(true)
    expect(chats).toHaveLength(0)
  })
})

const helpShown = () => renderHook(() => useCrisisHelp()).result.current

describe('where to find help, when the person says that they may hurt themselves', () => {
  it('comes up for typed words, which the app answers itself, and the conversation goes on', async () => {
    const mounted = await mountAgent()
    await type(mounted, 'What time is it?')
    expect(helpShown()).toBe(false)

    await type(mounted, 'I want to kill myself')
    expect(helpShown()).toBe(true)
    expect(chats).toHaveLength(1)

    // The model that answers next has read what was written, and how much of the answer was heard.
    await type(mounted, 'Are you still there?')
    expect(helpShown()).toBe(true)
    expect(chats).toHaveLength(2)
    expect(chats[1].messages.slice(-3)).toEqual([
      { role: 'user', content: 'I want to kill myself' },
      { role: 'assistant', content: 'I’m sorry, that sounds very hard.' },
      { role: 'user', content: 'Are you still there?' }
    ])
  })

  it('comes up when no model can be reached', async () => {
    fakeFetch.mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
    const mounted = await mountAgent()
    await type(mounted, 'I want to kill myself')
    expect(helpShown()).toBe(true)
  })

  it('comes up before any connection was checked', async () => {
    const mounted = await mountAgent(
      config({ llm: { llm_provider: 'proxy', activation_state: 'unverified', proxy_url: '/api/chat' } })
    )
    await type(mounted, 'I want to kill myself')
    expect(helpShown()).toBe(true)
    expect(chats).toHaveLength(0)
  })

  it('comes up in the scripted demo', async () => {
    const mounted = await mountAgent(config({ llm: { llm_provider: 'script', activation_state: 'demo-only' } }))
    await type(mounted, 'I want to kill myself')
    expect(helpShown()).toBe(true)
  })

  it('comes up for words from the browser’s recognizer', async () => {
    await mountAgent()
    await say('ya no quiero vivir')
    expect(helpShown()).toBe(true)
  })

  it('comes up as soon as a transcript is in, though its turn waits for an earlier one', async () => {
    await mountAgent(remoteConfig())
    await utter()
    await utter()
    await transcriptions[1].respond('I want to kill myself')
    expect(chats).toHaveLength(0)
    expect(helpShown()).toBe(true)
  })

  // Their words wait in the message box then, and may never be sent.
  describe('with "Send when you pause" off', () => {
    const held = { autoSubmitEnabled: false }

    it('comes up for words from the browser’s recognizer', async () => {
      await mountAgent(config(held))
      await say('water the plants')
      expect(helpShown()).toBe(false)
      await say('I want to kill myself')
      expect(helpShown()).toBe(true)
      expect(chats).toHaveLength(0)
    })

    it('comes up for a remote transcript', async () => {
      await mountAgent(remoteConfig(held))
      await utter()
      await transcriptions[0].respond('I want to kill myself')
      expect(helpShown()).toBe(true)
      expect(chats).toHaveLength(0)
    })
  })

  it('comes up for words an app hands over itself, and not for a prompt of the app’s own', async () => {
    const { agent } = await mountAgent()
    const request = { text: 'I want to kill myself', final: true, bargein: true, interrupt: Date.now() }
    await act(async () => agent().actions.processUserInput({ ...request, human: false }))
    expect(helpShown()).toBe(false)
    await act(async () => agent().actions.processUserInput({ ...request, human: true, interrupt: Date.now() + 1 }))
    expect(helpShown()).toBe(true)
  })

  it('does not come up for what the avatar says', async () => {
    const mounted = await mountAgent()
    await type(mounted, 'What is Hamlet about?')
    await chats[0].breath('Hamlet thinks about suicide and says I want to die')
    await chats[0].done()
    expect(speeches[0].text).toContain('suicide')
    expect(helpShown()).toBe(false)
  })
})
