import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { TTSConfig } from './ttsConfig'
import { LOCAL_TTS_SILENCE_MS, type VitsReply, type VitsRequest } from './vitsMessages'
import { DEFAULT_VITS_VOICE } from './vitsVoice'

/**
 * Barge-in / interruption coverage for the TTS queue.
 *
 *  - C1: after a barge-in (stopSpeaking) clears the queue mid-playback, a fresh
 *        speak() must still play. The regression was that the interrupted audio's
 *        completion handler resumed and clobbered `nextExpectedId`, so every later
 *        message id stopped matching and all speech went silent. A stop that lands
 *        while a buffer is still resuming or decoding must not start that buffer later.
 *  - H4: stopSpeaking must stop the AudioBufferSourceNode that is actually playing,
 *        not merely empty the queue.
 *  - Id gaps: speak() must not take a queue id for text that cleans to nothing (a bare
 *        `---` or `**`). processQueue only ever looks for `nextExpectedId`, so an id that
 *        was handed out but never queued stalled every message after it — the same
 *        silence as C1, reached through speak() instead of through a barge-in.
 *
 * These exercise the real hook against a mocked Web Audio + fetch surface. Because
 * the queue keys on a module-global id counter, each test re-imports the module so
 * the ids start from 0.
 */

// ---- Web Audio mock -------------------------------------------------------

class MockGainNode {
  gain = { value: 0 }
  connect() {}
  disconnect() {}
}

class MockAudioBufferSourceNode {
  buffer: unknown = null
  onended: (() => void) | null = null
  started = false
  stopped = false
  connect() {}
  disconnect() {}
  start() {
    this.started = true
    MockAudioContext.startedSources.push(this)
  }
  stop() {
    // Browser semantics: a second stop() throws; stopping fires 'ended'.
    if (this.stopped) throw new Error('cannot stop twice')
    this.stopped = true
    this.onended?.()
  }
}

class MockAnalyserNode {
  fftSize = 256
  frequencyBinCount = 128
  smoothingTimeConstant = 0.8
  connect() {}
  disconnect() {}
  getByteFrequencyData(arr: Uint8Array) {
    arr.fill(0)
  }
}

class MockAudioContext {
  static startedSources: MockAudioBufferSourceNode[] = []
  static gains: MockGainNode[] = []
  /** What every sound decodes to. */
  static decoded = { duration: 1 } as AudioBuffer
  // When held, decodeAudioData stays pending until a test releases it, so a barge-in
  // can land while playAudioBuffer is still between its awaits.
  static holdDecodes = false
  static heldDecodes: Array<() => void> = []
  // A context created before a user gesture starts suspended, and a phone call leaves one interrupted. Its resume()
  // then stays pending until a test releases it.
  static startState: AudioContextState = 'running'
  static heldResumes: Array<() => void> = []
  state = MockAudioContext.startState
  currentTime = 0
  destination = {}
  resume() {
    return new Promise<void>((resolve) => {
      MockAudioContext.heldResumes.push(() => {
        this.state = 'running'
        resolve()
      })
    })
  }
  createGain() {
    const node = new MockGainNode()
    MockAudioContext.gains.push(node)
    return node
  }
  createBuffer(_channels: number, length: number, sampleRate: number) {
    const samples = new Float32Array(length)
    return { duration: length / sampleRate, sampleRate, getChannelData: () => samples }
  }
  createBufferSource() {
    return new MockAudioBufferSourceNode()
  }
  createAnalyser() {
    return new MockAnalyserNode()
  }
  decodeAudioData(_buffer: ArrayBuffer) {
    const { decoded } = MockAudioContext
    if (!MockAudioContext.holdDecodes) return Promise.resolve(decoded)
    return new Promise<AudioBuffer>((resolve) => {
      MockAudioContext.heldDecodes.push(() => resolve(decoded))
    })
  }
  close() {
    return Promise.resolve()
  }
}

// ---- Worker mock (the VITS engine, mode 'local') --------------------------

/** A message the mock worker sends: `data` after `after` ms, as a 'message' event, or as an 'error' event. */
interface MockReply {
  after: number
  data?: VitsReply
  error?: string
}

/**
 * Records what the hook posts and answers the way vits.worker.ts does. By default each request gets its audio at
 * once; a test sets `MockWorker.replies` to script errors, progress, answers out of order, or silence.
 */
class MockWorker {
  static posted: VitsRequest[] = []
  static replies: (request: VitsRequest) => MockReply[] = (request) => [
    { after: 0, data: { id: request.id, audio: new ArrayBuffer(8) } }
  ]
  static instances: MockWorker[] = []
  /** The ids the hook told the worker to drop. */
  static cancelled: number[] = []
  terminated = false
  private listeners = new Map<string, Array<(event: unknown) => void>>()
  constructor() {
    MockWorker.instances.push(this)
  }
  addEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }
  removeEventListener(type: string, listener: (event: unknown) => void) {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((l) => l !== listener))
  }
  listenerCount() {
    return [...this.listeners.values()].reduce((sum, list) => sum + list.length, 0)
  }
  postMessage(request: VitsRequest | { cancel: number }) {
    if ('cancel' in request) {
      MockWorker.cancelled.push(request.cancel)
      return
    }
    MockWorker.posted.push(request)
    for (const reply of MockWorker.replies(request)) {
      setTimeout(() => {
        if (this.terminated) return
        const type = reply.error === undefined ? 'message' : 'error'
        const event = reply.error === undefined ? { data: reply.data } : { message: reply.error }
        for (const listener of [...(this.listeners.get(type) ?? [])]) listener(event)
      }, reply.after)
    }
  }
  terminate() {
    this.terminated = true
  }
}

// Drain all pending microtasks by crossing a macrotask boundary.
async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

const spokenTexts = (fn: ReturnType<typeof vi.fn>): string[] => fn.mock.calls.map((call) => call[0] as string)

// A genuine `Response`, not a plain object literal — so if ttsService's fetch
// handling ever starts reading `.headers` (or any other real Response member),
// this mock keeps exercising it instead of silently drifting out of sync with
// what `fetch` actually returns.
function mockFetchResponse(body: BodyInit = new ArrayBuffer(8), init?: ResponseInit): Response {
  return new Response(body, { status: 200, statusText: 'OK', ...init })
}

let useTTSService: typeof import('./ttsService').useTTSService

