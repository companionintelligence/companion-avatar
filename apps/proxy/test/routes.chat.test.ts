import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createApp } from '../src/server.js'
import { __resetMemoryCache } from '../src/upstreams/ciServer.js'

describe('POST /api/chat', () => {
  it('returns 400 for an empty message list', async () => {
    const app = createApp()
    const res = await app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [] })
    })
    expect(res.status).toBe(400)
  })

  it('returns 400 for invalid JSON', async () => {
    const app = createApp()
    const res = await app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: 'not json'
    })
    expect(res.status).toBe(400)
  })

  it('streams SSE with anti-buffering headers for a valid body', async () => {
    const app = createApp()
    const res = await app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'hi' }] })
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    expect(res.headers.get('x-accel-buffering')).toBe('no')
    // The default upstream (host.docker.internal) is unreachable in CI, so the
    // stream should still be well-formed and surface a normalized error event.
    const text = await res.text()
    expect(text).toContain('data:')
    expect(text).toMatch(/"type":"(error|done)"/)
  })
})

// The adapter's own tests drain its generator to the end. The route stops reading at `done`, so only a request
// through the route shows what a user gets.
describe('POST /api/chat with Companion Memory in front (APP_UPSTREAM=ci-server)', () => {
  beforeEach(() => {
    __resetMemoryCache()
    vi.stubEnv('APP_UPSTREAM', 'ci-server')
    vi.stubEnv('APP_CISERVER_URL', 'http://ci-server:3000')
    vi.stubEnv('APP_MEMORY_GENERATION_UPSTREAM', 'ollama')
    vi.stubEnv('APP_OLLAMA_URL', 'http://ollama:11434')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  /** Stand in for CI-Server and Ollama. Returns the bodies posted to /memory/turn, filled in as they arrive. */
  function stubUpstreams(generate: () => Response): unknown[] {
    const saved: unknown[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith('/memory/turn')) {
          saved.push(JSON.parse(String(init?.body)))
          return new Response('{"created":2}', { status: 201 })
        }
        if (url.includes('/memory/')) return new Response('{"block":""}')
        return generate()
      })
    )
    return saved
  }

  const chat = async () => {
    const res = await createApp().request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'where is my cup' }] })
    })
    return res.text()
  }

  it('saves the finished turn', async () => {
    const saved = stubUpstreams(
      () => new Response(`${JSON.stringify({ message: { content: 'On your desk.' }, done: true })}\n`)
    )

    expect(await chat()).toContain('"type":"done"')

    await vi.waitFor(() =>
      expect(saved).toEqual([
        {
          platform: 'spatial-companion',
          messages: [
            { role: 'user', content: 'where is my cup', messageId: expect.any(String) },
            { role: 'assistant', content: 'On your desk.', messageId: expect.any(String) }
          ]
        }
      ])
    )
  })

  it('does not hold the reply open until the save is answered', async () => {
    let saveStarted = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.endsWith('/memory/turn')) {
          saveStarted = true
          return new Promise<Response>(() => {}) // CI-Server never answers
        }
        if (url.includes('/memory/')) return new Response('{"block":""}')
        return new Response(`${JSON.stringify({ message: { content: 'ok' }, done: true })}\n`)
      })
    )

    expect(await chat()).toContain('"type":"done"')
    expect(saveStarted).toBe(true)
  })

  it('does not save a turn whose generation failed', async () => {
    const saved = stubUpstreams(() => new Response('', { status: 500 }))

    expect(await chat()).toContain('"type":"error"')

    expect(saved).toEqual([])
  })
})

