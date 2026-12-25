#!/usr/bin/env node
/**
 * machine-room-pack.mjs: turns what scripts/machine-room.py painted into the files the app loads.
 *
 *   node scripts/machine-room-pack.mjs <folder with room.json, room.bin and room.png> <assets/environments> <NN>
 *
 * It writes machine-room-NN.glb (the room, its tape reels and its lamps) and machine-room-NN.small.glb, which is the same
 * with the picture at half the size, for phones. Give changed files a new number: browsers keep what is under /assets/
 * for a year.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GlbWriter, U8, U16, sortVertices } from './avatar-mesh.mjs'
import { sharp } from './sharp.mjs'

const [from, to, number] = process.argv.slice(2)
if (!number) {
  console.error('usage: node scripts/machine-room-pack.mjs <folder> <assets/environments> <NN>')
  process.exit(1)
}

const { blocks, reels, lamps } = JSON.parse(readFileSync(join(from, 'room.json'), 'utf8'))
const bin = readFileSync(join(from, 'room.bin'))
const block = (name) => {
  const { offset, count, type } = blocks[name]
  const ArrayType = type === 'float32' ? Float32Array : Uint32Array
  return new ArrayType(bin.buffer.slice(bin.byteOffset + offset, bin.byteOffset + offset + 4 * count))
}

// The reel's three colours, as the room's light leaves them. Faces do not share corners, so each keeps its own colour.
const REEL = [[0.62, 0.62, 0.57], [0.66, 0.36, 0.1], [0.022, 0.02, 0.018]]
const reelCorners = block('reel')
const reelPart = block('reelPart')
const reelValues = [...block('reelTriangles')].flatMap((v, i) => [...reelCorners.subarray(3 * v, 3 * v + 3), ...REEL[reelPart[Math.floor(i / 3)]]])

// A lamp is a square with room for its glow. TEXCOORD_0 runs across it; TEXCOORD_1 says when and how fast it blinks.
const LAMP = { mint: [0.1, 0.83, 0.52], amber: [1, 0.42, 0.06] }
let seed = 1401
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const lampValues = lamps.flatMap(({ at: [x, y, z], turn, reach, colour }) => {
  const beat = [random(), random()]
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => [
    x + a * reach * Math.cos(turn), y + b * reach, z - a * reach * Math.sin(turn), ...LAMP[colour], (a + 1) / 2, (b + 1) / 2, ...beat
  ])
})

const pick = (values, size, from, to) =>
  Array.from({ length: (values.length / size) * (to - from) }, (_, i) => values[Math.floor(i / (to - from)) * size + from + (i % (to - from))])

function write(path, picture) {
  const out = new GlbWriter()
  /** One mesh whose vertices carry `size` numbers each; `store` turns them into attributes. */
  const mesh = (name, material, values, size, triangles, store) => {
    const { indices, count, sorted } = sortVertices(triangles)
    const attributes = store((a, b) => pick(sorted(values, size), size, a, b))
    return { name, primitives: [{ attributes, indices: out.addTriangles(indices, count), material }] }
  }
  const position = (values) => out.addFloats(values, 'VEC3', 15, { bounds: true })
  const meshes = [
    mesh('Room', 0, block('room'), 5, block('triangles'), (of) => ({
      POSITION: position(of(0, 3)),
      TEXCOORD_0: out.addNormalized(of(3, 5).map((v, i) => (i % 2 ? 1 - v : v)), 'VEC2', U16)
    })),
    mesh('Reel', 1, reelValues, 6, Uint32Array.from({ length: reelValues.length / 6 }, (_, i) => i), (of) => ({
      POSITION: position(of(0, 3)),
      COLOR_0: out.addNormalized(of(3, 6), 'VEC3', U8)
    })),
    mesh('Lamps', 1, lampValues, 10, Uint32Array.from(lamps.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((k) => 4 * i + k))), (of) => ({
      POSITION: position(of(0, 3)),
      COLOR_0: out.addNormalized(of(3, 6), 'VEC3', U8),
      TEXCOORD_0: out.addNormalized(of(6, 8), 'VEC2', U8),
      TEXCOORD_1: out.addNormalized(of(8, 10), 'VEC2', U8)
    }))
  ]
  const nodes = [{ name: 'Room', mesh: 0 }, { name: 'Lamps', mesh: 2 }, ...reels.map((translation, i) => ({ name: `Reel ${i + 1}`, mesh: 1, translation }))]
  const images = [out.addImage({ name: 'light', mimeType: 'image/webp', bytes: picture })]
  return out.save(path, {
    asset: { version: '2.0', generator: 'scripts/machine-room.py and scripts/machine-room-pack.mjs' },
    extensionsUsed: ['EXT_meshopt_compression', 'EXT_texture_webp', 'KHR_materials_unlit'],
    extensionsRequired: ['EXT_meshopt_compression', 'EXT_texture_webp'],
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials: [
      { name: 'Painted', pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, extensions: { KHR_materials_unlit: {} } },
      { name: 'Plain', extensions: { KHR_materials_unlit: {} } }
    ],
    textures: [{ extensions: { EXT_texture_webp: { source: 0 } } }],
    images
  })
}

const picture = sharp(join(from, 'room.png'), { limitInputPixels: false })
const { width } = await picture.metadata()
const webp = (image, quality) => image.webp({ quality, effort: 6, smartSubsample: true }).toBuffer()
const [large, small] = await Promise.all([webp(picture.clone(), 82), webp(picture.clone().resize(width / 2), 80)])
for (const [end, bytes, size] of [['glb', large, width], ['small.glb', small, width / 2]]) {
  const file = `machine-room-${number}.${end}`
  const saved = write(join(to, file), bytes)
  console.log(`${file}: ${Math.round(saved.bytes / 1000)} kB, ${saved.triangles} triangles, picture ${size} px`)
}
