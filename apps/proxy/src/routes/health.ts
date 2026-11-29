import { Hono } from 'hono'

import { resolveConfig } from '../config.js'
import { probeMemory } from '../upstreams/ciServer.js'
import { selectTtsUpstream } from '../upstreams/cosyvoice.js'
import { generationKind, selectGeneration } from '../upstreams/index.js'

export const healthRoutes = new Hono()

/**
 * GET /api/health — reports the resolved chat upstream, default model, a
 * reachability probe (surfaces host.docker.internal DNS/connectivity problems),
 * and nested `memory` and `tts` blocks for Companion Memory and the TTS upstream.
 *
 * `reachable` is the chat upstream alone: the companion answers without its memory, and the web app refuses to
 * chat when `reachable` is false.
 */
healthRoutes.get('/health', async (c) => {
  const cfg = resolveConfig()
  const adapter = selectGeneration(cfg)
  const ttsAdapter = selectTtsUpstream(cfg)
  const [probe, ttsProbe, memory] = await Promise.all([
    adapter.health(),
    ttsAdapter.health(),
    cfg.ciServerUrl ? probeMemory(cfg) : null
  ])
  const model = generationKind(cfg) === 'openai' ? cfg.openaiModel : cfg.ollamaModel

  return c.json({
    status: probe.ok && ttsProbe.ok && (memory?.ok ?? true) ? 'ok' : 'degraded',
    upstream: adapter.name,
    model,
    reachable: probe.ok,
    detail: probe.detail,
    memory: memory
      ? { configured: true, reachable: memory.ok, detail: memory.detail }
      : { configured: false, reachable: false, detail: 'APP_CISERVER_URL is not set' },
    tts: {
      upstream: ttsAdapter.name,
      model: cfg.ttsModel,
      // The voice asked for when the browser names none. Absent when the proxy asks for none and the upstream picks.
      voice: cfg.ttsVoice || ttsAdapter.defaultVoice,
      reachable: ttsProbe.ok,
      detail: ttsProbe.detail
    }
  })
})