// A Hub writes APP_UPSTREAM itself (its Ollama or OpenAI choice), so memory cannot depend on it being `ci-server`.
describe('POST /api/chat with APP_UPSTREAM=ollama and APP_CISERVER_URL', () => {
  beforeEach(() => {
    __resetMemoryCache()
    vi.stubEnv('APP_UPSTREAM', 'ollama')
    vi.stubEnv('APP_OLLAMA_URL', 'http://ollama:11434')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  async function chatCalls(sessionId?: unknown) {
    const calls: { url: string; body?: Record<string, unknown> }[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
        if (url.includes('/memory/')) return new Response('{"block":""}')
        return new Response(`${JSON.stringify({ message: { content: 'ok' }, done: true })}\n`)
      })
    )
    const res = await createApp().request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'yes' }], sessionId })
    })
    expect(await res.text()).toContain('"type":"done"')
    return calls
  }

  it('saves the turn to Memory under the conversation id', async () => {
    vi.stubEnv('APP_CISERVER_URL', 'http://ci-memory:8642/api/')
    const calls = await chatCalls('0123456789abcdef')
    await vi.waitFor(() =>
      expect(calls.find((c) => c.url === 'http://ci-memory:8642/api/memory/turn')?.body).toMatchObject({
        sessionId: '0123456789abcdef'
      })
    )
  })

  it.each(['has spaces', 'x'.repeat(129), 42, ''])('does not pass on %j as a conversation id', async (sessionId) => {
    vi.stubEnv('APP_CISERVER_URL', 'http://ci-memory:8642/api')
    const calls = await chatCalls(sessionId)
    await vi.waitFor(() => expect(calls.some((c) => c.url.endsWith('/memory/turn'))).toBe(true))
    expect(calls.find((c) => c.url.endsWith('/memory/turn'))?.body).not.toHaveProperty('sessionId')
  })

  it('calls no memory route when APP_CISERVER_URL is empty, as a Hub leaves it unconnected', async () => {
    vi.stubEnv('APP_CISERVER_URL', '')
    const calls = await chatCalls('0123456789abcdef')
    expect(calls.map((c) => c.url)).toEqual(['http://ollama:11434/api/chat'])
  })
})

describe('GET /api/health with Companion Memory', () => {
  beforeEach(() => {
    vi.stubEnv('APP_OLLAMA_URL', 'http://ollama:11434')
    vi.stubEnv('APP_CISERVER_URL', 'http://ci-memory:8642/api')
    vi.stubEnv('APP_CI_SERVER_API_KEY', 'k')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  const health = async (memory: (url: string) => Response) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => (url.includes('ci-memory') ? memory(url) : new Response('{"models":[]}')))
    )
    const res = await createApp().request('/api/health')
    return (await res.json()) as { status: string; upstream: string; reachable: boolean; memory: object }
  }

  it('keeps chat reachable when Memory is not', async () => {
    const body = await health(() => new Response('', { status: 502 }))
    expect(body).toMatchObject({ status: 'degraded', upstream: 'ollama', reachable: true })
    expect(body.memory).toEqual({ configured: true, reachable: false, detail: 'Memory answered 502' })
  })

  it('reports Memory reachable once it answers and accepts the key', async () => {
    const body = await health((url) =>
      url.endsWith('/keys/check') ? new Response(null, { status: 204 }) : new Response('{"status":"ok"}')
    )
    expect(body.memory).toEqual({ configured: true, reachable: true, detail: 'Memory answered and accepted the key' })
  })
})

describe('GET /api/health', () => {
  it('reports the resolved upstream and default model', async () => {
    const app = createApp()
    const res = await app.request('/api/health')
    expect(res.status).toBe(200)
    const body = (await res.json()) as {
      status: 'ok' | 'degraded'
      upstream: string
      model: string
      reachable: boolean
      memory: { configured: boolean; reachable: boolean }
      tts: { reachable: boolean }
    }
    expect(['ok', 'degraded']).toContain(body.status)
    expect(body.upstream).toBe('ollama')
    expect(body.model).toBe('gemma3:1b')
    expect(body).toHaveProperty('reachable')
    expect(body.memory).toMatchObject({
      configured: false,
      reachable: false
    })
    expect(body.tts).toHaveProperty('reachable')
  })
})
