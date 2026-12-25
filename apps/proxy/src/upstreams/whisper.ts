import type { ResolvedConfig } from '../config.js'

/**
 * Whisper STT adapter — OpenAI-compatible `/v1/audio/transcriptions`.
 *
 * WHY THIS EXISTS
 * ---------------
 * Speech input was `webkitSpeechRecognition`: Chromium-only, and it streams the
 * user's microphone audio to Google. For a product whose entire premise is that
 * nothing leaves your network, that is the wrong default — and it means voice
 * input simply does not work in Firefox or in most XR browsers.
 *
 * The shape is deliberately OpenAI-compatible so one adapter covers
 * faster-whisper, whisper.cpp's server, speaches and vox-box without per-server
 * code.
 */

export interface SttRequest {
  /** Mono little-endian PCM. Existing clients send float32 by default. */
  audio: ArrayBuffer
  encoding?: 'f32le' | 's16le'
  sampleRate: number
  language?: string
}

export interface SttResult {
  text: string
}

export interface SttAdapter {
  readonly name: string
  transcribe(req: SttRequest, signal: AbortSignal): Promise<SttResult>
  health(): Promise<{ ok: boolean; detail?: string }>
}

// Preserve the submitted samples all the way to Whisper. No decode/re-encode at the proxy.
export function pcmToWav(pcm: ArrayBuffer, sampleRate: number, encoding: SttRequest['encoding'] = 'f32le'): Uint8Array<ArrayBuffer> {
  const width = encoding === 's16le' ? 2 : 4
  const dataBytes = pcm.byteLength
  if (dataBytes % width) throw new Error('Incomplete PCM sample')
  const buffer = new ArrayBuffer(44 + dataBytes)
  const out = new Uint8Array(buffer)
  const view = new DataView(buffer)

  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }

  ascii(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, width === 2 ? 1 : 3, true) // Signed PCM or IEEE float
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * width, true)
  view.setUint16(32, width, true)
  view.setUint16(34, width * 8, true)
  ascii(36, 'data')
  view.setUint32(40, dataBytes, true)

  out.set(new Uint8Array(pcm), 44)
  return out
}

function transcriptionForm(req: SttRequest, model: string): FormData {
  const wav = pcmToWav(req.audio, req.sampleRate, req.encoding)
  const form = new FormData()
  form.append('file', new Blob([wav], { type: 'audio/wav' }), 'speech.wav')
  form.append('model', model)
  if (req.language) form.append('language', req.language)
  return form
}

// Only the server entry point may prepare local ASR. Never exercise a hosted
// transcription account or use a previous visitor's audio to prime the model.
const localWhisper = new Set([
  'localhost', '127.0.0.1', '[::1]', 'host.docker.internal', 'whisper', 'faster-whisper', 'speaches', 'ci-whisper'
])

export async function warmLocalAsr(cfg: ResolvedConfig): Promise<void> {
  if (process.env.APP_WARM_LOCAL_ASR !== 'true') return
  try {
    const url = new URL(cfg.sttUrl)
    if (
      !['http:', 'https:'].includes(url.protocol) || !localWhisper.has(url.hostname) ||
      url.username || url.password || /[?#]/.test(cfg.sttUrl) ||
      !Number.isSafeInteger(cfg.requestTimeoutMs) || cfg.requestTimeoutMs <= 0
    ) return
    const silence = new Float32Array(8000)
    const response = await fetch(cfg.sttUrl + '/v1/audio/transcriptions', {
      method: 'POST',
      body: transcriptionForm({ audio: silence.buffer, sampleRate: 16000 }, cfg.sttModel),
      redirect: 'error',
      credentials: 'omit',
      signal: AbortSignal.timeout(Math.min(15000, cfg.requestTimeoutMs))
    })
    await response.body?.cancel()
  } catch {
    // This single attempt is optional. Normal recognition stays available.
  }
}

export function createWhisperAdapter(cfg: ResolvedConfig): SttAdapter {
  const base = cfg.sttUrl

  return {
    name: 'whisper',

    async transcribe(req: SttRequest, signal: AbortSignal): Promise<SttResult> {
      const form = transcriptionForm(req, cfg.sttModel)
      let res: Response
      try {
        res = await fetch(`${base}/v1/audio/transcriptions`, { method: 'POST', body: form, signal })
      } catch (err) {
        throw new Error(`whisper request failed: ${(err as Error).message}`)
      }
      if (!res.ok) throw new Error(`whisper responded ${res.status}`)

      const payload = (await res.json()) as { text?: string }
      return { text: typeof payload.text === 'string' ? payload.text.trim() : '' }
    },

    async health() {
      try {
        const res = await fetch(`${base}/v1/models`, { method: 'GET' })
        return { ok: res.ok, detail: `whisper ${res.status}` }
      } catch (err) {
        return { ok: false, detail: `whisper unreachable: ${(err as Error).message}` }
      }
    }
  }
}

export function selectSttUpstream(cfg: ResolvedConfig): SttAdapter {
  return createWhisperAdapter(cfg)
}
