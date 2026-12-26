import type { Splats } from './gaussian'

export interface Expression {
  jaw: number
  blink: number
  smile: number
  /** Press, funnel, pucker, stretch, lower lip roll, gaze right, left, up and down. */
  extra?: Float32Array
  /** Contiguous xyz displacement fields. First three are jaw, blink and smile. */
  deltas?: Float32Array
}

/** The CPU depth calculation and GPU projection must move the same points. */
export function writeWeights(out: Float32Array, face?: Expression) {
  if (!out.length) return
  out[0] = face?.jaw ?? 0
  out[1] = face?.blink ?? 0
  out[2] = face?.smile ?? 0
  for (let i = 3; i < out.length; i++) out[i] = face?.extra?.[i - 3] ?? 0
}

/** Stable far-to-near order. Translation of the camera changes every depth by the same amount.
 * Sorting indices instead of whole splats keeps every attribute, including morphs, in source order. */
export function depthOrder({ count, centers }: Splats, deltas?: Float32Array) {
  const channels = deltas ? deltas.length / (3 * count) : 0
  if (deltas && channels !== 3 && channels !== 12) throw new Error('Expression data does not match this face.')
  const previous = new Float32Array(channels)
  const weights = new Float32Array(channels)
  const depths = new Float32Array(count)
  const bins = new Int32Array(16_384)
  const indices = new Float32Array(count)
  const span = count * 3
  let lastX = Infinity,
    lastY = Infinity,
    lastZ = Infinity
  function update(x: number, y: number, z: number, face?: Expression) {
    const unit = 1 / (Math.hypot(x, y, z) || 1)
    x *= unit
    y *= unit
    z *= unit
    writeWeights(weights, face)
    let change = 0
    for (let i = 0; i < channels; i++) change += Math.abs(previous[i] - weights[i])
    if (Math.abs(lastX - x) + Math.abs(lastY - y) + Math.abs(lastZ - z) < 0.003 && change < 0.05) return false
    lastX = x
    lastY = y
    lastZ = z
    previous.set(weights)

    for (let i = 0, k = 0; i < count; i++, k += 3) depths[i] = centers[k] * x + centers[k + 1] * y + centers[k + 2] * z
    // Most channels are idle on any given frame. Only sweep the nonzero ones.
    if (deltas)
      for (let channel = 0; channel < channels; channel++) {
        const weight = weights[channel]
        if (!weight) continue
        for (let i = 0, k = channel * span; i < count; i++, k += 3)
          depths[i] += (deltas[k] * x + deltas[k + 1] * y + deltas[k + 2] * z) * weight
      }
    let lo = Infinity,
      hi = -Infinity
    for (let i = 0; i < count; i++) {
      lo = Math.min(lo, depths[i])
      hi = Math.max(hi, depths[i])
    }
    const scale = (bins.length - 1) / (hi - lo || 1)
    bins.fill(0)
    for (let i = 0; i < count; i++) {
      const bin = Math.floor((depths[i] - lo) * scale)
      depths[i] = bin
      bins[bin]++
    }
    let total = 0
    for (let k = 0; k < bins.length; k++) {
      const n = bins[k]
      bins[k] = total
      total += n
    }
    for (let i = 0; i < count; i++) indices[bins[depths[i]]++] = i
    return true
  }
  return { indices, update }
}
