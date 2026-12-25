import type { ResolvedConfig } from '../config.js'
import { generationKind } from './index.js'

const POOL = '/api/inference/pool'
const PROBE_LIMIT_MS = 1200
const QUIET_MS = 2000
const MAX_REPLY_BYTES = 4096

/** Derive only from the configured generation endpoint, never a browser field or a redirect. */
function identifyUrl(cfg: ResolvedConfig): string | undefined {
  const kind = generationKind(cfg)
  if (kind !== 'openai' && kind !== 'ollama') return
  if (kind === 'openai' && !cfg.openaiApiKey) return
  const base = kind === 'openai' ? cfg.openaiUrl : cfg.ollamaUrl
  const endpoint = new URL(base)
  if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || /[?#]/.test(base)) return
  if (endpoint.pathname !== (kind === 'openai' ? POOL + '/v1' : POOL)) return
  return endpoint.origin + POOL + '/identify'
}

/**
 * The Hub's public identify route returns a small protocol marker without
 * probing an engine. Drain it on the same global fetch pool as chat so the
 * runtime can reuse the TLS socket while the user's speech is transcribed.
 * One outstanding request per proxy, no background loop and no prompt data.
 */
export function createPoolPreconnector() {
  let busy = false
  let nextAt = 0
  return async (cfg: ResolvedConfig, signal: AbortSignal): Promise<void> => {
    if (process.env.APP_PRECONNECT_HUB_POOL !== 'true' || signal.aborted || busy || performance.now() < nextAt) return
    if (!Number.isSafeInteger(cfg.requestTimeoutMs) || cfg.requestTimeoutMs <= 0) return
    busy = true
    try {
      const url = identifyUrl(cfg)
      if (!url) return
      nextAt = performance.now() + QUIET_MS
      const deadline = AbortSignal.timeout(Math.min(cfg.requestTimeoutMs, PROBE_LIMIT_MS))
      const response = await fetch(url, {
        method: 'GET',
        credentials: 'omit',
        redirect: 'error',
        signal: AbortSignal.any([signal, deadline])
      })
      if (!response.body) return
      const reader = response.body.getReader()
      try {
        let remaining = MAX_REPLY_BYTES
        if (!response.ok || Number(response.headers.get('content-length')) > remaining) {
          await reader.cancel()
          return
        }
        while (true) {
          const { done, value } = await reader.read()
          if (done) return
          remaining -= value.byteLength
          if (remaining < 0) {
            await reader.cancel()
            return
          }
        }
      } finally {
        reader.releaseLock()
      }
    } catch {
      // Invalid configuration, cancellation or an unavailable Hub must never block speech.
    } finally {
      busy = false
    }
  }
}
