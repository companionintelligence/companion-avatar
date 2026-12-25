import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveConfig } from '../src/config.js'
import { createApp } from '../src/server.js'
import { createPoolPreconnector } from '../src/upstreams/poolPreconnect.js'

const pool = 'https://hub.example.invalid:4443/api/inference/pool'
const cfg = resolveConfig({
  APP_UPSTREAM: 'openai',
  APP_OPENAI_URL: pool + '/v1/',
  APP_OPENAI_API_KEY: 'fixture-only'
})
const signal = new AbortController().signal
const enabled = () => vi.stubEnv('APP_PRECONNECT_HUB_POOL', 'true')

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('optional Hub connection during speech recognition', () => {
  it('does nothing without explicit opt-in, for other generators, or for untrusted URL shapes', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    const connect = createPoolPreconnector()
    vi.stubEnv('APP_PRECONNECT_HUB_POOL', undefined)
    await connect(cfg, signal)
    vi.stubEnv('APP_PRECONNECT_HUB_POOL', '1')
    await connect(cfg, signal)
    enabled()
    await connect({ ...cfg, upstream: 'aiavatarkit' }, signal)
    await connect({ ...cfg, upstream: 'ollama', ollamaUrl: pool + '/v1' }, signal)
    await connect({ ...cfg, openaiApiKey: '' }, signal)
    await connect({ ...cfg, requestTimeoutMs: NaN }, signal)
    await connect(cfg, AbortSignal.abort())
    for (const openaiUrl of [
      'https://chat.example.invalid/v1', 'invalid', pool, pool + '/v1/other', pool + '/v1?u=test',
      pool + '/v1#part', pool.replace('https:', 'http:') + '/v1', pool.replace('://', '://user@') + '/v1'
    ]) await connect({ ...cfg, openaiUrl }, signal)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('uses the selected generator only and drains the public marker without credentials or redirects', async () => {
    const responses: Response[] = []
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
      const response = Response.json({ isCiHub: true, poolProtocol: 1 })
      responses.push(response)
      return response
    })
    vi.stubGlobal('fetch', fetch)
    enabled()
    await createPoolPreconnector()(cfg, signal)
    await createPoolPreconnector()({ ...cfg, upstream: 'ollama', ollamaUrl: pool }, signal)
    await createPoolPreconnector()({ ...cfg, upstream: 'ci-server', memoryGenerationUpstream: 'openai' }, signal)
    expect(fetch).toHaveBeenCalledTimes(3)
    for (const [url, init] of fetch.mock.calls) {
      expect(url).toBe(pool + '/identify')
      expect(init).toEqual({ method: 'GET', redirect: 'error', credentials: 'omit', signal: expect.any(AbortSignal) })
    }
    expect(responses.every(response => response.bodyUsed && !response.body?.locked)).toBe(true)
  })

  it('coalesces overlapping requests, observes a cooldown on failures and never schedules another try', async () => {
    vi.useFakeTimers()
    enabled()
    const connect = createPoolPreconnector()
    let finish!: () => void
    const fetch = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => {
      finish = () => resolve(new Response(null))
    })).mockRejectedValue(new Error('unreachable'))
    vi.stubGlobal('fetch', fetch)
    const first = connect(cfg, signal)
    vi.advanceTimersByTime(3000)
    await connect(cfg, signal)
    expect(fetch).toHaveBeenCalledTimes(1)
    finish()
    await first
    await connect(cfg, signal)
    await connect(cfg, signal)
    expect(fetch).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(30000)
    expect(fetch).toHaveBeenCalledTimes(2)
    await connect(cfg, signal)
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it.each(['declared', 'chunked', 'error'])('cancels a %s oversized or error body', async kind => {
    enabled()
    const cancel = vi.fn()
    const body = new ReadableStream({
      start(ctrl) {
        ctrl.enqueue(new Uint8Array(4096))
        ctrl.enqueue(new Uint8Array(1))
      },
      cancel
    })
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, {
      status: kind === 'error' ? 503 : 200,
      headers: kind === 'declared' ? { 'content-length': '4097' } : {}
    })))
    await createPoolPreconnector()(cfg, signal)
    expect(cancel).toHaveBeenCalledOnce()
    expect(body.locked).toBe(false)
  })

  it.each([300, 60000])('bounds the probe at a configured timeout of %i ms and allows cancellation', async ms => {
    enabled()
    const deadline = new AbortController()
    const caller = new AbortController()
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(deadline.signal)
    const fetch = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal!.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
    }))
    vi.stubGlobal('fetch', fetch)
    const pending = createPoolPreconnector()({ ...cfg, requestTimeoutMs: ms }, caller.signal)
    expect(timeout).toHaveBeenCalledWith(Math.min(1200, ms))
    if (ms === 300) caller.abort()
    else deadline.abort()
    await expect(pending).resolves.toBeUndefined()
    expect(fetch.mock.calls[0][1].signal!.aborted).toBe(true)
  })

  it('only triggers on submitted PCM and leaves recognition and subsequent chat independent of a stalled probe', async () => {
    enabled()
    vi.stubEnv('APP_UPSTREAM', 'openai')
    vi.stubEnv('APP_OPENAI_URL', pool + '/v1')
    vi.stubEnv('APP_OPENAI_API_KEY', 'fixture-only')
    vi.stubEnv('APP_CISERVER_URL', '')
    vi.stubEnv('APP_STT_URL', 'https://asr.example.invalid')
    let release!: () => void
    const fetch = vi.fn(async (url: string, _init: RequestInit) => {
      if (url === pool + '/identify') return new Promise<Response>(resolve => { release = () => resolve(Response.json({ isCiHub: true })) })
      if (url.endsWith('/v1/audio/transcriptions')) return Response.json({ text: 'hello' })
      if (url === pool + '/v1/chat/completions') return new Response('data: [DONE]\n\n')
      throw new Error('unexpected URL')
    })
    vi.stubGlobal('fetch', fetch)
    const app = createApp()
    expect((await app.request('/api/stt', { method: 'POST' })).status).toBe(400)
    expect(fetch).not.toHaveBeenCalled()
    const stt = await app.request('/api/stt?language=en', {
      method: 'POST', body: new Float32Array([0.1]).buffer,
      headers: { authorization: 'Bearer caller-only', cookie: 'fixture-only' }
    })
    expect(await stt.json()).toMatchObject({ text: 'hello' })
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([pool + '/identify', 'https://asr.example.invalid/v1/audio/transcriptions'])
    const chat = await app.request('/api/chat', {
      method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: 'hello' }] })
    })
    expect(await chat.text()).toContain('"done"')
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(fetch.mock.calls[2][0]).toBe(pool + '/v1/chat/completions')
    expect(fetch.mock.calls[2][1].headers).toMatchObject({ authorization: 'Bearer fixture-only' })
    expect(fetch.mock.calls[0][1].headers).toBeUndefined()
    release()
  })
})
