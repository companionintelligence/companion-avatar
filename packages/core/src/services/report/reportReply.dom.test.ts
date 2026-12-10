import { afterEach, describe, expect, it, vi } from 'vitest'

import { reportDestination, sendReport } from './reportReply'

type Shell = Window & { Capacitor?: unknown }

const destination = { url: 'https://box.example/api/report', host: 'box.example' }
const report = { reason: 'harmful', note: '  rude  ', reply: 'A reply.' } as const

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

afterEach(() => {
  delete (window as Shell).Capacitor
  vi.unstubAllGlobals()
})

describe('reportDestination', () => {
  it('is the report route beside the proxy’s chat route', () => {
    expect(reportDestination({ llm_provider: 'proxy', proxy_url: 'https://box.example/api/chat' })).toEqual(destination)
  })

  it('keeps a long path prefix before /api/chat', () => {
    const proxy_url = 'https://box.example/a/long/path/prefix/for/one/server/api/chat'
    expect(reportDestination({ llm_provider: 'proxy', proxy_url })).toEqual({
      url: 'https://box.example/a/long/path/prefix/for/one/server/api/report',
      host: 'box.example'
    })
  })

  it('is the web build’s own proxy when the chat path is bare', () => {
    expect(reportDestination({ llm_provider: 'proxy', proxy_url: '/api/chat' })).toEqual({
      url: '/api/report',
      host: window.location.host
    })
  })

  // In the apps a bare path is the app's own bundle: nothing there takes a report.
  it('is nowhere in the app until a server is set', () => {
    ;(window as Shell).Capacitor = { isNativePlatform: () => true }
    expect(reportDestination({ llm_provider: 'proxy', proxy_url: '/api/chat' })).toBeNull()
    expect(reportDestination({ llm_provider: 'proxy', proxy_url: 'https://box.example/api/chat' })).toEqual(destination)
  })

  it('is nowhere for the demo, an on-device model or Ollama used directly', () => {
    for (const llm_provider of ['script', 'mlc', 'ollama', 'openai'] as const) {
      expect(reportDestination({ llm_provider, proxy_url: 'https://box.example/api/chat' })).toBeNull()
    }
  })
})

describe('sendReport', () => {
  it('posts the reason, note and reply', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({ received: true }))
    vi.stubGlobal('fetch', fetchMock)

    await sendReport(destination, report)

    expect(fetchMock.mock.calls[0][0]).toBe(destination.url)
    expect(fetchMock.mock.calls[0][1]?.method).toBe('POST')
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({ reason: 'harmful', note: 'rude', reply: 'A reply.' })
  })

  it.each([
    ['an error status', () => new Response('no', { status: 502 })],
    ['a server without the report route', () => new Response('404 Not Found', { status: 404 })],
    ['a static host’s page in place of an answer', () => new Response('<!doctype html>', { status: 200 })],
    ['an answer that does not say it was received', () => json({ ok: true })]
  ])('fails on %s', async (_name, response) => {
    vi.stubGlobal('fetch', vi.fn(async () => response()))
    await expect(sendReport(destination, report)).rejects.toThrow()
  })
})