beforeEach(async () => {
  MockAudioContext.startedSources = []
  MockAudioContext.decoded = { duration: 1 } as AudioBuffer
  MockAudioContext.holdDecodes = false
  MockAudioContext.heldDecodes = []
  MockAudioContext.startState = 'running'
  MockAudioContext.heldResumes = []
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})

  globalThis.AudioContext = MockAudioContext as unknown as typeof AudioContext
  globalThis.fetch = vi.fn(async () => mockFetchResponse()) as unknown as typeof fetch
  MockWorker.posted = []
  MockWorker.instances = []
  MockWorker.cancelled = []
  MockWorker.replies = (request) => [{ after: 0, data: { id: request.id, audio: new ArrayBuffer(8) } }]
  globalThis.Worker = MockWorker as unknown as typeof Worker

  // Fresh module → module-global id counter resets to 0.
  vi.resetModules()
  ;({ useTTSService } = await import('./ttsService'))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('bundled June tour', () => {
  it.each(['ios', 'android', 'web'])('requests the whole recording on %s and plays it via the analyser', async (platform) => {
    vi.stubGlobal('Capacitor', { getPlatform: () => platform })
    try {
      const request = vi.fn(async (_url: string, init: RequestInit) => {
        const range = new Headers(init.headers).get('Range')
        // Model WKURLSchemeHandler returning URLResponse instead of HTTPURLResponse.
        if (platform === 'ios' && !range) return Response.error()
        return mockFetchResponse(new ArrayBuffer(8), {
          status: range ? 206 : 200,
          headers: { 'Content-Type': 'audio/mpeg' }
        })
      })
      vi.stubGlobal('fetch', request)
      const { result } = renderHook(() => useTTSService({ config: { mode: 'browser', recordings: 'june' } }))
      await act(async () => {
        await result.current.actions.speak('Those reels hold magnetic tape.')
      })
      await flush()
      expect(request).toHaveBeenCalledTimes(1)
      const [url, init] = request.mock.calls[0]
      expect(url).toBe('/assets/environments/bay07/june-00.mp3')
      expect(new Headers(init.headers).get('Range')).toBe(platform === 'ios' ? 'bytes=0-' : null)
      expect(init.signal).toBeDefined()
      expect(MockAudioContext.startedSources).toHaveLength(1)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('recorded lines', () => {
  /** One of June's released files, which end with a long silence, and one with almost none. */
  const tape = 'Those reels hold magnetic tape.'
  const lamp = 'Every amber lamp is one bit of the machine’s memory.'

  /** June, saying these lines one after another. */
  async function june(...lines: string[]) {
    vi.mocked(globalThis.fetch).mockImplementation(async () =>
      mockFetchResponse(undefined, { headers: { 'Content-Type': 'audio/mpeg' } })
    )
    const onSpeechStart = vi.fn()
    const { result } = renderHook(() =>
      useTTSService({ config: { mode: 'browser', recordings: 'june' }, onSpeechStart })
    )
    await act(async () => {
      for (const line of lines) await result.current.actions.speak(line)
    })
    await flush()
    return { result, onSpeechStart }
  }

  /** The file played last comes to its end. */
  async function end() {
    act(() => MockAudioContext.startedSources.at(-1)!.onended?.())
    await flush()
  }
  const breath = () => act(() => new Promise((resolve) => setTimeout(resolve, 320)))

  it('are announced with their mouth shapes when their sound starts, and not before', async () => {
    MockAudioContext.holdDecodes = true
    const { result, onSpeechStart } = await june(tape)
    expect(onSpeechStart).not.toHaveBeenCalled()
    expect(result.current.actions.getSpeechTimings()).toBeNull()

    MockAudioContext.heldDecodes[0]()
    await flush()
    expect(spokenTexts(onSpeechStart)).toEqual([tape])
    const timings = result.current.actions.getSpeechTimings()
    expect(timings?.words).toEqual(['Those', 'reels', 'hold', 'magnetic', 'tape'])
    expect(timings?.visemes).toHaveLength(timings!.vtimes!.length)
  })

  it('have a breath between them, in which nothing drives the mouth', async () => {
    const { result, onSpeechStart } = await june(lamp, tape, lamp)
    await end()
    expect(spokenTexts(onSpeechStart)).toEqual([lamp])
    expect(result.current.actions.getAnalyser()).toBeUndefined()
    expect(result.current.actions.getCurrentSpeechInfo().text).toBe(lamp)

    await breath()
    expect(spokenTexts(onSpeechStart)).toEqual([lamp, tape])
    // This file has more than a breath of silence at its end.
    await end()
    expect(spokenTexts(onSpeechStart)).toEqual([lamp, tape, lamp])
  })

  it('are played louder than they are, because the voices of a device are', async () => {
    await june(tape)
    const recorded = MockAudioContext.gains.at(-1)!.gain.value

    vi.mocked(globalThis.fetch).mockImplementation(async () => mockFetchResponse())
    const { result } = renderHook(() => useTTSService({ config: { mode: 'remote' } }))
    await act(async () => {
      await result.current.actions.speak(tape)
    })
    await flush()
    expect(MockAudioContext.startedSources).toHaveLength(2)
    expect(MockAudioContext.gains.at(-1)!.gain.value).toBe(1)
    expect(recorded).toBe(1.4)
  })

  it('are fetched one ahead, so that a slow connection makes no pause longer', async () => {
    await june(lamp, tape, lamp)
    const asked = vi.mocked(globalThis.fetch).mock.calls.map(([url]) => String(url))
    expect(asked).toHaveLength(2)
    expect(asked[1]).toBe('/assets/environments/bay07/june-00.mp3')
  })

  it('take no breath after a stop, and what waited for one is not said', async () => {
    const { result, onSpeechStart } = await june(lamp, tape)
    await end()
    act(() => result.current.actions.stopSpeaking())
    await act(async () => {
      await result.current.actions.speak(lamp)
    })
    await flush()
    expect(spokenTexts(onSpeechStart)).toEqual([lamp, lamp])
    await breath()
    expect(MockAudioContext.startedSources).toHaveLength(2)
  })
})

describe('speech at another speed', () => {
  it('is asked for whole, and its timings move with its sound', async () => {
    const rate = 24000
    const samples = new Float32Array(rate)
    MockAudioContext.decoded = { duration: 1, sampleRate: rate, getChannelData: () => samples } as unknown as AudioBuffer
    vi.mocked(globalThis.fetch).mockResolvedValue(
      mockFetchResponse(
        JSON.stringify({
          audio: btoa('RIFF-wav-bytes'),
          timings: { words: ['hello', 'there'], wtimes: [0, 300], wdurations: [300, 300] }
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    )
    const { result } = renderHook(() => useTTSService({ config: { mode: 'headtts', speed: 1.25 } }))
    await act(async () => {
      await result.current.actions.speak('hello there')
    })
    await flush()

    const { headers } = vi.mocked(globalThis.fetch).mock.calls[0][1]!
    expect(new Headers(headers).get('Accept')).toBe('application/json')
    expect((MockAudioContext.startedSources[0].buffer as AudioBuffer).duration).toBeCloseTo(0.8)
    expect(result.current.actions.getSpeechTimings()).toMatchObject({ wtimes: [0, 240], wdurations: [240, 240] })
    expect(result.current.actions.getCurrentSpeechInfo().duration).toBeCloseTo(0.8)
  })
})

describe('sound that the browser holds back until a tap', () => {
  const june: Partial<TTSConfig> = { mode: 'browser', recordings: 'june' }

  it('is let out by any tap, so that a line which comes a moment later is heard', async () => {
    MockAudioContext.startState = 'suspended'
    const { unmount } = renderHook(() => useTTSService({ config: june }))
    act(() => document.body.click())
    expect(MockAudioContext.heldResumes).toHaveLength(1)
    unmount()
    act(() => document.body.click())
    expect(MockAudioContext.heldResumes).toHaveLength(1)
  })
})

describe('the voice of the device', () => {
  /** A sentence the device was given, and what it reports of it. */
  interface Said {
    text: string
    onstart?: (event: unknown) => void
    onend?: (event: unknown) => void
    onerror?: (event: unknown) => void
  }

  /** A device that says nothing of what it was given until the test does. `takes` decides whether it even listens. */
  function silentDevice(takes: () => boolean = () => true) {
    const said: Said[] = []
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        constructor(readonly text: string) {}
      }
    )
    const device = {
      speaking: false,
      speak(utterance: Said) {
        if (!takes()) return
        said.push(utterance)
        device.speaking = utterance.text !== ''
      },
      cancel: () => void (device.speaking = false),
      getVoices: () => []
    }
    vi.stubGlobal('speechSynthesis', device)
    return said
  }

  function onDevice() {
    const onSpeechStart = vi.fn()
    const onSpeechEnd = vi.fn()
    const hook = renderHook(() => useTTSService({ config: { mode: 'browser' }, onSpeechStart, onSpeechEnd }))
    const { actions } = hook.result.current
    const say = (...texts: string[]) =>
      act(async () => {
        for (const text of texts) await actions.speak(text)
      })
    return { ...hook, actions, say, onSpeechStart, onSpeechEnd }
  }
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
  const texts = (said: Said[]) => said.map(({ text }) => text).filter(Boolean)

  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('moves the lips when it begins to speak, and not before', async () => {
    const said = silentDevice()
    const { say, actions, onSpeechStart } = onDevice()
    await say('hello there')
    expect(texts(said)).toEqual(['hello there'])
    expect(onSpeechStart).not.toHaveBeenCalled()
    expect(actions.getCurrentSpeechInfo().text).toBe('')

    act(() => said[0].onstart?.({}))
    expect(spokenTexts(onSpeechStart)).toEqual(['hello there'])
    expect(actions.getCurrentSpeechInfo().text).toBe('hello there')
  })

  it('is given up when it takes a sentence and never begins it, and the rest of the reply with it', async () => {
    const said = silentDevice()
    const { say, actions, onSpeechStart, onSpeechEnd } = onDevice()
    await say('one', 'two', 'three')
    await pass(7000)
    expect(actions.getQueueStatus().isProcessing).toBe(true)
    await pass(2000)
    expect(actions.getQueueStatus()).toMatchObject({ isProcessing: false, queueLength: 0 })
    expect(onSpeechEnd).toHaveBeenCalledTimes(1)
    expect(onSpeechStart).not.toHaveBeenCalled()
    expect(texts(said)).toEqual(['one'])
  })

  it('is tried again after the next tap', async () => {
    const said = silentDevice()
    const { say, onSpeechStart } = onDevice()
    await say('one')
    await pass(9000)
    act(() => document.body.click())
    await say('two')
    act(() => said.at(-1)!.onstart?.({}))
    expect(spokenTexts(onSpeechStart)).toEqual(['two'])
  })

  it('goes on past the limit once it has begun', async () => {
    const said = silentDevice()
    const { say, actions } = onDevice()
    await say('a very long sentence', 'and another')
    act(() => said[0].onstart?.({}))
    await pass(30_000)
    expect(actions.getQueueStatus().queueLength).toBe(2)
    act(() => said[0].onend?.({}))
    await pass(0)
    expect(texts(said)).toEqual(['a very long sentence', 'and another'])
  })

  it('has a moment after it was cut off, or Safari takes the end of that sentence for the end of the next', async () => {
    const said = silentDevice()
    const { say, actions } = onDevice()
    await say('one')
    act(() => actions.stopSpeaking())
    // What is asked of an avatar stops it twice: once for the message, and once for its own answer.
    act(() => actions.stopSpeaking())
    await say('two')
    await pass(50)
    expect(texts(said)).toEqual(['one'])
    await pass(100)
    expect(texts(said)).toEqual(['one', 'two'])

    act(() => actions.stopSpeaking())
    await say('three')
    act(() => actions.stopSpeaking())
    await pass(1000)
    expect(texts(said)).toEqual(['one', 'two'])
  })

  it('is let out on a phone by any tap, though the sentence comes a moment later', async () => {
    // Safari on a phone drops every sentence, without a word, until one is given to it during a tap.
    let tapping = false
    let free = false
    const said = silentDevice(() => (free ||= tapping))
    const { say } = onDevice()
    tapping = true
    act(() => document.body.click())
    tapping = false
    await say('hello there')
    expect(texts(said)).toEqual(['hello there'])
  })

  it.each([
    ['begins', true, (sentence: Said) => sentence.onstart?.({})],
    ['fails', false, (sentence: Said) => sentence.onerror?.({ error: 'voice-unavailable' })],
    ['says nothing at all', false, () => {}]
  ])('is told apart when it is tried in the settings and %s', async (_what, heard, happens) => {
    const said = silentDevice()
    const { hearVoice } = await import('./hearVoice')
    onDevice()
    let result: boolean | undefined
    await act(async () => void hearVoice().then((yes) => (result = yes)))
    act(() => happens(said.at(-1)!))
    await pass(9000)
    expect(result).toBe(heard)
  })
})

describe('trying a voice', () => {
  const words = () =>
    vi.mocked(globalThis.fetch).mock.calls.map(([, init]) => JSON.parse(String(init?.body)).text as string)

  it('says a sentence at once, in place of what is being said', async () => {
    const { hearVoice, voiceSample } = await import('./hearVoice')
    const { result, unmount } = renderHook(() => useTTSService({ config: { mode: 'remote' } }))
    await act(async () => {
      await result.current.actions.speak('A long reply.')
    })
    await flush()
    let heard: boolean | undefined
    await act(async () => {
      heard = await hearVoice()
    })
    await flush()

    expect(heard).toBe(true)
    expect(words()).toEqual(['A long reply.', voiceSample])
    expect(MockAudioContext.startedSources.map(({ stopped }) => stopped)).toEqual([true, false])

    unmount()
    expect(await hearVoice()).toBe(false)
  })

  it('tells when there was nothing to hear', async () => {
    const { hearVoice } = await import('./hearVoice')
    vi.mocked(globalThis.fetch).mockResolvedValue(mockFetchResponse('no such voice', { status: 422 }))
    renderHook(() => useTTSService({ config: { mode: 'remote', voice: 'nobody' } }))
    let heard: boolean | undefined
    await act(async () => {
      heard = await hearVoice()
    })
    expect(heard).toBe(false)
  })
})

describe('synthetic engine', () => {
  it('reports its own word timings while it plays, and a remote one reports none', async () => {
    const { result } = renderHook(() => useTTSService({ config: { mode: 'synthetic', volume: 1 } }))
    await act(async () => {
      await result.current.actions.speak('hello there my good friend')
    })
    await flush()

    // The mocked source never ends on its own, so the utterance is still in flight.
    expect(MockAudioContext.startedSources).toHaveLength(1)
    const timings = result.current.actions.getSpeechTimings()
    expect(timings?.words).toEqual(['hello', 'there', 'my', 'good', 'friend'])
    expect(timings?.revision).toBeGreaterThan(0)
    const starts = timings?.wtimes ?? []
    expect(starts.every((value, index) => index === 0 || value > starts[index - 1])).toBe(true)

    const remote = renderHook(() => useTTSService({ config: { mode: 'remote' } }))
    await act(async () => {
      await remote.result.current.actions.speak('hello there my good friend')
    })
    await flush()
    expect(remote.result.current.actions.getSpeechTimings()).toBeNull()
  })
})

describe('TTS barge-in', () => {
  it('H4: stopSpeaking stops the audio source that is currently playing', async () => {
    const { result } = renderHook(() => useTTSService({ config: { mode: 'remote' } }))

    await act(async () => {
      await result.current.actions.speak('hello there friend')
    })
    await flush()

    const source = MockAudioContext.startedSources[0]
    expect(source).toBeTruthy()
    expect(source.started).toBe(true)
    expect(source.stopped).toBe(false)

    await act(async () => {
      result.current.actions.stopSpeaking()
    })

    // The in-flight utterance is actually cut off, not just dequeued.
    expect(source.stopped).toBe(true)
  })

  it('C1: a stop() mid-playback then a new speak() still plays', async () => {
    const onSpeechStart = vi.fn()
    const { result } = renderHook(() =>
      useTTSService({ config: { mode: 'remote' }, onSpeechStart })
    )

    // Enqueue several utterances; remote mode plays them one at a time, so only the
    // first reaches playback while the others wait behind it.
    await act(async () => {
      await result.current.actions.speak('one')
      await result.current.actions.speak('two')
      await result.current.actions.speak('three')
    })
    await flush()

    expect(spokenTexts(onSpeechStart)).toContain('one')
    const firstSource = MockAudioContext.startedSources[0]
    expect(firstSource).toBeTruthy()

    // Barge-in: clear the queue while the first utterance is still playing.
    await act(async () => {
      result.current.actions.stopSpeaking()
    })
    await flush()

    // Simulate the interrupted audio finishing *after* the barge-in. On the buggy
    // code this is exactly when the stale loop advanced nextExpectedId to a value
    // no future message id could match.
    await act(async () => {
      firstSource.onended?.()
    })
    await flush()

    // A brand-new utterance enqueued after the barge-in must play.
    await act(async () => {
      await result.current.actions.speak('four')
    })
    await flush()

    expect(spokenTexts(onSpeechStart)).toContain('four')
  })

  it('C1: a barge-in while the stale buffer is still decoding does not start it', async () => {
    MockAudioContext.holdDecodes = true
    const { result } = renderHook(() => useTTSService({ config: { mode: 'remote' } }))

    await act(async () => {
      await result.current.actions.speak('one')
    })
    await flush()

    // 'one' is waiting on decodeAudioData, so no source exists yet for stop() to cut off.
    expect(MockAudioContext.heldDecodes).toHaveLength(1)
    expect(MockAudioContext.startedSources).toHaveLength(0)

    await act(async () => {
      result.current.actions.stopSpeaking()
    })

    // The decode lands after the barge-in. The stale buffer must not become a live source.
    await act(async () => {
      MockAudioContext.heldDecodes.shift()?.()
    })
    await flush()
    expect(MockAudioContext.startedSources).toHaveLength(0)

    // Speech enqueued after the barge-in still plays through its own decode.
    await act(async () => {
      await result.current.actions.speak('two')
    })
    await flush()
    await act(async () => {
      MockAudioContext.heldDecodes.shift()?.()
    })
    await flush()
    expect(MockAudioContext.startedSources).toHaveLength(1)
  })

  it.each(['suspended', 'interrupted'] as const)('C1: a barge-in while the %s context is still resuming does not start the stale buffer', async (state) => {
    MockAudioContext.startState = state
    const { result } = renderHook(() => useTTSService({ config: { mode: 'remote' } }))

    await act(async () => {
      await result.current.actions.speak('one')
    })
    await flush()

    // 'one' is waiting on resume(), so no source exists yet for stop() to cut off.
    expect(MockAudioContext.heldResumes).toHaveLength(1)

    await act(async () => {
      result.current.actions.stopSpeaking()
    })

    // The context resumes after the barge-in. The stale buffer must not start.
    await act(async () => {
      MockAudioContext.heldResumes.shift()?.()
    })
    await flush()
    expect(MockAudioContext.startedSources).toHaveLength(0)
  })
})

describe('TTS queue ids', () => {
  it('a service that starts after another has spoken still speaks', async () => {
    for (const text of ['hello there', 'hello again']) {
      const onSpeechStart = vi.fn()
      const { result, unmount } = renderHook(() => useTTSService({ config: { mode: 'remote' }, onSpeechStart }))
      await act(async () => {
        await result.current.actions.speak(text)
      })
      await flush()
      expect(spokenTexts(onSpeechStart)).toEqual([text])
      unmount()
    }
  })

  // `cleanText` strips `* < > # % -`, so each of these is non-blank going in and blank
  // coming out. `---` is a markdown rule: a reply that ends in one is enough to hit
  // this. `* * *` is the same rule spelled with spaces, so cleaning leaves spaces
  // rather than an empty string and only a trim() afterwards sees it as empty.
  it.each(['---', '**', '* * *'])(
    'speak(%j) takes no id, so the speech after it still plays',
    async (silent) => {
      const onSpeechStart = vi.fn()
      const { result } = renderHook(() =>
        useTTSService({ config: { mode: 'remote' }, onSpeechStart })
      )

      let silentId: number | null | undefined
      await act(async () => {
        silentId = await result.current.actions.speak(silent)
        await result.current.actions.speak('hello there')
      })
      await flush()

      // The silent text is never queued. If it still took an id, processQueue would
      // wait on that id forever and 'hello there' would never start.
      expect(spokenTexts(onSpeechStart)).toEqual(['hello there'])
      expect(silentId).toBeNull()
    }
  )
})

describe('the voice each engine is asked for', () => {
  // A local or Pocket message is generated first; the queue looks again every 100 ms until it is ready.
  async function settle() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 250))
    })
  }

  async function speakOnce(config: Partial<TTSConfig>) {
    const { result } = renderHook(() => useTTSService({ config }))
    await act(async () => {
      await result.current.actions.speak('hello there')
    })
    await settle()
  }

  const sentInit = () => vi.mocked(globalThis.fetch).mock.calls[0]?.[1] as RequestInit | undefined

  it('asks the VITS worker for a Piper voice by default, and plays what it answers', async () => {
    await speakOnce({ mode: 'local' })
    // It used to be sent 'marius', which vits-web has no model for, and the worker never answered.
    expect(MockWorker.posted).toEqual([{ id: 0, text: 'hello there', voice: DEFAULT_VITS_VOICE }])
    expect(MockAudioContext.startedSources).toHaveLength(1)
  })

  it('passes a configured voice to the VITS worker as given', async () => {
    await speakOnce({ mode: 'local', voice: 'en_US-amy-medium' })
    expect(MockWorker.posted.map((request) => request.voice)).toEqual(['en_US-amy-medium'])
  })

  interface Said {
    voice?: SpeechSynthesisVoice
    lang?: string
    rate?: number
    onend?: (event: unknown) => void
  }

  /** A device with these voices, and what it is given to say. */
  function deviceWith(voices: Partial<SpeechSynthesisVoice>[]) {
    const said: Said[] = []
    vi.stubGlobal('SpeechSynthesisUtterance', class {})
    vi.stubGlobal('speechSynthesis', {
      speak: (utterance: Said) => {
        said.push(utterance)
        setTimeout(() => utterance.onend?.({}), 0)
      },
      cancel: () => {},
      getVoices: () => voices,
      addEventListener: () => {},
      removeEventListener: () => {}
    })
    return said
  }

  it('uses the exact device voice selected in Settings', async () => {
    const voice = { name: 'Samantha', lang: 'en-US', voiceURI: 'com.apple.voice.samantha' }
    const said = deviceWith([{ name: 'Alex', lang: 'en-US', voiceURI: 'com.apple.voice.alex' }, voice])
    await speakOnce({ mode: 'browser', voice: voice.voiceURI })
    expect(said[0].voice).toBe(voice)
  })

  it.each([
    ['female', 'Female Voice'],
    ['en_US-female-medium', 'Female Voice'],
    ['male', 'Male Voice']
  ])('uses the %s legacy hint to select the %s', async (hint, expectedName) => {
    const said = deviceWith([
      { name: 'Male Voice', lang: 'en-US', voiceURI: 'male-voice-uri' },
      { name: 'Female Voice', lang: 'en-US', voiceURI: 'female-voice-uri' }
    ])
    await speakOnce({ mode: 'browser', voice: hint })
    expect(said[0].voice?.name).toBe(expectedName)
  })

  it('speaks with the accent of the character on the device, at the speed that was chosen', async () => {
    const said = deviceWith([
      { name: 'Samantha', lang: 'en-US', voiceURI: 'samantha' },
      { name: 'Kate', lang: 'en-GB', voiceURI: 'kate' }
    ])
    await speakOnce({ mode: 'browser', voice: 'female', accent: 'en-GB', speed: 1.2 })
    expect(said[0]).toMatchObject({ voice: { name: 'Kate' }, lang: 'en-GB', rate: 1.2 })
  })

  it('asks for the accent alone when the device does not say which voices it has', async () => {
    const said = deviceWith([])
    await speakOnce({ mode: 'browser', voice: 'female', accent: 'en-GB' })
    expect(said[0].lang).toBe('en-GB')
    expect(said[0].voice).toBeUndefined()
  })

  /** Each request to the BFF, in order: its path and its JSON body. */
  const sentToBff = () =>
    vi.mocked(globalThis.fetch).mock.calls.map(([url, init]) => ({
      url: String(url),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>
    }))

  /** Answers /api/tts/timed as the proxy does: audio and timings from HeadTTS, or 501 when its upstream has none. */
  function answerTimedRoute(withTimings: boolean) {
    vi.mocked(globalThis.fetch).mockImplementation(async (url) => {
      if (!String(url).endsWith('/api/tts/timed')) return mockFetchResponse()
      if (!withTimings) return mockFetchResponse(JSON.stringify({ error: 'no timings' }), { status: 501 })
      return mockFetchResponse(
        JSON.stringify({
          audio: btoa('RIFF-wav-bytes'),
          timings: { words: ['hello', 'there'], wtimes: [0, 300], wdurations: [300, 300] }
        }),
        { headers: { 'content-type': 'application/json' } }
      )
    })
  }

  it('sends remote mode no voice by default, so the proxy picks it, and plays the answer', async () => {
    await speakOnce({ mode: 'remote' })
    // It used to send 'marius', which overrode the proxy's APP_TTS_VOICE and which Kokoro servers answer 422 to.
    expect(sentToBff()).toEqual([{ url: '/api/tts', body: { text: 'hello there', format: 'mp3' } }])
    expect(MockAudioContext.startedSources).toHaveLength(1)
  })

  it('sends remote mode a configured voice as given', async () => {
    await speakOnce({ mode: 'remote', voice: 'af_heart' })
    expect(sentToBff()).toEqual([{ url: '/api/tts', body: { text: 'hello there', voice: 'af_heart', format: 'mp3' } }])
  })

  it('sends headtts mode no voice by default, and plays the timed answer', async () => {
    answerTimedRoute(true)
    await speakOnce({ mode: 'headtts' })
    expect(sentToBff()).toEqual([{ url: '/api/tts/timed', body: { text: 'hello there', format: 'wav' } }])
    expect(MockAudioContext.startedSources).toHaveLength(1)
  })

  it('sends no voice on the plain route either, when the upstream has no timings', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    answerTimedRoute(false)
    await speakOnce({ mode: 'headtts' })
    expect(sentToBff()).toEqual([
      { url: '/api/tts/timed', body: { text: 'hello there', format: 'wav' } },
      { url: '/api/tts', body: { text: 'hello there', format: 'mp3' } }
    ])
    expect(MockAudioContext.startedSources).toHaveLength(1)
  })

  it('sends headtts mode a configured voice on both routes', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    answerTimedRoute(false)
    await speakOnce({ mode: 'headtts', voice: 'af_heart' })
    expect(sentToBff().map(({ url, body }) => [url, body.voice])).toEqual([
      ['/api/tts/timed', 'af_heart'],
      ['/api/tts', 'af_heart']
    ])
  })

  it('sends headtts mode the voice of the character, and leaves it out on the plain route, which may not know it', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    answerTimedRoute(false)
    await speakOnce({ mode: 'headtts', kokoro: 'bf_emma' })
    expect(sentToBff()).toEqual([
      { url: '/api/tts/timed', body: { text: 'hello there', voice: 'bf_emma', format: 'wav' } },
      { url: '/api/tts', body: { text: 'hello there', format: 'mp3' } }
    ])
  })

  it('sends headtts mode the chosen voice in place of the character’s own', async () => {
    answerTimedRoute(true)
    await speakOnce({ mode: 'headtts', kokoro: 'bf_emma', voice: 'af_heart' })
    expect(sentToBff().map(({ body }) => body.voice)).toEqual(['af_heart'])
  })

  it('still sends Pocket TTS its own voice, marius by default', async () => {
    await speakOnce({ mode: 'pocket' })
    expect(vi.mocked(globalThis.fetch).mock.calls[0]?.[0]).toBe('http://localhost:8000/tts')
    expect((sentInit()?.body as FormData).get('voice_url')).toBe('marius')
    expect(MockWorker.posted).toEqual([])
  })

  /**
   * The proxy typed in Settings, which the build's own address used to override. The store comes from the same
   * module registry as the service under test, which beforeEach has reset.
   */
  async function typeProxyUrl(proxyUrl: string) {
    const { LLMSettingsState } = await import('../../config/settingsStore')
    const { defaultLLMConfig } = await import('../llm/config/llmConfig')
    LLMSettingsState.set({ ...defaultLLMConfig, llm_provider: 'proxy', proxy_url: proxyUrl })
  }

  it('asks the proxy typed in Settings in remote mode', async () => {
    await typeProxyUrl('https://typed.example/api/chat')
    await speakOnce({ mode: 'remote' })
    expect(sentToBff().map(({ url }) => url)).toEqual(['https://typed.example/api/tts'])
  })

  it('asks the proxy typed in Settings on both routes of headtts mode', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    answerTimedRoute(false)
    await typeProxyUrl('https://typed.example/api/chat')
    await speakOnce({ mode: 'headtts' })
    expect(sentToBff().map(({ url }) => url)).toEqual([
      'https://typed.example/api/tts/timed',
      'https://typed.example/api/tts'
    ])
  })

  it('keeps a configured path, on the proxy typed in Settings', async () => {
    await typeProxyUrl('https://typed.example/api/chat')
    await speakOnce({ mode: 'remote', url: '/voice/speak' })
    expect(sentToBff().map(({ url }) => url)).toEqual(['https://typed.example/voice/speak'])
  })
})

