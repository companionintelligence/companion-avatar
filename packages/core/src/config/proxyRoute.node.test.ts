import { afterEach, describe, expect, it, vi } from 'vitest'

import { defaultLLMConfig } from '../services/llm/config/llmConfig'
import { proxyRouteUrl, voiceRouteUrl } from './proxyRoute'
import { LLMSettingsState } from './settingsStore'

afterEach(() => {
  LLMSettingsState.set(defaultLLMConfig)
  vi.unstubAllEnvs()
})

describe('proxyRouteUrl', () => {
  it.each([
    ['https://hub.example/api/chat', 'https://hub.example/api/tts'],
    ['  https://hub.example/api/chat/  ', 'https://hub.example/api/tts'],
    // A proxy mounted under a path keeps it.
    ['https://hub.example/avatar/api/chat', 'https://hub.example/avatar/api/tts'],
    ['https://hub.example/a/long/path/prefix/for/one/server/api/chat/', 'https://hub.example/a/long/path/prefix/for/one/server/api/tts'],
    ['http://192.168.1.20:8787/api/chat', 'http://192.168.1.20:8787/api/tts'],
    // An absolute URL with another path: the route sits on its origin.
    ['https://hub.example', 'https://hub.example/api/tts'],
    ['https://hub.example/chat', 'https://hub.example/api/tts'],
    // A relative chat route is this page's own server.
    ['/api/chat', '/api/tts'],
    ['/avatar/api/chat', '/avatar/api/tts']
  ])('puts the route beside %s', (chatUrl, expected) => {
    expect(proxyRouteUrl('/api/tts', chatUrl)).toBe(expected)
  })

  it.each(['', '   ', undefined])('falls back to the build proxy for %o', (chatUrl) => {
    vi.stubEnv('VITE_API_BASE', 'https://build.example')
    expect(proxyRouteUrl('/api/stt', chatUrl)).toBe('https://build.example/api/stt')
  })
})

describe('voiceRouteUrl', () => {
  it('follows the proxy typed in Settings', () => {
    vi.stubEnv('VITE_API_BASE', 'https://build.example')
    LLMSettingsState.set({ ...defaultLLMConfig, llm_provider: 'proxy', proxy_url: 'https://typed.example/api/chat' })
    expect(voiceRouteUrl('/api/tts')).toBe('https://typed.example/api/tts')
    expect(voiceRouteUrl('/api/tts/timed')).toBe('https://typed.example/api/tts/timed')
    expect(voiceRouteUrl('/api/stt')).toBe('https://typed.example/api/stt')
    expect(voiceRouteUrl('/api/talk/token')).toBe('https://typed.example/api/talk/token')
  })

  it('applies a later change to the next request', () => {
    LLMSettingsState.set({ ...defaultLLMConfig, llm_provider: 'proxy', proxy_url: 'https://first.example/api/chat' })
    expect(voiceRouteUrl('/api/stt')).toBe('https://first.example/api/stt')
    LLMSettingsState.set({ ...defaultLLMConfig, llm_provider: 'proxy', proxy_url: 'https://second.example/api/chat' })
    expect(voiceRouteUrl('/api/stt')).toBe('https://second.example/api/stt')
  })

  it.each(['script', 'ollama', 'openai', 'mlc'] as const)(
    'keeps the build proxy for the %s provider, even with a proxy URL left in the settings',
    (provider) => {
      vi.stubEnv('VITE_API_BASE', 'https://build.example')
      LLMSettingsState.set({ ...defaultLLMConfig, llm_provider: provider, proxy_url: 'https://typed.example/api/chat' })
      expect(voiceRouteUrl('/api/tts')).toBe('https://build.example/api/tts')
    }
  )

  it('stays same-origin on the web build with nothing typed', () => {
    vi.stubEnv('VITE_API_BASE', '')
    LLMSettingsState.set({ ...defaultLLMConfig, llm_provider: 'proxy', proxy_url: '/api/chat' })
    expect(voiceRouteUrl('/api/tts')).toBe('/api/tts')
  })
})
