// Wav2ARKit outputs at 30 Hz. Only these lower-face channels belong to SPEECH.
// Eye contact, blinks, brow, nose and body remain with the existing producers.
const mouth = [
  'jawForward',
  'jawLeft',
  'jawOpen',
  'jawRight',
  'mouthClose',
  'mouthDimpleLeft',
  'mouthDimpleRight',
  'mouthFrownLeft',
  'mouthFrownRight',
  'mouthFunnel',
  'mouthLeft',
  'mouthLowerDownLeft',
  'mouthLowerDownRight',
  'mouthPressLeft',
  'mouthPressRight',
  'mouthPucker',
  'mouthRight',
  'mouthRollLower',
  'mouthRollUpper',
  'mouthShrugLower',
  'mouthShrugUpper',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthStretchLeft',
  'mouthStretchRight',
  'mouthUpperUpLeft',
  'mouthUpperUpRight'
] as const

type Weights = Record<string, number>
export type FaceMode = 'timed' | 'neural' | 'hybrid'

const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : 0)
const gains: Weights = { aa: 0.55, O: 0.59, U: 0.72, E: 0.62, I: 0.6, FF: 0.85, TH: 0.72, SS: 0.66 }

/** One output for the compositor. A, B and C are calibrated for June's dual rig. */
export function mixSpeech(
  mode: FaceMode,
  timed: Weights,
  frame: ArrayLike<number> | null,
  energy: number,
  blend = 1
) {
  const out: Weights = {}
  const level = Math.sqrt(clamp(energy))
  const useFrame = mode !== 'timed' && frame?.length === 52 ? clamp(blend) : 0
  const closure = clamp((timed['viseme:PP'] ?? 0) * 1.22) * (mode === 'neural' ? 1 - useFrame : 1)
  const active = level * (1 - closure)
  const ff = clamp(timed['viseme:FF'] ?? 0)
  let total = 0
  for (const [key, value] of Object.entries(timed)) {
    if (key.startsWith('viseme:') && key !== 'viseme:PP' && key !== 'viseme:sil') total += clamp(value)
  }
  // Preserve short consonants. Limit simultaneous vowel excursions during ramps.
  if (mode !== 'neural' || useFrame < 1) {
    const mix = mode === 'hybrid' ? 1 - 0.48 * useFrame : 1 - useFrame
    for (const [key, value] of Object.entries(timed)) {
      if (!key.startsWith('viseme:') || key === 'viseme:sil') continue
      const id = key.slice(7)
      const name = id === 'KK' ? 'kk' : id
      const amount = Math.pow(clamp(value), 0.8) / Math.max(1, total / 1.18)
      out['viseme:' + name] =
        id === 'PP'
          ? closure
          : clamp((gains[name] ?? 0.61) * amount * active * (mode === 'hybrid' && name === 'FF' ? 1 : mix))
    }
  }
  if (frame && useFrame > 0) {
    const strength = mode === 'hybrid' ? 0.72 * (1 - 0.8 * ff) : 1
    for (let i = 0; i < mouth.length; i++) {
      const key = mouth[i]
      // Calibrate the low jaw excursion separately. Avoid pulling the lower lip
      // twice as far on this head, or leaving a gap on a closed consonant.
      const gain =
        key === 'jawOpen'
          ? 2.9
          : key === 'mouthClose'
            ? 1.65
            : key === 'mouthPucker' || key === 'mouthFunnel'
              ? 1.85
              : key.startsWith('mouthLowerDown')
                ? 1.04
                : 1.25
      out[key] = clamp(frame[i + 22] * gain * active * strength * useFrame)
    }
  }
  return out
}

export class FaceTrack {
  private bytes?: Uint8Array
  private received = 0
  private readonly frame = new Float32Array(52)
  private first?: number
  readonly mode: FaceMode

  constructor(mode: FaceMode) {
    this.mode = mode
  }

  /** Failure, cancellation or late delivery never holds up PCM playback. */
  async load(id: string, duration: number, signal: AbortSignal) {
    if (
      this.mode === 'timed' ||
      signal.aborted ||
      !/^[0-9a-f]{32}$/.test(id) ||
      !(duration > 0 && duration <= 12)
    )
      return
    const expected = Math.ceil(duration * 30 - 1e-8) * 52
    try {
      const response = await fetch('/api/tts/face/' + id, {
        mode: 'same-origin',
        credentials: 'same-origin',
        cache: 'no-store',
        redirect: 'error',
        signal
      })
      if (
        !response.ok ||
        response.headers.get('content-type') !== 'application/octet-stream' ||
        Number(response.headers.get('content-length')) !== expected
      )
        return
      if (!response.body || signal.aborted) return
      const reader = response.body.getReader()
      const bytes = new Uint8Array(expected)
      let size = 0
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done || signal.aborted) break
          if (size + value.length > expected) {
            await reader.cancel()
            this.bytes = undefined
            return
          }
          bytes.set(value, size)
          size += value.length
          this.received = Math.floor(size / 52) * 52
          this.bytes = bytes
        }
        if (size !== expected || signal.aborted) this.bytes = undefined
      } finally {
        reader.releaseLock()
      }
    } catch {
      this.bytes = undefined
      // Optional provider. Timed speech remains usable.
    }
  }

  sample(seconds: number) {
    if (!this.bytes || !Number.isFinite(seconds) || seconds < 0) return null
    const t = seconds * 30
    const offset = Math.floor(t) * 52
    if (offset >= this.received) {
      this.first = undefined
      return null
    }
    this.first ??= seconds
    const next = Math.min(offset + 52, this.received - 52)
    const frac = t % 1
    for (let i = 22; i < 49; i++) {
      this.frame[i] = (this.bytes[offset + i] * (1 - frac) + this.bytes[next + i] * frac) / 255
    }
    return { weights: this.frame, blend: clamp((seconds - this.first) / 0.085) }
  }
}

export function faceMode(search: string, bay07 = false): FaceMode | undefined {
  const value = new URLSearchParams(search).get('face')
  if (value === null && bay07) return 'hybrid'
  return value === 'hybrid' || value === 'neural' || value === 'timed' ? value : undefined
}
