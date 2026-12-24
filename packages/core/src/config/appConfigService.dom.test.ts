import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { defaultLLMConfig } from '../services/llm/config/llmConfig'
import {
  LLM_OVERRIDES_KEY,
  TTS_OVERRIDES_KEY,
  clearTTSLocalOverrides,
  clearLocalOverrides,
  readLocalOverrides,
  readTTSLocalOverrides,
  resolveLLMConfig,
  resolveTTSConfig,
  writeLocalOverrides,
  writeTTSLocalOverrides
} from './appConfigService'
import { defaultTTSConfig } from '../services/tts/ttsConfig'

beforeEach(() => {
  localStorage.clear()
})

describe('resolveLLMConfig precedence', () => {
  it('returns the build-time defaults when nothing else is set', () => {
    expect(resolveLLMConfig()).toEqual(defaultLLMConfig)
  })

  it('lets runtime config override the defaults', () => {
    const resolved = resolveLLMConfig({ llm: { ollama_url: 'http://runtime:11434' } })
    expect(resolved.ollama_url).toBe('http://runtime:11434')
  })

  it('lets localStorage overrides win over runtime config', () => {
    writeLocalOverrides({ ollama_model: 'phi3:3.8b' })
    const resolved = resolveLLMConfig({ llm: { ollama_model: 'gemma3:1b' } })
    expect(resolved.ollama_model).toBe('phi3:3.8b')
  })

  it('does not let an empty runtime value blank out a good default', () => {
    // default ollama_model is a non-empty string; an empty runtime value is ignored.
    const resolved = resolveLLMConfig({ llm: { ollama_model: '' } })
    expect(resolved.ollama_model).toBe(defaultLLMConfig.ollama_model)
  })

  // A provider nobody knows left the page blank for every visitor.
  it('reads a choice as it was meant, and passes over one that does not exist', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const server = { llm: { llm_provider: ' Ollama' as never }, tts: { mode: 'HeadTTS' as never } }
    expect(resolveLLMConfig(server).llm_provider).toBe('ollama')
    expect(resolveTTSConfig(server).mode).toBe('headtts')
    expect(warn).not.toHaveBeenCalled()

    expect(resolveLLMConfig(server, { llm_provider: 'anthropic' as never }).llm_provider).toBe('ollama')
    expect(resolveLLMConfig({ llm: { llm_provider: 'olama' as never } }).llm_provider).toBe('script')
    expect(resolveTTSConfig({ tts: { mode: 'elevenlabs' as never } }).mode).toBe('browser')
    expect(warn).toHaveBeenCalledTimes(3)
    warn.mockRestore()
  })
})

describe('local overrides storage', () => {
  it('merges successive writes rather than replacing', () => {
    writeLocalOverrides({ ollama_url: 'http://a' })
    writeLocalOverrides({ ollama_model: 'llama3.1:8b' })
    expect(readLocalOverrides()).toEqual({ ollama_url: 'http://a', ollama_model: 'llama3.1:8b' })
  })

  it('clears overrides on reset', () => {
    writeLocalOverrides({ ollama_url: 'http://a' })
    clearLocalOverrides()
    expect(readLocalOverrides()).toEqual({})
  })

  it.each(['{not json', 'null', '[1]', '"ollama"'])('falls back to {} on %s without throwing', (stored) => {
    localStorage.setItem(LLM_OVERRIDES_KEY, stored)
    localStorage.setItem(TTS_OVERRIDES_KEY, stored)
    expect(readLocalOverrides()).toEqual({})
    expect(readTTSLocalOverrides()).toEqual({})
  })
})

describe('speech engine preferences', () => {
  it('uses device voice choices over runtime defaults and preserves Pocket voice settings', () => {
    writeTTSLocalOverrides({ mode: 'browser', voice: 'com.apple.voice.samantha' })
    writeTTSLocalOverrides({ pocketTts: { voice: 'alba', serverUrl: 'https://tts.example.test' } })

    const resolved = resolveTTSConfig({ tts: { mode: 'remote', voice: 'server-default', pocketTts: { voice: 'marius' } } })
    expect(resolved.mode).toBe('browser')
    expect(resolved.voice).toBe('com.apple.voice.samantha')
    expect(resolved.pocketTts).toEqual({ ...defaultTTSConfig.pocketTts, voice: 'alba', serverUrl: 'https://tts.example.test' })
    expect(readTTSLocalOverrides()).toMatchObject({ mode: 'browser', voice: 'com.apple.voice.samantha' })
  })

  it('allows the explicit empty voice to restore the engine default and clears on reset', () => {
    writeTTSLocalOverrides({ mode: 'remote', voice: '' })
    expect(resolveTTSConfig({ tts: { mode: 'remote', voice: 'server-choice' } }).voice).toBe('')
    clearTTSLocalOverrides()
    expect(resolveTTSConfig({ tts: { mode: 'remote', voice: 'server-choice' } }).voice).toBe('server-choice')
    expect(localStorage.getItem(TTS_OVERRIDES_KEY)).toBeNull()
  })
})

describe('when storage cannot be used', () => {
  const denied = () => {
    throw new DOMException(
      "Failed to read the 'localStorage' property from 'Window': The document is sandboxed and lacks the 'allow-same-origin' flag.",
      'SecurityError'
    )
  }

  afterEach(() => {
    vi.restoreAllMocks()
  })

  // A sandboxed document, or a profile that blocks site data: reading `localStorage` itself throws.
  // `typeof localStorage` does not protect against that, and the app used to start from this call.
  it('resolves the defaults when reading localStorage itself throws', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(denied)

    expect(readLocalOverrides()).toEqual({})
    expect(resolveLLMConfig()).toEqual(defaultLLMConfig)
  })

  it('still returns the merged settings, and does not throw, when the write or the clear is refused', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied)
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(denied)

    expect(writeLocalOverrides({ ollama_model: 'phi3:3.8b' })).toEqual({ ollama_model: 'phi3:3.8b' })
    expect(() => clearLocalOverrides()).not.toThrow()
  })

  it('does not throw from a write or a clear when localStorage itself throws', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(denied)

    expect(writeLocalOverrides({ ollama_model: 'phi3:3.8b' })).toEqual({ ollama_model: 'phi3:3.8b' })
    expect(() => clearLocalOverrides()).not.toThrow()
  })
})