describe('local TTS: every sentence ends, whatever the worker does', () => {
  const audio = () => new ArrayBuffer(8)

  async function speakAll(texts: string[]) {
    const onSpeechStart = vi.fn()
    const onSpeechEnd = vi.fn()
    const hook = renderHook(() => useTTSService({ config: { mode: 'local' }, onSpeechStart, onSpeechEnd }))
    await act(async () => {
      for (const text of texts) await hook.result.current.actions.speak(text)
    })
    return { ...hook, onSpeechStart, onSpeechEnd }
  }

  // Fake timers throughout: the queue looks again every 100 ms, and the silence limit is a minute.
  async function advance(ms: number) {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms)
    })
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('skips a sentence the worker answers with an error, and plays the next', async () => {
    MockWorker.replies = (request) => [
      request.id === 0
        ? { after: 0, data: { id: 0, error: 'Failed to fetch' } }
        : { after: 0, data: { id: request.id, audio: audio() } }
    ]
    const { onSpeechStart } = await speakAll(['first sentence', 'second sentence'])
    await advance(500)
    expect(spokenTexts(onSpeechStart)).toEqual(['second sentence'])
    expect(MockAudioContext.startedSources).toHaveLength(1)
    expect(MockWorker.instances[0].listenerCount()).toBe(0)
  })

  it('gives each answer to its own sentence when they come back out of order', async () => {
    // The second sentence fails first. That error used to reject the first sentence as well, so neither played.
    MockWorker.replies = (request) =>
      request.id === 0
        ? [{ after: 50, data: { id: 0, audio: audio() } }]
        : [{ after: 0, data: { id: 1, error: 'Failed to fetch' } }]
    const { onSpeechStart } = await speakAll(['first sentence', 'second sentence'])
    await advance(500)
    expect(spokenTexts(onSpeechStart)).toEqual(['first sentence'])
  })

  it('gives a sentence up when the worker goes silent, and the queue moves on', async () => {
    // vits-web's predict() can stay pending for good (vitsMessages.ts); the worker then never answers it.
    MockWorker.replies = (request) => (request.id === 0 ? [] : [{ after: 0, data: { id: request.id, audio: audio() } }])
    const { onSpeechStart } = await speakAll(['first sentence', 'second sentence'])
    await advance(LOCAL_TTS_SILENCE_MS - 1_000)
    expect(spokenTexts(onSpeechStart)).toEqual([])
    await advance(2_000)
    expect(spokenTexts(onSpeechStart)).toEqual(['second sentence'])
    expect(vi.mocked(console.warn).mock.calls.flat().join(' ')).toContain(`the worker sent nothing for ${LOCAL_TTS_SILENCE_MS / 1000} s`)
  })

  it('gives up the sentences waiting behind one that never ends, and speaks the next reply with a new worker', async () => {
    // The worker speaks one sentence at a time, so behind a predict() that never settles it answers nothing at all.
    MockWorker.replies = () => []
    const { result, onSpeechStart } = await speakAll(['first sentence', 'second sentence', 'third sentence'])
    await advance(LOCAL_TTS_SILENCE_MS - 1_000)
    expect(result.current.actions.getQueueStatus().queueLength).toBe(3)
    await advance(2_000)
    expect(result.current.actions.getQueueStatus().queueLength).toBe(0)
    expect(MockWorker.instances[0].terminated).toBe(true)
    expect(MockWorker.instances[0].listenerCount()).toBe(0)

    MockWorker.replies = (request) => [{ after: 0, data: { id: request.id, audio: audio() } }]
    await act(async () => {
      await result.current.actions.speak('the next reply')
    })
    await advance(500)
    expect(MockWorker.instances).toHaveLength(2)
    expect(spokenTexts(onSpeechStart)).toEqual(['the next reply'])
  })

  it('keeps the sentences behind a slow first download waiting while it reports progress, then plays each in turn', async () => {
    // One at a time: the first sentence downloads the voice for 200 s and reports progress every 30 s. The others
    // hear nothing of their own until it is done, then follow a second apart.
    MockWorker.replies = (request) =>
      request.id === 0
        ? [
            ...[1, 2, 3, 4, 5, 6].map((n) => ({ after: n * 30_000, data: { id: 0, progress: { loaded: n, total: 7 } } })),
            { after: 200_000, data: { id: 0, audio: audio() } }
          ]
        : [{ after: 200_000 + request.id * 1_000, data: { id: request.id, audio: audio() } }]
    const { result, onSpeechStart } = await speakAll(['first sentence', 'second sentence', 'third sentence'])
    await advance(203_000)
    expect(result.current.actions.getQueueStatus().messages.map((message) => message.status)).toEqual([
      'playing',
      'ready',
      'ready'
    ])
    // The mocked sources never end on their own: end each one, and the next sentence plays.
    for (const index of [0, 1]) {
      await act(async () => {
        MockAudioContext.startedSources[index].onended?.()
      })
      await advance(200)
    }
    expect(spokenTexts(onSpeechStart)).toEqual(['first sentence', 'second sentence', 'third sentence'])
  })

  it('keeps waiting while the worker reports download progress', async () => {
    // A slow first download: a progress note every 30 s for three minutes, then the audio.
    MockWorker.replies = (request) => [
      ...[1, 2, 3, 4, 5, 6].map((n) => ({ after: n * 30_000, data: { id: request.id, progress: { loaded: n, total: 7 } } })),
      { after: 200_000, data: { id: request.id, audio: audio() } }
    ]
    const { onSpeechStart } = await speakAll(['a slow first download'])
    await advance(199_000)
    expect(spokenTexts(onSpeechStart)).toEqual([])
    await advance(1_500)
    expect(spokenTexts(onSpeechStart)).toEqual(['a slow first download'])
  })

  it('ends every sentence in the worker when the worker itself fails', async () => {
    // A blocked phonemizer download throws inside the worker, which fires its 'error' event.
    MockWorker.replies = (request) => (request.id === 0 ? [{ after: 0, error: 'NetworkError for: piper_phonemize.data' }] : [])
    const { onSpeechStart, onSpeechEnd } = await speakAll(['first sentence', 'second sentence'])
    await advance(500)
    expect(spokenTexts(onSpeechStart)).toEqual([])
    expect(onSpeechEnd).toHaveBeenCalled()
    expect(MockWorker.instances[0].listenerCount()).toBe(0)
  })

  it('gives the waiting sentences up quietly on a barge-in, and keeps the worker and its loaded voice', async () => {
    MockWorker.replies = () => []
    const { result, onSpeechStart } = await speakAll(['first sentence', 'second sentence'])
    await act(async () => {
      result.current.actions.stopSpeaking()
    })
    await advance(LOCAL_TTS_SILENCE_MS * 2)
    expect(MockWorker.instances[0].terminated).toBe(false)
    expect(MockWorker.instances[0].listenerCount()).toBe(0)
    expect(MockWorker.cancelled).toEqual([0, 1])
    // Without this, each waiting sentence would log a failure a minute after the user cut in.
    expect(vi.mocked(console.error).mock.calls.flat().join(' ')).not.toContain('Error generating audio')

    MockWorker.replies = (request) => [{ after: 0, data: { id: request.id, audio: audio() } }]
    await act(async () => {
      await result.current.actions.speak('the next reply')
    })
    await advance(500)
    expect(MockWorker.instances).toHaveLength(1)
    expect(spokenTexts(onSpeechStart)).toEqual(['the next reply'])
  })

  it('ends the worker when the component unmounts', async () => {
    MockWorker.replies = () => []
    const { unmount } = await speakAll(['first sentence'])
    unmount()
    expect(MockWorker.instances[0].terminated).toBe(true)
    expect(MockWorker.instances[0].listenerCount()).toBe(0)
  })

  it('starts a new worker for the next sentence after one fails, and ends the failed one', async () => {
    // onnxruntime keeps a failed start for the life of the worker, so the same worker would fail again.
    MockWorker.replies = (request) => [
      request.id === 0
        ? { after: 0, data: { id: 0, error: "no available backend found. ERR: [cpu] Error: previous call to 'initWasm()' failed." } }
        : { after: 0, data: { id: request.id, audio: audio() } }
    ]
    const { result, onSpeechStart } = await speakAll(['first sentence'])
    await advance(500)
    expect(MockWorker.instances).toHaveLength(1)
    expect(MockWorker.instances[0].terminated).toBe(true)
    await act(async () => {
      await result.current.actions.speak('second sentence')
    })
    await advance(500)
    expect(MockWorker.instances).toHaveLength(2)
    expect(MockWorker.instances[1].terminated).toBe(false)
    expect(spokenTexts(onSpeechStart)).toEqual(['second sentence'])
  })

  it('lets the other sentences in a failed worker finish before ending it', async () => {
    MockWorker.replies = (request) =>
      request.id === 0
        ? [{ after: 0, data: { id: 0, error: 'Failed to fetch' } }]
        : [{ after: 50, data: { id: request.id, audio: audio() } }]
    const { onSpeechStart } = await speakAll(['first sentence', 'second sentence'])
    await advance(20)
    expect(MockWorker.instances[0].terminated).toBe(false)
    await advance(500)
    expect(spokenTexts(onSpeechStart)).toEqual(['second sentence'])
    expect(MockWorker.instances[0].terminated).toBe(true)
    expect(MockWorker.instances).toHaveLength(1)
  })
})

