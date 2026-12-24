import { defaultLLMConfig, LLM_PROVIDERS, type LLMConfig } from '../services/llm/config/llmConfig'
import type { RuntimeAppConfig } from './runtimeConfig'
import {
  defaultTTSConfig,
  MOBILE_STORE_BUILD,
  TTS_MODES,
  type TTSConfig,
  type TTSConfigOverrides
} from '../services/tts/ttsConfig'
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

/** The settings stored under a key. Whatever is no set of settings, such as the word null, counts as none. */
function readStored<T extends object>(key: string): Partial<T> {
  try {
    const stored: unknown = JSON.parse(storage()?.getItem(key) ?? '{}')
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? (stored as Partial<T>) : {}
  } catch {
    return {}
  }
}

export const readLocalOverrides = () => readStored<LLMConfig>(LLM_OVERRIDES_KEY)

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
export const readTTSLocalOverrides = (): TTSConfigOverrides => readStored<TTSConfigOverrides>(TTS_OVERRIDES_KEY)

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
 * What the uppermost layer chooses, read as it was meant: these are typed by hand into the settings of a server, and
 * "Ollama" is ollama. A choice that does not exist counts as not made, and the console says so. The first one there
 * is stands in when no layer makes any.
 */
function firstKnown<T extends string>(setting: string, choices: readonly T[], layers: unknown[]): T {
  for (const typed of layers) {
    const name = String(typed ?? '').trim().toLowerCase()
    const known = choices.find((choice) => choice === name)
    if (known) return known
    if (name) console.warn(`[config] ${setting} "${typed}" is none of ${choices.join(', ')}`)
  }
  return choices[0]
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
    mode: firstKnown('tts.mode', TTS_MODES, [overrides.mode, runtimeTts.mode, defaultTTSConfig.mode]),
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
  const runtimeLlm = stripEmpty(runtime.llm ?? {})
  const providers = [overrides.llm_provider, runtimeLlm.llm_provider, defaultLLMConfig.llm_provider]
  return {
    ...defaultLLMConfig,
    ...runtimeLlm,
    ...stripEmpty(overrides),
    llm_provider: firstKnown('llm.llm_provider', LLM_PROVIDERS, providers)
  }
}
