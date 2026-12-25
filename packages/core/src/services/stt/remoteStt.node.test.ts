import { afterEach, describe, expect, it, vi } from 'vitest'

import { LLMSettingsState } from '../../config/settingsStore'
import { defaultLLMConfig } from '../llm/config/llmConfig'
import { transcribeRemote } from './remoteStt'

afterEach(() => {
  vi.restoreAllMocks()
  LLMSettingsState.set(defaultLLMConfig)
})

const audio = new Float32Array(8).fill(0.1).buffer

describe('transcribeRemote', () => {
  it('posts to the proxy typed in Settings', async () => {
    LLMSettingsState.set({ ...defaultLLMConfig, llm_provider: 'proxy', proxy_url: 'https://typed.example/api/chat' })
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ text: 'hi' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await transcribeRemote(audio, 16000)
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://typed.example/api/stt?sampleRate=16000')
  })

  it('posts the raw PCM with the sample rate in the query', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ text: 'hi' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await transcribeRemote(audio, 16000)
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('sampleRate=16000')
    expect(init.body).toBe(audio)
    expect(result).toEqual({ ok: true, text: 'hi' })
  })

  it('passes a language when given one', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ text: '' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await transcribeRemote(audio, 16000, { language: 'en' })
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toContain('language=en')
  })

  it('reports a non-ok response without throwing', async () => {
    // A failing transcription must degrade to "no transcript", never take down
    // the turn — the user can repeat themselves; a crash loses the session.
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 502 })))
    expect(await transcribeRemote(audio, 16000)).toMatchObject({ ok: false, text: '' })
  })

  it('reports a transport failure without throwing', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline') }))
    expect(await transcribeRemote(audio, 16000)).toMatchObject({ ok: false, error: 'offline' })
  })

  it('trims the transcript', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ text: '  spaced  ' }), { status: 200 })))
    expect((await transcribeRemote(audio, 16000)).text).toBe('spaced')
  })
})

describe('opt-in microphone transport', () => {
  it('halves the local payload, clips signed samples and makes exactly one upload', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ text: 'heard' }))
    vi.stubGlobal('fetch', fetch)
    const input = Float32Array.from([-2, -0.5, -1 / 32768, 0, 0.5, 2, NaN])
    const response = await transcribeRemote(input.buffer, 16000, { url: '/api/stt', pcm16: true })
    expect(response.text).toBe('heard')
    expect(fetch).toHaveBeenCalledOnce()
    const [url, init] = fetch.mock.calls[0]
    expect(url).toBe('/api/stt?sampleRate=16000&encoding=s16le')
    expect(init.headers).toEqual({ 'Content-Type': 'application/octet-stream' })
    const pcm = new DataView(init.body as ArrayBuffer)
    expect(pcm.byteLength).toBe(input.byteLength / 2)
    expect(Array.from(input, (_, i) => pcm.getInt16(i * 2, true))).toEqual([-32768, -16384, -1, 0, 16384, 32767, 0])
  })

  it('keeps external proxies on float32 and never sends an aborted recording', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ text: 'heard' }))
    vi.stubGlobal('fetch', fetch)
    await transcribeRemote(audio, 16000, { url: 'https://example.invalid/api/stt', pcm16: true })
    expect(fetch.mock.calls[0][0]).toBe('https://example.invalid/api/stt?sampleRate=16000')
    expect(fetch.mock.calls[0][1].body).toBe(audio)
    await transcribeRemote(audio, 16000, { signal: AbortSignal.abort(), url: '/api/stt', pcm16: true })
    expect(fetch).toHaveBeenCalledOnce()
  })
})
