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
 * blank field can never clobber a good default. Nor can a value of another kind.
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

const isSet = (value: unknown): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * The settings of a layer that are of the kind their default is, if they have one. They are typed by hand too, and
 * one number where a text belongs stopped the whole page. The console names what is passed over, but not its value,
 * which may be a key. A number may stand in quotes. A switch may say anything: a "yes" that did not count would send
 * speech to the maker of the browser, and not to the server it was meant for.
 */
function usable<T extends object>(where: string, layer: unknown, defaults: T): Partial<T> {
  const kept: Record<string, unknown> = {}
  if (!isSet(layer)) return {}
  for (const [key, typed] of Object.entries(layer)) {
    const standard: unknown = defaults[key as keyof T]
    const kind = typeof standard
    let value: unknown = typed
    if (kind === 'number') value = parseFloat(typed)
    if (isSet(standard)) value = isSet(typed) ? usable(`${where}.${key}`, typed, standard) : undefined
    if (kind === 'undefined' || kind === 'boolean' || (typeof value === kind && !Number.isNaN(value)))
      kept[key] = value
    else if (typed !== null && typed !== undefined)
      console.warn(`[config] ${where}.${key} is no ${kind} and is passed over`)
  }
  return kept as Partial<T>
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
function readStored<T extends object>(key: string, defaults: T): Partial<T> {
  try {
    return usable(key, JSON.parse(storage()?.getItem(key) ?? '{}'), defaults)
  } catch {
    return {}
  }
}

export const readLocalOverrides = () => readStored(LLM_OVERRIDES_KEY, defaultLLMConfig)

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
export const readTTSLocalOverrides = (): TTSConfigOverrides => readStored(TTS_OVERRIDES_KEY, defaultTTSConfig)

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
  const runtimeTts = stripEmpty(usable('tts', runtime.tts, defaultTTSConfig))
  const runtimePocket: Partial<NonNullable<TTSConfig['pocketTts']>> = stripEmpty(runtimeTts.pocketTts ?? {})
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
  return { ...defaultSTTConfig, ...stripEmpty(usable('stt', runtime.stt, defaultSTTConfig)) }
}

export function resolveLLMConfig(
  runtime: RuntimeAppConfig = {},
  overrides: Partial<LLMConfig> = readLocalOverrides()
): LLMConfig {
  const runtimeLlm = stripEmpty(usable('llm', runtime.llm, defaultLLMConfig))
  const providers = [overrides.llm_provider, runtimeLlm.llm_provider, defaultLLMConfig.llm_provider]
  return {
    ...defaultLLMConfig,
    ...runtimeLlm,
    ...stripEmpty(overrides),
    llm_provider: firstKnown('llm.llm_provider', LLM_PROVIDERS, providers)
  }
}
