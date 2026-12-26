import { createSimpleStore } from '@hexafield/simple-store'
import type { Splats } from './gaussian'

export interface LocalHead {
  name: string
  note: string
  source: string
  data: Splats
  deltas: Float32Array
}

// No URL, file name or biometric data enters persisted selection, telemetry or chat prompts.
export const localHeads = createSimpleStore<LocalHead[]>([])
let nextId = 0
const pairError = 'Choose both .splat and .face files for each head, with matching names.'
const limit = 50_000

// CF2 + ff starts with a non-physical float and cannot collide with any valid legacy pair.
// Each of 12 fields is a row count followed by (uint16 index, float32 XYZ) in little-endian order.
const motionTag = 0xff324643
const header = 8 + 12 * 4
const maxBytes = (count: number) => header + 12 * 14 * count

export function readExpressions(bytes: ArrayBuffer, count: number) {
  if (
    !Number.isInteger(count) ||
    count < 1 ||
    count > limit ||
    bytes.byteLength < 4 ||
    bytes.byteLength > maxBytes(count)
  )
    throw new Error(pairError)
  const view = new DataView(bytes)
  let deltas: Float32Array
  if (view.getUint32(0, true) === motionTag) {
    if (bytes.byteLength < header || view.getUint32(4, true) !== count) throw new Error(pairError)
    deltas = new Float32Array(12 * 3 * count)
    let offset = 8
    for (let channel = 0; channel < 12; channel++) {
      if (offset + 4 > bytes.byteLength) throw new Error(pairError)
      const rows = view.getUint32(offset, true)
      offset += 4
      if (rows > count || offset + 14 * rows > bytes.byteLength) throw new Error(pairError)
      let previous = -1
      for (let i = 0; i < rows; i++, offset += 14) {
        const index = view.getUint16(offset, true)
        if (index <= previous || index >= count) throw new Error(pairError)
        previous = index
        const target = (channel * count + index) * 3
        for (let axis = 0; axis < 3; axis++) deltas[target + axis] = view.getFloat32(offset + 2 + 4 * axis, true)
      }
    }
    if (offset !== bytes.byteLength) throw new Error(pairError)
  } else {
    // Legacy raw jaw, blink and smile. No reinterpretation of user imports.
    if (bytes.byteLength !== count * 9 * 4) throw new Error(pairError)
    deltas = new Float32Array(bytes)
  }
  if (!deltas.every((d) => Number.isFinite(d) && Math.abs(d) <= 0.25)) throw new Error('Invalid face movement.')
  return deltas
}

/** Each successful import replaces the previous set. Work on bounded inputs sequentially to limit peak memory. */
export async function importHeads(files: File[]): Promise<LocalHead[]> {
  if (!files.length || files.length % 2 || files.length > 8) throw new Error(pairError)
  const pairs = new Map<string, Map<string, File>>()
  for (const file of files) {
    const match = /^(.{1,64})\.(splat|face)$/i.exec(file.name)
    if (!match) throw new Error(pairError)
    const stem = match[1].toLowerCase()
    const ext = match[2].toLowerCase()
    const parts = pairs.get(stem) ?? new Map<string, File>()
    if (parts.has(ext) || !file.size || file.size > (ext === 'splat' ? limit * 32 : maxBytes(limit)))
      throw new Error(pairError)
    parts.set(ext, file)
    pairs.set(stem, parts)
  }
  const { readSplats } = await import('./gaussian')
  const heads: LocalHead[] = []
  for (const [stem, parts] of pairs) {
    const splats = parts.get('splat')
    const movements = parts.get('face')
    if (!splats || !movements || movements.size > maxBytes(splats.size / 32)) throw new Error(pairError)
    const data = await readSplats(splats)
    const deltas = readExpressions(await movements.arrayBuffer(), data.count)
    heads.push({
      name: stem[0].toUpperCase() + stem.slice(1),
      note: 'Neural head · This session',
      source: 'orb:local-' + ++nextId,
      data,
      deltas
    })
  }
  return heads
}
