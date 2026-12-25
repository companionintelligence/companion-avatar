import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchConnectionHealth } from './connectionHealth'

type Shell = Window & { Capacitor?: unknown }

const inTheApp = () => {
  ;(window as Shell).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }
}

afterEach(() => {
  delete (window as Shell).Capacitor
  vi.unstubAllGlobals()
})

describe('Check connection in the apps', () => {
  // An app has no server of its own: a bare path reached its bundled files and failed with no hint.
  it('asks for a full address instead of checking a bare path', async () => {
    inTheApp()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchConnectionHealth('proxy', { url: '/api/chat' })).rejects.toThrow(
      'Enter your server’s chat address, such as https://example.com/api/chat'
    )
    expect(fetchMock).not.toHaveBeenCalled()
  })

  // A web view says only "Load failed" for a refused connection, a bad certificate and CORS alike.
  it('says which host could not be reached, and what the server must allow', async () => {
    inTheApp()
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Load failed')))

    const check = fetchConnectionHealth('proxy', { url: 'https://box.example/api/chat' })

    await expect(check).rejects.toThrow(/^Could not reach box\.example\./)
    await expect(check).rejects.toThrow(`add ${window.location.origin} to the proxy’s APP_ALLOWED_ORIGINS`)
  })

  it('leaves the web build checking its own server as before', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchConnectionHealth('proxy', { url: '/api/chat' })).rejects.toThrow('Failed to fetch')
    expect(fetchMock).toHaveBeenCalledWith('/api/health', expect.anything())
  })
})
