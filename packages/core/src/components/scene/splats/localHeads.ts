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

/** Reject mismatches before displaying any face. The three displacements are in metres, in splat order. */
export function readExpressions(bytes: ArrayBuffer, count: number) {
  if (count < 1 || count > limit || bytes.byteLength !== count * 9 * 4) throw new Error(pairError)
  const deltas = new Float32Array(bytes)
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
    if (parts.has(ext) || !file.size || file.size > limit * (ext === 'splat' ? 32 : 36))
      throw new Error(pairError)
    parts.set(ext, file)
    pairs.set(stem, parts)
  }
  const { readSplats } = await import('./gaussian')
  const heads: LocalHead[] = []
  for (const [stem, parts] of pairs) {
    const splats = parts.get('splat')
    const movements = parts.get('face')
    if (!splats || !movements || splats.size * 9 !== movements.size * 8) throw new Error(pairError)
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
