import { afterEach, describe, expect, it, vi } from 'vitest'

import { __resetConsentForTests, requireConsent } from '../consent/remoteConsent'
import { appReportDestination, REPORT_NOTE_MAX, REPORT_REPLY_MAX, reportDestination, sendReport } from './reportReply'

type Shell = Window & { Capacitor?: unknown }

const destination = { url: 'https://box.example/api/report', host: 'box.example' }
const report = { reason: 'harmful', note: '  rude  ', reply: 'A reply.' } as const

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

afterEach(() => {
  delete (window as Shell).Capacitor
  __resetConsentForTests()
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

describe('appReportDestination', () => {
  it('is the address the build names, with its host', () => {
    expect(appReportDestination('https://reports.example/api/report')).toEqual({
      url: 'https://reports.example/api/report',
      host: 'reports.example',
      description: 'the report server for this app'
    })
  })

  it('is nowhere when the build names none, or names something that is not a web address', () => {
    for (const endpoint of ['', '   ', 'reports.example/api/report', 'ftp://reports.example/api/report']) {
      expect(appReportDestination(endpoint)).toBeNull()
    }
  })

  // The visionOS build is served from a server, so its report route can sit on the same origin.
  it('keeps the app’s own origin, which is a server in the visionOS build', () => {
    expect(appReportDestination(`${window.location.origin}/api/report`)).toEqual({
      url: `${window.location.origin}/api/report`,
      host: window.location.host,
      description: 'the report server for this app'
    })
  })
})

describe('the visionOS report', () => {
  const endpoint = appReportDestination('https://reports.example/api/report')!

  it('posts exactly the reason, the note and the reply to the address the build names', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({ received: true }))
    vi.stubGlobal('fetch', fetchMock)

    await sendReport(endpoint, { reason: 'privacy', note: '  my name is in it  ', reply: 'A reply.' })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://reports.example/api/report')
    expect(init).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } })
    expect(JSON.parse(String(init?.body))).toEqual({ reason: 'privacy', note: 'my name is in it', reply: 'A reply.' })
  })

  it('keeps the note and the reply within their limits', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({ received: true }))
    vi.stubGlobal('fetch', fetchMock)

    await sendReport(endpoint, {
      reason: 'other',
      note: 'n'.repeat(REPORT_NOTE_MAX + 50),
      reply: 'r'.repeat(REPORT_REPLY_MAX + 50)
    })

    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(body.note).toHaveLength(REPORT_NOTE_MAX)
    expect(body.reply).toHaveLength(REPORT_REPLY_MAX)
  })

  // The person was told which host gets the report, so a redirect to another one is refused.
  it('does not follow a redirect once consent applies', async () => {
    requireConsent()
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({ received: true }))
    vi.stubGlobal('fetch', fetchMock)

    await sendReport(endpoint, report)

    expect(fetchMock.mock.calls[0][1]?.redirect).toBe('error')
  })
})
