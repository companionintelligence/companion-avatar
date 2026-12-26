/** Local scene and face data. Positions and linear standard deviations are xyz, rotations xyzw,
 * colours sRGB with straight alpha. Keep this independent of the renderer for import tests. */
export interface Splats {
  count: number
  centers: Float32Array
  scales: Float32Array
  rotations: Float32Array
  colors: Uint8Array
}

export const MAX_SPLATS = 500_000
const maxBytes = 128 * 1024 * 1024
const invalid = 'Expected a 3D Gaussian .ply or a 32-byte-per-point .splat file.'
const tooLarge = 'Choose a smaller capture, up to 500,000 Gaussians and 128 MiB.'
const invalidValue = 'The capture contains invalid positions, sizes, rotations or colours.'

/** The common Graphdeco binary layout stores log standard deviations, logit opacity,
 * scalar-first rotations and SH coefficients. Extra properties (normals, higher bands) are skipped. */
function layout(buffer: ArrayBuffer) {
  const header = new TextDecoder().decode(new Uint8Array(buffer, 0, Math.min(16_384, buffer.byteLength)))
  const end = /^end_header\r?\n/m.exec(header)
  if (!end || !/^ply\r?\nformat binary_little_endian 1\.0\r?\n/.test(header))
    throw new Error('Choose a binary little-endian Gaussian PLY, or export as .splat.')
  const fields = new Map<string, number>()
  let count = 0
  for (const raw of header.slice(0, end.index).split('\n')) {
    const line = raw.trim()
    if (/^element /.test(line)) {
      if (count) throw new Error(invalid)
      count = Number(/^element vertex (\d+)$/.exec(line)?.[1])
      if (!Number.isSafeInteger(count) || count <= 0) throw new Error(invalid)
    } else if (/^property /.test(line)) {
      const field = /^property float(?:32)? (\w+)$/.exec(line)?.[1]
      if (!count || !field || fields.has(field)) throw new Error(invalid)
      fields.set(field, fields.size * 4)
    }
  }
  if (!count) throw new Error(invalid)
  const offsets = (names: string[]) =>
    names.map((name) => {
      const offset = fields.get(name)
      if (offset === undefined)
        throw new Error('This PLY needs trained Gaussian properties, including ' + name + '.')
      return offset
    })
  return {
    count,
    start: new TextEncoder().encode(header.slice(0, end.index + end[0].length)).length,
    stride: fields.size * 4,
    center: offsets(['x', 'y', 'z']),
    scale: offsets(['scale_0', 'scale_1', 'scale_2']),
    rotation: offsets(['rot_1', 'rot_2', 'rot_3', 'rot_0']),
    rgb: offsets(['f_dc_0', 'f_dc_1', 'f_dc_2']),
    opacity: offsets(['opacity'])[0]
  }
}

export function decodeSplats(buffer: ArrayBuffer, format: 'ply' | 'splat'): Splats {
  if (buffer.byteLength > maxBytes) throw new Error(tooLarge)
  const ply = format === 'ply' ? layout(buffer) : undefined
  const { count, start, stride } = ply ?? {
    count: buffer.byteLength / 32,
    start: 0,
    stride: 32
  }
  if (count > MAX_SPLATS) throw new Error(tooLarge)
  if (!Number.isInteger(count) || !count || start + count * stride !== buffer.byteLength)
    throw new Error(invalid)
  const centers = new Float32Array(count * 3)
  const scales = new Float32Array(count * 3)
  const rotations = new Float32Array(count * 4)
  const colors = new Uint8Array(count * 4)
  const view = new DataView(buffer)
  const read = (offset: number) => {
    const value = view.getFloat32(offset, true)
    if (!Number.isFinite(value)) throw new Error(invalidValue)
    return value
  }
  for (let i = 0, row = start; i < count; i++, row += stride) {
    const a = i * 3
    const b = i * 4
    let norm = 0
    for (let c = 0; c < 3; c++) {
      centers[a + c] = read(row + (ply ? ply.center[c] : c * 4))
      const sigma = ply ? Math.exp(read(row + ply.scale[c])) : read(row + 12 + c * 4)
      if (Math.abs(centers[a + c]) > 1e6 || sigma < 0 || sigma > 1e5) throw new Error(invalidValue)
      scales[a + c] = sigma
      if (ply) {
        const value = 0.5 + 0.28209479177387814 * read(row + ply.rgb[c])
        colors[b + c] = Math.round(Math.max(0, Math.min(1, value)) * 255)
      } else colors[b + c] = view.getUint8(row + 24 + c)
    }
    colors[b + 3] = ply ? Math.round(255 / (1 + Math.exp(-read(row + ply.opacity)))) : view.getUint8(row + 27)
    for (let c = 0; c < 4; c++) {
      const value = ply ? read(row + ply.rotation[c]) : view.getUint8(row + 28 + ((c + 1) % 4)) - 128
      rotations[b + c] = value
      norm += value * value
    }
    if (!norm) throw new Error(invalidValue)
    const unit = 1 / Math.sqrt(norm)
    for (let c = 0; c < 4; c++) rotations[b + c] *= unit
  }
  return { count, centers, scales, rotations, colors }
}

export async function readSplats(file: File): Promise<Splats> {
  const format = /\.(splat|ply)$/i.exec(file.name)?.[1].toLowerCase()
  if (format !== 'ply' && format !== 'splat') throw new Error(invalid)
  if (file.size > maxBytes) throw new Error(tooLarge)
  return decodeSplats(await file.arrayBuffer(), format)
}
