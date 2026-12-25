import { defaultLLMConfig, type LLMConfig } from '../services/llm/config/llmConfig'
import type { RuntimeAppConfig } from './runtimeConfig'
import { defaultTTSConfig, MOBILE_STORE_BUILD, type TTSConfig, type TTSConfigOverrides } from '../services/tts/ttsConfig'
import { defaultSTTConfig, type STTConfig } from '../services/stt/sttConfig'

/**
 * Resolves the effective LLM config by layering three sources, highest wins:
 *
 *   localStorage user overrides  >  runtime /config.json  >  build-time defaults
 *
 * Empty/undefined values are stripped from the runtime and override layers so a
 * blank field can never clobber a good default.
 */

export const LLM_OVERRIDES_KEY = 'ci_avatar_llm_overrides'
export const TTS_OVERRIDES_KEY = 'ci_avatar_tts_overrides'

function stripEmpty<T extends object>(obj: T): Partial<T> {
  const out: Partial<T> = {}
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined && value !== null && value !== '') {
      ;(out as Record<string, unknown>)[key] = value
    }
  }
  return out
}

/**
 * The browser's storage, or nothing when there is none or it cannot be reached: in a document
 * sandboxed without allow-same-origin, or with site data blocked, merely reading `localStorage`
 * throws a SecurityError, and `typeof localStorage` does not protect against that.
 */
function storage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}

export function readLocalOverrides(): Partial<LLMConfig> {
  try {
    return JSON.parse(storage()?.getItem(LLM_OVERRIDES_KEY) ?? '{}') as Partial<LLMConfig>
  } catch {
    return {}
  }
}

export function writeLocalOverrides(patch: Partial<LLMConfig>): Partial<LLMConfig> {
  const next = { ...readLocalOverrides(), ...stripEmpty(patch) }
  try {
    storage()?.setItem(LLM_OVERRIDES_KEY, JSON.stringify(next))
  } catch {
    // Full quota or blocked storage: the settings still apply for this visit.
  }
  return next
}

export function clearLocalOverrides(): void {
  try {
    storage()?.removeItem(LLM_OVERRIDES_KEY)
  } catch {
    // Nothing could have been stored, so there is nothing to clear.
  }
}

/** Local speech-engine choices; these stay on this device and override runtime defaults. */
export function readTTSLocalOverrides(): TTSConfigOverrides {
  try {
    return JSON.parse(storage()?.getItem(TTS_OVERRIDES_KEY) ?? '{}') as TTSConfigOverrides
  } catch {
    return {}
  }
}

export function writeTTSLocalOverrides(patch: TTSConfigOverrides): TTSConfigOverrides {
  const current = readTTSLocalOverrides()
  const next: TTSConfigOverrides = {
    ...current,
    ...patch,
    ...(current.pocketTts || patch.pocketTts
      ? { pocketTts: { ...current.pocketTts, ...patch.pocketTts } }
      : {})
  }
  try {
    storage()?.setItem(TTS_OVERRIDES_KEY, JSON.stringify(next))
  } catch {
    // Speech settings still apply for this visit when browser storage is unavailable.
  }
  return next
}

export function clearTTSLocalOverrides(): void {
  try {
    storage()?.removeItem(TTS_OVERRIDES_KEY)
  } catch {
    // Nothing could be stored, so there is nothing to remove.
  }
}

/**
 * Voice config, resolved with the same precedence as the LLM config:
 * build-time defaults < container runtime config < local user overrides.
 */
export function resolveTTSConfig(
  runtime: RuntimeAppConfig = {},
  overrides: TTSConfigOverrides = readTTSLocalOverrides()
): TTSConfig {
  const runtimeTts = stripEmpty(runtime.tts ?? {})
  const runtimePocket: Partial<NonNullable<TTSConfig['pocketTts']>> = stripEmpty(
    runtime.tts?.pocketTts ?? {}
  )
  const resolved: TTSConfig = {
    ...defaultTTSConfig,
    ...runtimeTts,
    ...overrides,
    pocketTts: {
      serverUrl:
        overrides.pocketTts?.serverUrl ??
        runtimePocket.serverUrl ??
        defaultTTSConfig.pocketTts?.serverUrl ??
        'http://localhost:8000',
      voice:
        overrides.pocketTts?.voice ??
        runtimePocket.voice ??
        defaultTTSConfig.pocketTts?.voice ??
        'marius'
    }
  }
  // A saved or server-provided mode must not re-enable code the mobile store build omits.
  return MOBILE_STORE_BUILD && resolved.mode === 'local'
    ? { ...resolved, mode: 'browser', voice: '' }
    : resolved
}

/** Speech-input config, resolved like the others. */
export function resolveSTTConfig(runtime: RuntimeAppConfig = {}): STTConfig {
  return { ...defaultSTTConfig, ...stripEmpty(runtime.stt ?? {}) }
}

export function resolveLLMConfig(
  runtime: RuntimeAppConfig = {},
  overrides: Partial<LLMConfig> = readLocalOverrides()
): LLMConfig {
  return {
    ...defaultLLMConfig,
    ...stripEmpty(runtime.llm ?? {}),
    ...stripEmpty(overrides)
  }
}
