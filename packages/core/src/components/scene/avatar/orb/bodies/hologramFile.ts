/** The file scripts/hologram-points.mjs writes: a header, then rows of numbers, each starting on a multiple of four. */
interface HologramHeader {
  /** Points of the face, which carry the face shapes. They come first. */
  moving: number
  /** All other points. */
  still: number
  strands: number
  /** Places along each strand of hair. */
  nodes: number
  veil: number
  veilIndex: number
  /** The box all places are measured in, metres from the point between her eyes. */
  min: [number, number, number]
  size: [number, number, number]
  /** How far the full value of a point's room is, metres. */
  room: number
  shapes: string[]
  /** How far the full value of each shape moves a point, metres. */
  reach: number[]
  /** The centre of her left eye, and the middle of her lips. */
  eye: [number, number, number]
  mouth: [number, number, number]
  /** The opening of that eye, from corner to corner: each lid's height at the corners, and how far it bows. */
  lids: { from: number; to: number; high: [number, number]; low: [number, number] }
}

export interface HologramFile extends HologramHeader {
  places: Uint16Array
  normals: Int8Array
  /** Tone, openness to light, and room, for each point. */
  looks: Uint8Array
  /** For each moving point, one offset for each shape. */
  offsets: Int8Array
  strandPlaces: Uint16Array
  veilPlaces: Uint16Array
  veilNormals: Int8Array
  veilJaw: Int8Array
  veilTriangles: Uint16Array
}

/** Throws when the bytes are not a whole hologram: a server without the file may answer with a web page. */
export function readHologram(file: ArrayBuffer): HologramFile {
  const headerLength = file.byteLength > 4 ? new DataView(file).getUint32(0, true) : 0
  if (headerLength === 0 || headerLength > 4096) throw new Error('This is not a hologram file.')
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, headerLength))) as HologramHeader
  const points = header.moving + header.still
  let at = 4 + headerLength
  const next = (bytes: number): [ArrayBuffer, number, number] => {
    const start = at
    at += Math.ceil(bytes / 4) * 4
    if (at > file.byteLength) throw new Error('The hologram file is cut short.')
    return [file, start, bytes]
  }
  const words = (count: number) => {
    const [buffer, start] = next(2 * count)
    return new Uint16Array(buffer, start, count)
  }
  return {
    ...header,
    places: words(3 * points),
    normals: new Int8Array(...next(3 * points)),
    looks: new Uint8Array(...next(3 * points)),
    offsets: new Int8Array(...next(3 * header.moving * header.shapes.length)),
    strandPlaces: words(3 * header.strands * header.nodes),
    veilPlaces: words(3 * header.veil),
    veilNormals: new Int8Array(...next(3 * header.veil)),
    veilJaw: new Int8Array(...next(3 * header.veil)),
    veilTriangles: words(header.veilIndex)
  }
}
