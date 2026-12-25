import { startMotion } from './faceMotion.js'
import type { TtsTimedAudio } from '../upstreams/headtts.js'

export const TIMED_PCM = 'audio/vnd.ci.timed-pcm'
const HEADER_BYTES = 44
const MAX_SECONDS = 120
const MAX_RATE = 48000
const MAX_BASE64 = 4 * Math.ceil((HEADER_BYTES + MAX_SECONDS * MAX_RATE * 2) / 3)

// Binary is an explicit opt-in. Browser defaults (*/*) and legacy clients expect JSON.
function pcmPreference(accept: string) {
  let motion = false
  let pcm = 0
  let json = 0
  for (const item of accept.toLowerCase().split(',')) {
    const [type, ...params] = item.split(';').map(value => value.trim())
    const weight = params.find(p => p.startsWith('q='))
    const q = weight === undefined ? 1 : Number(weight.slice(2))
    if (!(q > 0 && q <= 1)) continue
    if (type === TIMED_PCM && q >= pcm) {
      motion = params.includes('face=arkit52-v1') || (q === pcm && motion)
      pcm = q
    }
    if (type === 'application/json') json = Math.max(json, q)
  }
  return { enabled: pcm > 0 && pcm >= json, motion }
}

// The web player requires complete cues. If an older sidecar omits one
// timing column, preserve its audio via the existing JSON playback path.
function completeTrack(items?: string[], starts?: number[], lengths?: number[]): boolean {
  if (!items) return starts === undefined && lengths === undefined
  return [starts, lengths].every(values =>
    values?.length === items.length && values.every(value => Number.isFinite(value) && value >= 0)
  )
}

// Only trim the overlap between a labelled pause and verified near-zero PCM.
// Keep 25 ms of lead-in for quiet initial consonants. Never touch the JSON path.
function speechLead(wav: Buffer, rate: number, track: TtsTimedAudio['timings']) {
  const { visemes, vtimes, vdurations, wtimes } = track
  const original = { skip: 0, timings: track }
  if (
    process.env.APP_TRIM_TIMED_SILENCE !== 'true' ||
    visemes?.[0] !== 'sil' || visemes.length < 2 || !vtimes || !vdurations || !wtimes ||
    vtimes[0] !== 0 || vdurations[0] < 50 ||
    vtimes.some((at, i) => i > 0 && at < vdurations[0]) ||
    wtimes.some(at => at < vdurations[0])
  ) return original

  const limit = Math.floor(rate * Math.min(300, vdurations[0]) / 1000)
  if (HEADER_BYTES + limit * 2 >= wav.length) return original
  let quiet = 0
  while (quiet < limit && Math.abs(wav.readInt16LE(HEADER_BYTES + quiet * 2)) <= 4) quiet++
  const keep = Math.ceil(rate * 0.025)
  const skip = quiet - keep
  if (skip < keep) return original
  const elapsed = skip * 1000 / rate
  return {
    skip,
    timings: {
      ...track,
      wtimes: wtimes.map(at => at - elapsed),
      vtimes: vtimes.map((at, i) => i === 0 ? 0 : at - elapsed),
      vdurations: [vdurations[0] - elapsed, ...vdurations.slice(1)]
    }
  }
}

/**
 * The sidecar returns a complete utterance. Send its timings as one UTF-8 line
 * and expose the original sample bytes directly, without another base64 hop.
 * Unknown WAV layouts stay on the browser's existing decodeAudioData path.
 */
export function timedPcmStream(result: TtsTimedAudio, accept = ''): ReadableStream<Uint8Array> | null {
  const preference = pcmPreference(accept)
  if (!preference.enabled || result.contentType !== 'audio/wav') return null
  const { words, wtimes, wdurations, visemes, vtimes, vdurations } = result.timings
  if (!completeTrack(words, wtimes, wdurations) || !completeTrack(visemes, vtimes, vdurations)) return null
  const encoded = result.audioBase64
  if (encoded.length > MAX_BASE64 || encoded.length % 4 !== 0 || /[^A-Za-z0-9+/=]/.test(encoded)) return null
  const wav = Buffer.from(encoded, 'base64')
  if (wav.length <= HEADER_BYTES || wav.length !== Buffer.byteLength(encoded, 'base64')) return null
  const rate = wav.readUInt32LE(24)
  const dataBytes = wav.length - HEADER_BYTES
  const frames = dataBytes / 2
  if (
    wav.toString('latin1', 0, 4) !== 'RIFF' || wav.readUInt32LE(4) !== wav.length - 8 ||
    wav.toString('latin1', 8, 16) !== 'WAVEfmt ' || wav.readUInt32LE(16) !== 16 ||
    wav.readUInt16LE(20) !== 1 || wav.readUInt16LE(22) !== 1 ||
    rate < 8000 || rate > MAX_RATE || wav.readUInt32LE(28) !== rate * 2 ||
    wav.readUInt16LE(32) !== 2 || wav.readUInt16LE(34) !== 16 ||
    wav.toString('latin1', 36, 40) !== 'data' || wav.readUInt32LE(40) !== dataBytes ||
    !Number.isInteger(frames) || frames > rate * MAX_SECONDS
  ) return null

  const { skip, timings } = speechLead(wav, rate, result.timings)
  const pcm = wav.subarray(HEADER_BYTES + skip * 2)
  // Never pass through capabilities supplied by an upstream voice model.
  const meta = { rate, frames: frames - skip, timings: { ...timings, faceId: undefined as string | undefined } }
  let header = Buffer.from(JSON.stringify(meta) + '\n')
  if (header.length + 48 <= 64 * 1024 && preference.motion) {
    try {
      meta.timings.faceId = startMotion(pcm, rate)
      if (meta.timings.faceId) header = Buffer.from(JSON.stringify(meta) + '\n')
    } catch {
      // Local worker configuration must not prevent the response from being spoken.
    }
  }
  if (header.length > 64 * 1024) return null
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(header)
      controller.enqueue(pcm)
      controller.close()
    }
  })
}
