import { Hono } from 'hono'

import { resolveConfig } from '../config.js'
import { createPoolPreconnector } from '../upstreams/poolPreconnect.js'
import { selectSttUpstream } from '../upstreams/whisper.js'

export const sttRoutes = new Hono()
const preconnectPool = createPoolPreconnector()

/**
 * POST /api/stt — transcribe an utterance locally.
 *
 * Body is mono float32 PCM by default, or signed 16-bit PCM when explicitly
 * tagged encoding=s16le. Both are little-endian. Raw bytes rather
 * than multipart because the client has a plain ArrayBuffer and the appliance is
 * same-origin — building a multipart body in the browser to have the proxy take
 * it apart again buys nothing.
 *
 * This is what makes voice input work in Firefox and XR browsers, and stops the
 * microphone being streamed to Google by `webkitSpeechRecognition`.
 */
sttRoutes.post('/stt', async (c) => {
  const sampleRate = Number(c.req.query('sampleRate') ?? '16000')
  if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 192000) {
    return c.json({ error: 'sampleRate query parameter is required and must be plausible' }, 400)
  }

  const encoding = c.req.query('encoding') ?? 'f32le'
  if (encoding !== 'f32le' && encoding !== 's16le') return c.json({ error: 'unsupported PCM encoding' }, 400)
  const width = encoding === 's16le' ? 2 : 4
  const cfg = resolveConfig()
  const signal = c.req.raw.signal
  // When the transport supplies a plausible sample count, overlap the upload
  // with the credential-free Hub handshake. Chunked requests wait for validation.
  const declared = Number(c.req.header('Content-Length'))
  const early = Boolean(c.req.raw.body) && Number.isSafeInteger(declared) && declared >= width && declared % width === 0
  if (early) void preconnectPool(cfg, signal)

  const audio = await c.req.arrayBuffer()
  if (!audio.byteLength || audio.byteLength % width) return c.json({ error: 'complete audio samples are required' }, 400)
  if (signal.aborted) return c.json({ error: 'cancelled' }, 408)
  if (!early) void preconnectPool(cfg, signal)
  const adapter = selectSttUpstream(cfg)
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), cfg.requestTimeoutMs)
  const abort = () => controller.abort()
  signal.addEventListener('abort', abort, { once: true })

  try {
    const result = await adapter.transcribe(
      { audio, sampleRate, encoding, language: c.req.query('language') },
      controller.signal
    )
    return c.json({ text: result.text, upstream: adapter.name })
  } catch (err) {
    return c.json({ error: (err as Error).message ?? String(err) }, 502)
  } finally {
    clearTimeout(timeout)
    signal.removeEventListener('abort', abort)
  }
})
