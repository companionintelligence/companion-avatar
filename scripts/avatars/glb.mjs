/** Reading and writing binary glTF files, for the scripts in this folder. */
import { readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'

const MAGIC = 0x46546c67
const JSON_CHUNK = 0x4e4f534a
const BIN_CHUNK = 0x004e4942

/** A model's JSON, the bytes of its first buffer, where in the file those begin, and how long the file is. */
export function readGlb(path) {
  const file = readFileSync(path)
  if (file.readUInt32LE(0) !== MAGIC) throw new Error(`${path} is not a binary glTF file`)
  const jsonEnd = 20 + file.readUInt32LE(12)
  const start = jsonEnd + 8
  return {
    path,
    gltf: JSON.parse(file.toString('utf8', 20, jsonEnd)),
    bin: file.subarray(start),
    start,
    size: file.length
  }
}

const chunk = (type, bytes, fill) => {
  const whole = Buffer.alloc(8 + Math.ceil(bytes.length / 4) * 4, fill)
  whole.writeUInt32LE(whole.length - 8, 0)
  whole.writeUInt32LE(type, 4)
  whole.set(bytes, 8)
  return whole
}

export function writeGlb(path, gltf, bin) {
  const chunks = [chunk(JSON_CHUNK, Buffer.from(JSON.stringify(gltf)), ' ')]
  if (bin) chunks.push(chunk(BIN_CHUNK, bin))
  const head = Buffer.alloc(12)
  head.writeUInt32LE(MAGIC, 0)
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(12 + chunks[0].length + (chunks[1]?.length ?? 0), 8)
  const file = Buffer.concat([head, ...chunks])
  writeFileSync(path, file)
  console.log(`${basename(path)}: ${Math.round(file.length / 1024)} KiB`)
}

/**
 * Writes a model that differs from `base` only in the parts of its JSON given as `changes`, and in one buffer view if
 * `fresh` has new bytes for it. All the rest stays in the base's file, which has to be beside it. That makes the new
 * file small, and quick to change to.
 */
export function writeVariant(path, base, changes, fresh) {
  const own = fresh ? 1 : 0
  const moved = (view) => ({
    ...view,
    buffer: view.buffer + own,
    byteOffset: view.buffer === 0 ? base.start + (view.byteOffset ?? 0) : view.byteOffset
  })
  const bufferViews = base.gltf.bufferViews.map((view, i) => {
    if (i === fresh?.view) return { buffer: 0, byteLength: fresh.bytes.length }
    const packed = view.extensions?.EXT_meshopt_compression
    return packed ? { ...moved(view), extensions: { EXT_meshopt_compression: moved(packed) } } : moved(view)
  })
  const buffers = [{ uri: basename(base.path), byteLength: base.size }, ...base.gltf.buffers.slice(1)]
  if (fresh) buffers.unshift({ byteLength: fresh.bytes.length })
  writeGlb(path, { ...base.gltf, ...changes, buffers, bufferViews }, fresh?.bytes)
}
