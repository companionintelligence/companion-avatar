import { afterEach, describe, expect, it, vi } from 'vitest'
import { inBay07 } from '../services/llm/config/bay07'
import { reportDestination, sendReport } from '../services/report/reportReply'
import { __resetRuntimeConfigCache, loadRuntimeConfig } from './runtimeConfig'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  window.history.replaceState({}, '', '/')
  window.localStorage.clear()
  __resetRuntimeConfigCache()
})

describe('Store startup', () => {
  it('opens June for fresh installations, preserves selections and respects explicit links', () => {
    vi.stubEnv('VITE_JUNE_STORE', 'true')
    expect(inBay07()).toBe(true)
    window.localStorage.setItem('ci_avatar_selected_model', '/assets/avatars/saved.glb')
    expect(inBay07()).toBe(false)
    window.history.replaceState({}, '', '/?env=retrofutura')
    expect(inBay07()).toBe(true)
    window.localStorage.clear()
    for (const env of ['none', 'datacenter-1970s']) {
      window.history.replaceState({}, '', '/?env=' + env)
      expect(inBay07()).toBe(false)
    }
  })

  it('keeps regular web defaults, with a tour on native mobile and desktop', () => {
    vi.stubEnv('VITE_JUNE_STORE', 'false')
    expect(inBay07()).toBe(false)
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true })
    expect(inBay07()).toBe(true)
    vi.stubGlobal('Capacitor', undefined)
    vi.stubGlobal('__TAURI_INTERNALS__', {})
    expect(inBay07()).toBe(true)
  })

  it('skips a missing config file only for the bundled iOS store app', async () => {
    vi.stubEnv('VITE_MOBILE_STORE_BUILD', 'true')
    vi.stubGlobal('location', new URL('capacitor://localhost/'))
    const config = { llm: { proxy_url: '/api' } }
    const fetch = vi.fn(async () => Response.json(config))
    vi.stubGlobal('fetch', fetch)
    expect(await loadRuntimeConfig()).toEqual({})
    expect(fetch).not.toHaveBeenCalled()

    __resetRuntimeConfigCache()
    expect(await loadRuntimeConfig('/custom.json')).toEqual(config)
    __resetRuntimeConfigCache()
    vi.stubGlobal('location', new URL('https://localhost/'))
    expect(await loadRuntimeConfig()).toEqual(config)
    __resetRuntimeConfigCache()
    vi.stubGlobal('location', new URL('capacitor://localhost/'))
    vi.stubEnv('VITE_MOBILE_STORE_BUILD', 'false')
    expect(await loadRuntimeConfig()).toEqual(config)
    expect(fetch).toHaveBeenCalledTimes(3)
  })

  it('continues in demo mode after a stalled config request', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')))
    })))
    // Other modules may set timers meanwhile, as the walk does to compile its patterns, so only this one counts.
    const [set, cleared] = [vi.spyOn(globalThis, 'setTimeout'), vi.spyOn(globalThis, 'clearTimeout')]
    const load = loadRuntimeConfig()
    await vi.advanceTimersByTimeAsync(3500)
    expect(await load).toEqual({})
    expect(cleared).toHaveBeenCalledWith(set.mock.results[0].value)
  })

  it('honors the server when it responds promptly', async () => {
    const config = { llm: { llm_provider: 'proxy' } }
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(config)))
    expect(await loadRuntimeConfig()).toEqual(config)
  })

  it('takes a server that answers null for one that has nothing to say', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(null)))
    expect(await loadRuntimeConfig()).toEqual({})
  })
})

describe('Developer report delivery', () => {
  it('pins the recipient even in a scripted session and rejects redirects', async () => {
    const url = 'https://feedback.example/api/report'
    vi.stubEnv('VITE_REPORT_ENDPOINT', url)
    const destination = reportDestination({ llm_provider: 'proxy', proxy_url: 'https://another.example' })
    expect(destination?.url).toBe(url)
    expect(reportDestination({ llm_provider: 'script' })).toEqual(destination)
    const post = vi.fn(async () => Response.json({ received: true }))
    vi.stubGlobal('fetch', post)
    await sendReport(destination!, { reason: 'other', note: '', reply: 'test' })
    expect(post).toHaveBeenCalledWith(url, expect.objectContaining({ redirect: 'error' }))
  })

  it.each(['http://host/', 'https://user@host/', 'https://host/?key=test', 'bad-url'])(
    'never falls through to a personal Hub on invalid deployment config %s', (endpoint) => {
      vi.stubEnv('VITE_REPORT_ENDPOINT', endpoint)
      expect(reportDestination({ llm_provider: 'proxy', proxy_url: 'https://personal.example' })).toBeNull()
    }
  )
})
