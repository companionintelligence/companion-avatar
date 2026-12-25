/** Reads a GLB with its parts unpacked, changes its pictures, and writes it again without the pictures that nothing uses. */
import { readFileSync, writeFileSync } from 'node:fs'

export function readGlb(path) {
  const f = readFileSync(path),
    n = f.readUInt32LE(12),
    json = JSON.parse(f.toString('utf8', 20, 20 + n)),
    bin = f.subarray(28 + n)
  const views = json.bufferViews.map((v) => Buffer.from(bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)))
  return { json, views, path }
}
export function writeGlb(glb, path) {
  // drop images that no material uses, then pack every view again
  const { json, views } = glb,
    usedTex = new Set()
  const walk = (o) => {
    if (o && typeof o === 'object') {
      for (const [k, v] of Object.entries(o)) {
        if (/Texture$/.test(k) && v && typeof v.index === 'number') usedTex.add(v.index)
        walk(v)
      }
    }
  }
  walk(json.materials)
  const texMap = new Map([...usedTex].sort((a, b) => a - b).map((t, i) => [t, i]))
  const oldTex = json.textures ?? [],
    srcOf = (t) => t.extensions?.EXT_texture_webp?.source ?? t.source
  const usedImg = new Set([...texMap.keys()].map((t) => srcOf(oldTex[t]))),
    imgMap = new Map([...usedImg].sort((a, b) => a - b).map((t, i) => [t, i]))
  const dropViews = new Set((json.images ?? []).flatMap((im, i) => (usedImg.has(i) ? [] : [im.bufferView])))
  json.textures = [...texMap.keys()].map((t) => {
    const q = structuredClone(oldTex[t])
    if (q.extensions?.EXT_texture_webp) q.extensions.EXT_texture_webp.source = imgMap.get(q.extensions.EXT_texture_webp.source)
    if (q.source !== undefined) q.source = imgMap.get(q.source)
    return q
  })
  const images = [...imgMap.keys()].map((i) => json.images[i])
  const remap = (o) => {
    if (o && typeof o === 'object')
      for (const [k, v] of Object.entries(o)) {
        if (/Texture$/.test(k) && v && typeof v.index === 'number') v.index = texMap.get(v.index)
        else remap(v)
      }
  }
  remap(json.materials)
  const viewMap = new Map()
  let k = 0
  views.forEach((_, i) => {
    if (!dropViews.has(i)) viewMap.set(i, k++)
  })
  for (const im of images) im.bufferView = viewMap.get(im.bufferView)
  json.images = images
  for (const a of json.accessors) {
    if (a.bufferView !== undefined) a.bufferView = viewMap.get(a.bufferView)
    if (a.sparse) {
      a.sparse.indices.bufferView = viewMap.get(a.sparse.indices.bufferView)
      a.sparse.values.bufferView = viewMap.get(a.sparse.values.bufferView)
    }
  }
  const parts = [],
    out = []
  let off = 0
  views.forEach((b, i) => {
    if (dropViews.has(i)) return
    out.push({ ...json.bufferViews[i], buffer: 0, byteOffset: off, byteLength: b.length })
    parts.push(b, Buffer.alloc(-b.length & 3))
    off += b.length + (-b.length & 3)
  })
  json.bufferViews = out
  json.buffers = [{ byteLength: off }]
  if (json.extensionsUsed) {
    // Only what is really there
    const text = JSON.stringify({ ...json, extensionsUsed: undefined, extensionsRequired: undefined })
    json.extensionsUsed = json.extensionsUsed.filter((e) => text.includes(`"${e}":`))
  }
  let js = Buffer.from(JSON.stringify(json))
  js = Buffer.concat([js, Buffer.alloc(-js.length & 3, 32)])
  const h = Buffer.alloc(20)
  h.writeUInt32LE(0x46546c67, 0)
  h.writeUInt32LE(2, 4)
  h.writeUInt32LE(28 + js.length + off, 8)
  h.writeUInt32LE(js.length, 12)
  h.writeUInt32LE(0x4e4f534a, 16)
  const h2 = Buffer.alloc(8)
  h2.writeUInt32LE(off, 0)
  h2.writeUInt32LE(0x4e4942, 4)
  const file = Buffer.concat([h, js, h2, ...parts])
  writeFileSync(path, file)
  return file.length
}
/** Adds an encoded image and a texture for it; returns the texture index. */
export function addTexture(glb, bytes, mime, name, { wrap = 10497 } = {}) {
  const { json, views } = glb
  views.push(Buffer.from(bytes))
  json.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: bytes.length })
  json.images.push({ name, mimeType: mime, bufferView: views.length - 1 })
  json.samplers ??= []
  let s = json.samplers.findIndex(
    (q) => q.magFilter === 9729 && q.minFilter === 9987 && (q.wrapS ?? 10497) === wrap && (q.wrapT ?? 10497) === wrap
  )
  if (s < 0) s = json.samplers.push({ magFilter: 9729, minFilter: 9987, wrapS: wrap, wrapT: wrap }) - 1
  const image = json.images.length - 1
  if (mime === 'image/webp') {
    json.textures.push({ sampler: s, extensions: { EXT_texture_webp: { source: image } } })
    use(json, 'EXT_texture_webp', true)
  } else json.textures.push({ sampler: s, source: image })
  return json.textures.length - 1
}
export function use(json, name, required = false) {
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), name])]
  if (required) json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), name])]
}
export const imageOf = (glb, textureInfo) => {
  const t = glb.json.textures[textureInfo.index],
    i = t.extensions?.EXT_texture_webp?.source ?? t.source
  return glb.views[glb.json.images[i].bufferView]
}
