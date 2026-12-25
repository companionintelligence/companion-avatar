import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { build, version } from '../../../../../release/candidate.json'
import { createXRDiagnostics } from './xrDiagnostics'

const dsn = 'https://0123456789abcdef0123456789abcdef@o1.ingest.us.sentry.io/42'
const gate = 'https://operator.example/api/config/telemetry'
const diagnostics = () => createXRDiagnostics(dsn, gate)!
const send = (type = 'error') => window.dispatchEvent(new Event(type))
const permission = (enabled: unknown) => ({ ok: true, json: async () => ({ enabled }) })
let stop: () => void
const fetchMock = vi.fn()

beforeEach(() => {
  stop = () => {}
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  stop()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('optional XR diagnostics', () => {
  it('stays silent before consent and after revocation', () => {
    const client = diagnostics()
    stop = client.start()
    send()
    expect(client.sharing()).toBe(false)
    expect(client.setSharing(true)).toBe(true)
    expect(createXRDiagnostics(dsn + '1', gate)?.sharing()).toBe(false)
    client.setSharing(false)
    send()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each([null, false, 'true', 1])('requires a positive operator check, rejecting %s', async (enabled) => {
    const client = diagnostics()
    stop = client.start()
    client.setSharing(true)
    fetchMock.mockResolvedValue(permission(enabled))
    send()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(gate, expect.objectContaining({ cache: 'no-store', redirect: 'error' }))
  })

  it('cancels an in-flight operator check even if the user opts back in', async () => {
    const client = diagnostics()
    stop = client.start()
    client.setSharing(true)
    fetchMock.mockResolvedValue(permission(true))
    send()
    client.setSharing(false)
    client.setSharing(true)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('drops raw data, enforces one attempt per code and checks permission again on the next category', async () => {
    const client = diagnostics()
    stop = client.start()
    client.setSharing(true)
    fetchMock
      .mockResolvedValueOnce(permission(true))
      .mockResolvedValueOnce({ status: 200, headers: new Headers() })
      .mockResolvedValueOnce(permission(false))
    window.dispatchEvent(new ErrorEvent('error', { message: 'private conversation', filename: 'secret-url' }))
    send()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toMatch(/^https:\/\/o1\.ingest\.us\.sentry\.io\/api\/42\/envelope\/\?/)
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error'
    })
    const event = JSON.parse(init.body.split('\n')[2])
    expect(event).toEqual({
      event_id: expect.stringMatching(/^[a-f0-9]{32}$/),
      platform: 'javascript',
      timestamp: expect.any(Number),
      level: 'error',
      release: `companion-avatar@${version}+${build}`,
      tags: { channel: 'web' },
      message: 'avatar.xr.runtime_error'
    })
    expect(init.body).not.toMatch(/private conversation|secret-url/)
    send('unhandledrejection')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock.mock.calls[2][0]).toBe(gate)
  })

  it('rejects sentinel values, offsite hosts and private keys', () => {
    for (const input of [
      '',
      dsn.replace('https', 'http'),
      dsn + '\n',
      dsn.replace('.io', '.io.example'),
      dsn.replace('@', ':secret@')
    ]) {
      expect(createXRDiagnostics(input, gate)).toBeNull()
    }
  })

  it.each([
    ['https://operator.example/', '', 'https://operator.example/api/config/telemetry'],
    ['', 'https://operator.example/edge/api/chat', 'https://operator.example/edge/api/config/telemetry']
  ])('uses the configured operator for each deployment', async (api, proxy, expected) => {
    vi.stubEnv('VITE_XR_SENTRY_DSN', dsn)
    vi.stubEnv('VITE_API_BASE', api)
    vi.stubEnv('VITE_XR_PROXY_URL', proxy)
    vi.stubEnv('VITE_MOBILE_STORE_BUILD', api ? 'true' : '')
    vi.resetModules()
    const client = (await import('./xrDiagnostics')).xrDiagnostics!
    stop = client.start()
    client.setSharing(true)
    fetchMock.mockResolvedValue(permission(false))
    send()
    expect(fetchMock).toHaveBeenCalledWith(expected, expect.objectContaining({ cache: 'no-store' }))
  })

  it('fails closed if local storage refuses to save revocation', () => {
    const client = diagnostics()
    stop = client.start()
    client.setSharing(true)
    const storage = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    try {
      expect(client.setSharing(false)).toBe(false)
      expect(client.sharing()).toBe(false)
      send()
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      storage.mockRestore()
    }
  })

  it('omits the setting from Capacitor builds with no operator address', async () => {
    vi.stubEnv('VITE_XR_SENTRY_DSN', dsn)
    vi.stubEnv('VITE_MOBILE_STORE_BUILD', 'true')
    vi.stubEnv('VITE_API_BASE', '')
    vi.resetModules()
    expect((await import('./xrDiagnostics')).xrDiagnostics).toBeNull()
  })
})

describe('packaged release consent', () => {
  it.each(['mobile', 'desktop', 'vision'])('isolates %s consent, blocks reports after rate limiting', async channel => {
    vi.stubEnv('VITE_XR_PACKAGE', channel)
    vi.stubEnv('VITE_XR_SENTRY_DSN', dsn)
    vi.stubEnv('VITE_API_BASE', '')
    vi.stubEnv('VITE_XR_PROXY_URL', '')
    vi.resetModules()
    const client = (await import('./xrDiagnostics')).xrDiagnostics!
    stop = client.start()
    fetchMock.mockResolvedValue({ status: 429, headers: new Headers() })
    send()
    expect(fetchMock).not.toHaveBeenCalled()
    client.setSharing(true)
    expect(diagnostics().sharing()).toBe(false)
    send()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body.split('\n')[2]).tags).toEqual({ channel })
    send('unhandledrejection')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it.each(['http://operator.example', 'https://person@operator.example', 'https://operator.example/?token=a'])(
    'does not fall back to direct sending when the operator address is invalid (%s)', async base => {
      vi.stubEnv('VITE_XR_PACKAGE', 'mobile')
      vi.stubEnv('VITE_XR_SENTRY_DSN', dsn)
      vi.stubEnv('VITE_API_BASE', base)
      vi.resetModules()
      expect((await import('./xrDiagnostics')).xrDiagnostics).toBeNull()
    }
  )
  it('retains the operator veto for a packaged client with an API base', async () => {
    vi.stubEnv('VITE_XR_PACKAGE', 'desktop')
    vi.stubEnv('VITE_XR_SENTRY_DSN', dsn)
    vi.stubEnv('VITE_API_BASE', 'https://operator.example')
    vi.resetModules()
    const client = (await import('./xrDiagnostics')).xrDiagnostics!
    stop = client.start()
    client.setSharing(true)
    fetchMock.mockResolvedValue(permission(false))
    send()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(gate)
  })
})
