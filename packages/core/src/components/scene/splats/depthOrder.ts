import type { Splats } from './gaussian'

export interface Expression {
  jaw: number
  blink: number
  smile: number
  /** Three contiguous xyz displacement fields in the order jaw, blink, smile. */
  deltas?: Float32Array
}

/** Stable far-to-near order. Translation of the camera changes every depth by the same amount.
 * Sorting indices instead of whole splats keeps every attribute, including morphs, in source order. */
export function depthOrder({ count, centers }: Splats, deltas?: Float32Array) {
  if (deltas && deltas.length !== count * 9) throw new Error('Expression data does not match this face.')
  const depths = new Float32Array(count)
  const bins = new Int32Array(16_384)
  const indices = new Float32Array(count)
  const span = count * 3
  let lastX = Infinity,
    lastY = Infinity,
    lastZ = Infinity
  let jaw = 0,
    blink = 0,
    smile = 0

  function update(x: number, y: number, z: number, face?: Expression) {
    const unit = 1 / (Math.hypot(x, y, z) || 1)
    x *= unit
    y *= unit
    z *= unit
    const a = face?.jaw ?? 0
    const b = face?.blink ?? 0
    const c = face?.smile ?? 0
    if (
      Math.abs(lastX - x) + Math.abs(lastY - y) + Math.abs(lastZ - z) < 0.003 &&
      (!deltas || Math.abs(a - jaw) + Math.abs(b - blink) + Math.abs(c - smile) < 0.05)
    )
      return false
    lastX = x
    lastY = y
    lastZ = z
    jaw = a
    blink = b
    smile = c

    const value = (k: number) =>
      centers[k] + (deltas ? deltas[k] * jaw + deltas[span + k] * blink + deltas[2 * span + k] * smile : 0)
    let lo = Infinity,
      hi = -Infinity
    for (let i = 0; i < count; i++) {
      const k = i * 3
      depths[i] = value(k) * x + value(k + 1) * y + value(k + 2) * z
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
