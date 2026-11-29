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
            { role: 'user', content: 'where is my cup' },
            { role: 'assistant', content: 'On your desk.' }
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
