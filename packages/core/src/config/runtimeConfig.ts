import type { LLMConfig } from '../services/llm/config/llmConfig'
import type { STTConfig } from '../services/stt/sttConfig'
import type { TTSConfig } from '../services/tts/ttsConfig'

/**
 * Runtime configuration delivered to a *built* container without a rebuild.
 *
 * In production an nginx entrypoint writes `/config.json` from container env
 * (APP_OLLAMA_URL, APP_LLM_MODEL, APP_PROXY_URL, ...). The SPA fetches it once at
 * boot. A synchronous `window.__APP_CONFIG__` is also honored for embedding/tests.
 */
export interface RuntimeAppConfig {
  llm?: Partial<LLMConfig>
  /**
   * Voice settings. Carried at runtime rather than baked in by Vite so an
   * appliance can be pointed at its HeadTTS sidecar — and therefore switched
   * from inferred to phoneme-accurate lip-sync — without rebuilding the image.
   */
  tts?: Partial<TTSConfig>
  /** Speech input. `remote: true` uses the appliance's own Whisper. */
  stt?: Partial<STTConfig>
}

declare global {
  interface Window {
    __APP_CONFIG__?: RuntimeAppConfig
  }
}

let cached: RuntimeAppConfig | null = null

/**
 * Load runtime config. Never rejects: a missing/invalid/HTML response (e.g. the
 * dev server's index.html 404) resolves to `{}` so the app falls back to
 * build-time defaults. Guards on content-type so HTML is not parsed as JSON.
 */
export async function loadRuntimeConfig(url = '/config.json'): Promise<RuntimeAppConfig> {
  if (cached) return cached

  if (typeof window !== 'undefined' && window.__APP_CONFIG__) {
    cached = window.__APP_CONFIG__
    return cached
  }

  // The mobile store payload explicitly excludes config.json. A missing local
  // resource would otherwise require a WebKit bridge round trip before React mounts.
  if (import.meta.env.VITE_MOBILE_STORE_BUILD === 'true' && url === '/config.json' &&
      typeof location !== 'undefined' && location.protocol === 'capacitor:' && location.host === 'localhost') {
    cached = {}
    return cached
  }

  // A stalled config fetch (including its response body) must not block first paint.
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 3500)
  try {
    const res = await fetch(url, { cache: 'no-store', signal: controller.signal })
    const contentType = res.headers.get('content-type') ?? ''
    cached = ((res.ok && contentType.includes('json') && (await res.json())) || {}) as RuntimeAppConfig
  } catch {
    cached = {}
  } finally {
    clearTimeout(timeout)
  }
  return cached
}

/** Test hook — clears the module cache so a fresh load can be exercised. */
export function __resetRuntimeConfigCache(): void {
  cached = null
}
