import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AvatarState } from '../../components/scene/avatar/avatarState'
import { AvatarOptions } from '../../components/scene/avatar/AvatarOptions'
import type { AgentService } from '../useAgent'
import { useJuneTalk, voicePCM } from './useJuneTalk'

const mock = vi.hoisted(() => ({
  resume: vi.fn(),
  stop: vi.fn(),
  consent: vi.fn(),
  transcribe: vi.fn(),
  getUserMedia: vi.fn(),
  port: { onmessage: (_event: { data: Float32Array }) => {}, close: vi.fn() }
}))

vi.mock('../tts/audioGraph', () => ({
  getAudioGraph: () => ({
    context: {
      sampleRate: 48000,
      resume: mock.resume,
      audioWorklet: { addModule: async () => {} },
      createMediaStreamSource: () => ({ connect: (node: unknown) => node, disconnect: vi.fn() })
    }
  })
}))
vi.mock('../consent/remoteConsent', () => ({
  askConsent: mock.consent,
  voiceDestination: () => ({ id: 'local' }),
  useVoiceBlocked: () => false,
  consentApplies: () => true
}))
vi.mock('./remoteStt', () => ({ transcribeRemote: mock.transcribe }))

const stream = { getTracks: () => [{ stop: mock.stop, addEventListener: vi.fn() }] }

beforeEach(() => {
  vi.clearAllMocks()
  mock.consent.mockResolvedValue(true)
  mock.transcribe.mockResolvedValue({ text: 'What is the Hub?', ok: true })
  mock.getUserMedia.mockResolvedValue(stream)
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: mock.getUserMedia } })
  vi.stubGlobal('AudioWorkletNode', class {
    port = mock.port
    connect() {}
    disconnect() {}
  })
  vi.stubGlobal('OfflineAudioContext', class {
    length: number
    constructor(_channels: number, length: number) { this.length = length }
    createBufferSource() { return { connect: vi.fn(), start: vi.fn() } }
    createBuffer(_channels: number, size: number) { return { getChannelData: () => new Float32Array(size) } }
    async startRendering() { return { getChannelData: () => new Float32Array(this.length) } }
  })
})
afterEach(() => vi.unstubAllGlobals())

const setup = () => {
  const actions = { submitMessage: vi.fn(), stopSpeaking: vi.fn() }
  const conversation = { actions: { getMessagebyId: (id: string) => ({ id, isUser: id.startsWith('visitor') }) } }
  const view = renderHook(
    ({ enabled, messages = [] }: { enabled: boolean; messages?: string[] }) =>
      useJuneTalk(enabled, { state: { messages }, actions, services: { conversation } } as unknown as AgentService),
    { initialProps: { enabled: true } }
  )
  const tap = () => { act(() => { void view.result.current?.toggle() }) }
  const record = async () => {
    tap()
    await waitFor(() => expect(view.result.current?.stage).toBe('recording'))
    mock.port.onmessage({ data: new Float32Array(48000) })
  }
  return { ...view, actions, tap, record }
}

describe('tap-to-talk guide', () => {
  it('opens only after consent, releases on send and submits one 16kHz turn', async () => {
    const { tap, record, actions } = setup()
    expect(mock.getUserMedia).not.toHaveBeenCalled()
    await record()
    tap()
    expect(mock.stop).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(actions.submitMessage).toHaveBeenCalledWith('What is the Hub?', 'voice'))
    expect(mock.transcribe).toHaveBeenCalledWith(expect.objectContaining({ byteLength: 64000 }), 16000,
      expect.objectContaining({ url: '/api/stt' }))
  })

  it('never opens a microphone when the user refuses', async () => {
    mock.consent.mockResolvedValue(false)
    const { tap, result } = setup()
    tap()
    await waitFor(() => expect(result.current?.stage).toBe('idle'))
    expect(mock.getUserMedia).not.toHaveBeenCalled()
  })

  it('releases and discards audio on backgrounding', async () => {
    const { record } = setup()
    await record()
    act(() => { window.dispatchEvent(new Event('pagehide')) })
    expect(mock.stop).toHaveBeenCalledTimes(1)
    expect(mock.transcribe).not.toHaveBeenCalled()
  })

  it('does not retain a microphone acquired after cancellation', async () => {
    let grant!: (value: typeof stream) => void
    mock.getUserMedia.mockReturnValueOnce(new Promise((resolve) => { grant = resolve }))
    const { tap, unmount } = setup()
    tap()
    await waitFor(() => expect(mock.getUserMedia).toHaveBeenCalled())
    unmount()
    grant(stream)
    await waitFor(() => expect(mock.stop).toHaveBeenCalledTimes(1))
    expect(mock.transcribe).not.toHaveBeenCalled()
  })

  it('discards late transcripts when switching to open mic', async () => {
    let finish!: (value: { ok: boolean; text: string }) => void
    mock.transcribe.mockReturnValueOnce(new Promise((resolve) => { finish = resolve }))
    const { tap, record, actions, rerender } = setup()
    await record()
    tap()
    await waitFor(() => expect(mock.transcribe).toHaveBeenCalled())
    rerender({ enabled: false })
    finish({ ok: true, text: 'Old request' })
    await Promise.resolve()
    expect(actions.submitMessage).not.toHaveBeenCalled()
  })
})