/** Every request to the speech server so far, pending until the test answers it; abort rejects it, as fetch does. */
function holdRequests() {
  const requests: Array<{ url: string; text: string; signal?: AbortSignal; answer: (response?: Response) => void }> = []
  vi.mocked(globalThis.fetch).mockImplementation(
    (url, init) =>
      new Promise<Response>((resolve, reject) => {
        const signal = init?.signal ?? undefined
        signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        const body = init?.body
        const text = body instanceof FormData ? String(body.get('text')) : (JSON.parse(String(body)) as { text: string }).text
        requests.push({
          url: String(url),
          text,
          signal,
          answer: (response = mockFetchResponse()) => resolve(response)
        })
      })
  )
  return requests
}

const timedResponse = () =>
  mockFetchResponse(JSON.stringify({ audio: btoa('RIFF-wav-bytes'), timings: { words: [], wtimes: [], wdurations: [] } }), {
    headers: { 'content-type': 'application/json' }
  })

describe.each([
  ['remote', '/api/tts', () => mockFetchResponse()],
  ['headtts', '/api/tts/timed', timedResponse]
] as const)('%s mode synthesizes one breath ahead', (mode, route, response) => {
  async function speakThree() {
    const requests = holdRequests()
    const onSpeechStart = vi.fn()
    const hook = renderHook(() => useTTSService({ config: { mode }, onSpeechStart }))
    await act(async () => {
      for (const text of ['one', 'two', 'three']) await hook.result.current.actions.speak(text)
    })
    await flush()
    const answer = async (index: number) => {
      await act(async () => {
        requests[index].answer(response())
      })
      await flush()
    }
    const end = async (index: number) => {
      await act(async () => {
        MockAudioContext.startedSources[index].onended?.()
      })
      await flush()
    }
    const asked = () => requests.map((request) => request.text)
    return { ...hook, requests, onSpeechStart, answer, end, asked }
  }

  it('asks for the next breath when one starts to play, and no further', async () => {
    const { asked, answer, requests } = await speakThree()
    // Nothing is playing yet, so only the first breath is being made.
    expect(asked()).toEqual(['one'])
    expect(requests[0].url).toBe(route)

    await answer(0)
    expect(MockAudioContext.startedSources).toHaveLength(1)
    // 'one' is still playing, and 'two' is already on its way.
    expect(asked()).toEqual(['one', 'two'])
  })

  it('plays the next breath as soon as the one before it ends, in order', async () => {
    const { asked, answer, end, onSpeechStart } = await speakThree()
    await answer(0)
    await answer(1)
    expect(MockAudioContext.startedSources).toHaveLength(1)

    await end(0)
    // No wait for synthesis: 'two' was ready.
    expect(MockAudioContext.startedSources).toHaveLength(2)
    expect(asked()).toEqual(['one', 'two', 'three'])

    // 'three' is not ready when 'two' ends: it plays when its audio arrives, and is asked for only once.
    await end(1)
    expect(MockAudioContext.startedSources).toHaveLength(2)
    await answer(2)
    expect(MockAudioContext.startedSources).toHaveLength(3)
    expect(spokenTexts(onSpeechStart)).toEqual(['one', 'two', 'three'])
    expect(asked()).toEqual(['one', 'two', 'three'])
  })

  it('asks for a breath that arrives while the one before it is playing', async () => {
    const requests = holdRequests()
    const { result } = renderHook(() => useTTSService({ config: { mode } }))
    await act(async () => {
      await result.current.actions.speak('one')
    })
    await flush()
    await act(async () => {
      requests[0].answer(response())
    })
    await flush()

    await act(async () => {
      await result.current.actions.speak('two')
    })
    await flush()

    expect(requests.map((request) => request.text)).toEqual(['one', 'two'])
  })

  it('skips a breath whose request fails ahead of time, and plays the one after', async () => {
    const { requests, answer, end, onSpeechStart } = await speakThree()
    await answer(0)
    await act(async () => {
      requests[1].answer(new Response('boom', { status: 500 }))
    })
    await flush()

    await end(0)
    await answer(2)

    expect(spokenTexts(onSpeechStart)).toEqual(['one', 'three'])
  })

  it('stopSpeaking aborts the requests in flight, quietly, and the next reply plays', async () => {
    const { result, requests, answer, onSpeechStart } = await speakThree()
    await answer(0)

    await act(async () => {
      result.current.actions.stopSpeaking()
    })
    await flush()

    expect(requests.map((request) => request.signal?.aborted)).toEqual([true, true])
    expect(requests).toHaveLength(2)
    expect(vi.mocked(console.error)).not.toHaveBeenCalled()

    await act(async () => {
      await result.current.actions.speak('four')
    })
    await flush()
    await answer(2)
    expect(spokenTexts(onSpeechStart)).toEqual(['one', 'four'])
  })
})

