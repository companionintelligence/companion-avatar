import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveConfig } from '../src/config.js'
import { createApp } from '../src/server.js'
import { warmLocalAsr } from '../src/upstreams/whisper.js'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const cfg = resolveConfig({ APP_STT_URL: 'http://whisper:8081', APP_STT_MODEL: 'local-test' })
const sample = [0, 128, 255, 255, 0, 0, 255, 127]

describe('local ASR readiness', () => {
  it('sends a single bounded silent half second without caller data only when enabled', async () => {
    const cancel = vi.fn()
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(new ReadableStream({ cancel })))
    vi.stubGlobal('fetch', fetch)
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    vi.stubEnv('APP_WARM_LOCAL_ASR', undefined)
    await warmLocalAsr(cfg)
    vi.stubEnv('APP_WARM_LOCAL_ASR', 'true')
    createApp()
    for (const sttUrl of ['https://host.test', 'http://user@localhost', 'http://localhost.evil.test', 'file:///tmp', 'http://localhost/?a=1'])
      await warmLocalAsr({ ...cfg, sttUrl })
    expect(fetch).not.toHaveBeenCalled()
    await warmLocalAsr(cfg)
    expect(fetch).toHaveBeenCalledOnce()
    const [url, init] = fetch.mock.calls[0]
    expect(url).toEqual('http://whisper:8081/v1/audio/transcriptions')
    expect(init).toMatchObject({ method: 'POST', redirect: 'error', credentials: 'omit' })
    expect(init.headers).toBeUndefined()
    const form = init.body as FormData
    expect(form.get('model')).toBe('local-test')
    const audio = await (form.get('file') as Blob).arrayBuffer()
    expect(audio.byteLength).toBe(32044)
    expect(new Float32Array(audio, 44).every(x => x === 0)).toBe(true)
    expect(timeout).toHaveBeenCalledWith(15000)
    expect(cancel).toHaveBeenCalledOnce()
  })

  it('keeps a short configured timeout and treats boot failure as optional', async () => {
    vi.stubEnv('APP_WARM_LOCAL_ASR', 'true')
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('starting')))
    await expect(warmLocalAsr({ ...cfg, requestTimeoutMs: 250 })).resolves.toBeUndefined()
    expect(timeout).toHaveBeenCalledWith(250)
  })
})

describe('compact ASR upload', () => {
  it('passes the exact signed samples to Whisper as mono 16-bit PCM', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ text: 'hello' }))
    vi.stubGlobal('fetch', fetch)
    const res = await createApp().request('/api/stt?sampleRate=16000&encoding=s16le', { method: 'POST', body: Uint8Array.from(sample) })
    expect(res.status).toBe(200)
    const form = fetch.mock.calls[0][1].body as FormData
    const bytes = await (form.get('file') as Blob).arrayBuffer()
    const view = new DataView(bytes)
    expect(view.getUint16(20, true)).toBe(1)
    expect(view.getUint16(22, true)).toBe(1)
    expect(view.getUint32(24, true)).toBe(16000)
    expect(view.getUint32(28, true)).toBe(32000)
    expect(view.getUint16(32, true)).toBe(2)
    expect(view.getUint16(34, true)).toBe(16)
    expect(Array.from(new Uint8Array(bytes, 44))).toEqual(sample)
  })

  it('refuses incomplete or unknown encodings without starting Whisper', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    for (const format of ['s16le', 'unknown', 'f32le']) {
      const res = await createApp().request('/api/stt?encoding=' + format, { method: 'POST', body: new Uint8Array(5) })
      expect(res.status).toBe(400)
    }
    expect(fetch).not.toHaveBeenCalled()
  })

  it('overlaps a known-length upload with the optional pool handshake, never recognition', async () => {
    vi.stubEnv('APP_PRECONNECT_HUB_POOL', 'true')
    vi.stubEnv('APP_UPSTREAM', 'ollama')
    vi.stubEnv('APP_OLLAMA_URL', 'https://hub.example.invalid/api/inference/pool')
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ text: 'hello' }))
    vi.stubGlobal('fetch', fetch)
    let finish!: () => void
    const body = new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(new Uint8Array(4))
        finish = () => { ctrl.enqueue(new Uint8Array(4)); ctrl.close() }
      }
    })
    const req = new Request('http://localhost/api/stt', {
      method: 'POST', headers: { 'Content-Length': '8' }, body, duplex: 'half'
    } as RequestInit)
    const pending = createApp().request(req)
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    expect(fetch.mock.calls[0][0]).toBe('https://hub.example.invalid/api/inference/pool/identify')
    expect(fetch.mock.calls[0][1].body).toBeUndefined()
    finish()
    expect((await pending).status).toBe(200)
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})
