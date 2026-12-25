/**
 * remoteStt.ts — transcribe an utterance through the appliance's own Whisper.
 *
 * `STTConfig.remote` has existed as a flag for a long time and never did
 * anything: the service only ever used `webkitSpeechRecognition`, which is
 * Chromium-only and streams the microphone to Google. Meanwhile the VAD already
 * captured each utterance's audio and threw it away. This joins the two ends.
 */

import { voiceRouteUrl } from '../../config/proxyRoute'
import { askToSend, consentApplies } from '../consent/remoteConsent'

function signed16(audio: ArrayBuffer): ArrayBuffer {
  const samples = new Float32Array(audio)
  const pcm = new DataView(new ArrayBuffer(samples.length * 2))
  for (let i = 0; i < samples.length; i++) {
    const sample = Number.isFinite(samples[i]) ? samples[i] : 0
    pcm.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(sample * 32768))), true)
  }
  return pcm.buffer
}

export interface RemoteSttResult {
  text: string
  ok: boolean
  error?: string
}

/**
 * POST raw float PCM to the BFF (the proxy Settings names, or this build's own).
 * Raw bytes rather than multipart: the caller has a plain ArrayBuffer, so building
 * a multipart body in the browser for the proxy to unpick again buys nothing.
 */
export async function transcribeRemote(
  audio: ArrayBuffer,
  sampleRate: number,
  options: { language?: string; signal?: AbortSignal; url?: string; pcm16?: boolean } = {}
): Promise<RemoteSttResult> {
  const params = new URLSearchParams({ sampleRate: String(Math.round(sampleRate)) })
  if (options.language) params.set('language', options.language)

  try {
    const url = options.url ?? voiceRouteUrl('/api/stt')
    // In the apps no audio is sent until the person has allowed it (remoteConsent.ts).
    if (consentApplies() && !(await askToSend(url, 'audio', options.signal))) {
      return { ok: false, text: '', error: 'Sharing your voice with this server is not allowed' }
    }
    if (options.signal?.aborted) return { ok: false, text: '', error: 'cancelled' }
    // A server typed into Settings may only understand the original float format.
    // Never retry a microphone upload to probe capabilities.
    const compact = options.pcm16 === true && url === '/api/stt'
    if (compact) params.set('encoding', 's16le')
    const response = await fetch(`${url}?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: compact ? signed16(audio) : audio,
      signal: options.signal,
      ...(consentApplies() && { redirect: 'error' as const })
    })
    if (!response.ok) {
      return { ok: false, text: '', error: `STT responded ${response.status}` }
    }
    const payload = (await response.json()) as { text?: string }
    return { ok: true, text: (payload.text ?? '').trim() }
  } catch (err) {
    return { ok: false, text: '', error: (err as Error).message }
  }
}