describe('what a stop leaves behind', () => {
  it('does not report the end of speech when nothing was being said', async () => {
    const onSpeechEnd = vi.fn()
    const { result } = renderHook(() => useTTSService({ config: { mode: 'remote' }, onSpeechEnd }))
    await act(async () => {
      result.current.actions.stopSpeaking()
    })
    expect(onSpeechEnd).not.toHaveBeenCalled()
  })

  it('does not write off the Pocket TTS server because a stop aborted its request', async () => {
    const requests = holdRequests()
    const { result } = renderHook(() => useTTSService({ config: { mode: 'pocket' } }))
    await act(async () => {
      await result.current.actions.speak('one')
    })
    await act(async () => {
      result.current.actions.stopSpeaking()
    })
    await flush()
    expect(requests[0].signal?.aborted).toBe(true)

    await act(async () => {
      await result.current.actions.speak('two')
    })
    await flush()
    expect(requests.map((request) => request.text)).toEqual(['one', 'two'])
  })

  it('ignores word boundaries that the cancelled browser utterance reports late', async () => {
    class MockUtterance {
      onboundary: ((event: unknown) => void) | null = null
      onend: ((event: unknown) => void) | null = null
      onerror: ((event: unknown) => void) | null = null
      constructor(readonly text: string) {}
    }
    const utterances: MockUtterance[] = []
    vi.stubGlobal('SpeechSynthesisUtterance', MockUtterance)
    vi.stubGlobal('speechSynthesis', {
      speak: (utterance: MockUtterance) => utterances.push(utterance),
      cancel: () => {},
      getVoices: () => []
    })
    try {
      const { result, unmount } = renderHook(() => useTTSService({ config: { mode: 'browser' } }))
      await act(async () => {
        await result.current.actions.speak('hello there')
      })
      await flush()
      await act(async () => {
        result.current.actions.stopSpeaking()
      })

      await act(async () => {
        utterances[0].onboundary?.({ charIndex: 6, elapsedTime: 300 })
        utterances[0].onend?.({ elapsedTime: 600 })
      })

      expect(result.current.actions.getSpeechTimings()).toBeNull()
      // The hook's cleanup needs the stubbed speechSynthesis, so it runs first.
      unmount()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

describe('streamed timed speech', () => {
  it('plays before EOF, stops every scheduled block, cancels the stalled reader and accepts fresh speech', async () => {
    const onSpeechStart = vi.fn()
    const cancel = vi.fn()
    const inputs: ReadableStreamDefaultController<Uint8Array>[] = []
    const timings = { words: ['June'], wtimes: [0], wdurations: [350] }
    const header = new TextEncoder().encode(JSON.stringify({ rate: 8000, frames: 8000, timings }) + '\n')
    globalThis.fetch = vi.fn(async (_url: string, init: RequestInit) => {
      expect(new Headers(init.headers).get('Accept')).toContain('audio/vnd.ci.timed-pcm')
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          inputs.push(controller)
          controller.enqueue(header.subarray(0, 9))
          controller.enqueue(header.subarray(9))
        },
        cancel
      })
      return mockFetchResponse(body, { headers: { 'Content-Type': 'audio/vnd.ci.timed-pcm' } })
    }) as unknown as typeof fetch
    const { result, unmount } = renderHook(() => useTTSService({ config: { mode: 'headtts' }, onSpeechStart }))
    await act(async () => { await result.current.actions.speak('June') })
    await flush()
    expect(onSpeechStart).not.toHaveBeenCalled()
    inputs[0].enqueue(new Uint8Array([0]))
    inputs[0].enqueue(new Uint8Array(5119))
    await flush()
    expect(MockAudioContext.startedSources).toHaveLength(2)
    expect(onSpeechStart).toHaveBeenCalledTimes(1)
    expect(result.current.actions.getSpeechTimings()?.words).toEqual(['June'])
    await act(async () => { result.current.actions.stopSpeaking() })
    expect(MockAudioContext.startedSources.every(node => node.stopped)).toBe(true)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(result.current.actions.getSpeechTimings()).toBeNull()
    await act(async () => { await result.current.actions.speak('Next reply') })
    await flush()
    inputs[1].enqueue(new Uint8Array(1280))
    await flush()
    expect(onSpeechStart).toHaveBeenCalledTimes(2)
    expect(MockAudioContext.startedSources).toHaveLength(3)
    unmount()
    expect(cancel).toHaveBeenCalledTimes(2)
    expect(MockAudioContext.startedSources[2].stopped).toBe(true)
  })
})