describe('tap-to-talk while the avatar is about something', () => {
  it.each([
    [AvatarOptions['Rocketbox Female 07'], 'Talk to June'],
    [AvatarOptions['Rocketbox Female 01'], 'Talk to Maya'],
    ['https://example.com/somebody.glb', 'Talk']
  ])('is offered with the name of whoever is there (%s)', (selectedModel, label) => {
    act(() => AvatarState.set((state) => ({ ...state, selectedModel })))
    expect(setup().result.current?.label).toBe(label)
  })

  it('goes on listening when the avatar has a line of its own, which it then only writes', async () => {
    const { tap, record, actions, rerender, result } = setup()
    rerender({ enabled: true, messages: ['visitor 1', 'avatar 2'] })
    await record()
    actions.stopSpeaking.mockClear()
    rerender({ enabled: true, messages: ['visitor 1', 'avatar 2', 'avatar 3'] })
    expect(result.current?.stage).toBe('recording')
    expect(mock.stop).not.toHaveBeenCalled()
    expect(actions.stopSpeaking).toHaveBeenCalledTimes(1)
    tap()
    await waitFor(() => expect(actions.submitMessage).toHaveBeenCalledWith('What is the Hub?', 'voice'))
  })

  it('gives way to what the visitor types instead', async () => {
    const { record, actions, rerender, result } = setup()
    await record()
    rerender({ enabled: true, messages: ['visitor 1'] })
    expect(result.current?.stage).toBe('idle')
    expect(mock.stop).toHaveBeenCalledTimes(1)
    expect(actions.submitMessage).not.toHaveBeenCalled()
  })
})

describe('tap-to-talk lifecycle', () => {
  it('never starts a new turn while the page is hidden', async () => {
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    try {
      const { tap, result } = setup()
      await act(async () => { tap() })
      expect(result.current?.stage).toBe('idle')
      expect(mock.consent).not.toHaveBeenCalled()
      expect(mock.getUserMedia).not.toHaveBeenCalled()
    } finally { hidden.mockRestore() }
  })

  it('does not reopen the consent dialog after cancellation during audio unlock', async () => {
    let unlock!: () => void
    mock.resume.mockImplementationOnce(() => new Promise<void>(resolve => { unlock = resolve }))
    const { tap } = setup()
    tap()
    tap()
    await act(async () => { unlock() })
    expect(mock.consent).not.toHaveBeenCalled()
    expect(mock.getUserMedia).not.toHaveBeenCalled()
  })

  it('discards an old result after cancellation and the start of another recording', async () => {
    let finish!: (value: { ok: boolean; text: string }) => void
    mock.transcribe.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const { tap, record, actions, result } = setup()
    await record()
    tap()
    await waitFor(() => expect(mock.transcribe).toHaveBeenCalledTimes(1))
    tap()
    await record()
    await act(async () => { finish({ ok: true, text: 'old' }) })
    expect(result.current?.stage).toBe('recording')
    expect(actions.submitMessage).not.toHaveBeenCalled()
    tap()
    await waitFor(() => expect(actions.submitMessage).toHaveBeenCalledTimes(1))
    expect(actions.submitMessage).toHaveBeenCalledWith('What is the Hub?', 'voice')
    expect(mock.stop).toHaveBeenCalledTimes(2)
  })

  it('preserves samples at 16 kHz without requiring an offline renderer', async () => {
    vi.stubGlobal('OfflineAudioContext', undefined)
    const a = new Float32Array(1000).fill(0.5)
    const b = new Float32Array(1000).fill(-0.25)
    const output = new Float32Array(await voicePCM([a, b], 16000))
    a.fill(0)
    expect(output.length).toBe(2000)
    expect([output[0],output[999],output[1000],output[1999]]).toEqual([0.5,0.5,-0.25,-0.25])
    await expect(voicePCM([b],16000)).rejects.toThrow(/longer/)
  })
})

describe('speech resampling', () => {
  it.each([44100, 48000])('filters aliases without a new audio graph at %i Hz', async rate => {
    vi.stubGlobal('OfflineAudioContext', undefined)
    const signal = Float32Array.from({ length: rate + 2 }, (_, i) =>
      .3 * Math.sin(2 * Math.PI * 3600 * i / rate) + .5 * Math.sin(2 * Math.PI * 10800 * i / rate))
    const output = new Float32Array(await voicePCM([signal.slice(0, 129), signal.slice(129)], rate))
    expect(output.length).toBe(Math.round(signal.length * 16000 / rate))
    let peak = 0
    for (let i = 20; i < output.length - 20; i++) {
      peak = Math.max(peak, Math.abs(output[i] - .3 * Math.sin(2 * Math.PI * 3600 * i / 16000)))
    }
    expect(peak).toBeLessThan(.001)
  })
})
