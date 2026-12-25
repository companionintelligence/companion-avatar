/**
 * rpm-mixamo-t-posed.glb is one mesh with one 1024 px picture. This cuts it into the parts the other avatars have, so that the
 * same rules fit it. Parts that no face shape moves lose their face shapes, which are all zero.
 */
import { addTexture, imageOf } from './glb.mjs'
import { accessor } from './light.mjs'
import { decode, encode, make } from './picture.mjs'

const REGION = {
  Wolf3D_Skin: [0, 0, 0.5, 'Wolf3D_Head'],
  Wolf3D_Outfit_Bottom: [0.5, 0, 0.5],
  Wolf3D_Outfit_Top: [0, 0.5, 0.5],
  Wolf3D_Teeth: [0.5, 0.5, 0.25],
  Wolf3D_Hair: [0.75, 0.5, 0.25],
  Wolf3D_Outfit_Footwear: [0.5, 0.75, 0.25],
  Wolf3D_Eye: [0.75, 0.75, 0.0625, 'Wolf3D_Eyes'],
  Wolf3D_Body: [0.75, 0.8125, 0.0625]
}
/** Drops the accessors and views that nothing uses. */
function prune({ json, views }) {
  const A = new Set(),
    V = new Set()
  for (const m of json.meshes)
    for (const p of m.primitives) {
      A.add(p.indices)
      for (const o of [p.attributes, ...(p.targets ?? [])]) for (const i of Object.values(o)) A.add(i)
    }
  for (const s of json.skins ?? []) if (s.inverseBindMatrices !== undefined) A.add(s.inverseBindMatrices)
  for (const a of json.animations ?? [])
    for (const s of a.samplers) {
      A.add(s.input)
      A.add(s.output)
    }
  const am = new Map([...A].sort((a, b) => a - b).map((i, k) => [i, k]))
  for (const m of json.meshes)
    for (const p of m.primitives) {
      p.indices = am.get(p.indices)
      for (const o of [p.attributes, ...(p.targets ?? [])]) for (const k in o) o[k] = am.get(o[k])
    }
  for (const s of json.skins ?? []) if (s.inverseBindMatrices !== undefined) s.inverseBindMatrices = am.get(s.inverseBindMatrices)
  for (const a of json.animations ?? [])
    for (const s of a.samplers) {
      s.input = am.get(s.input)
      s.output = am.get(s.output)
    }
  json.accessors = [...am.keys()].map((i) => json.accessors[i])
  for (const a of json.accessors) {
    if (a.bufferView !== undefined) V.add(a.bufferView)
    if (a.sparse) {
      V.add(a.sparse.indices.bufferView)
      V.add(a.sparse.values.bufferView)
    }
  }
  for (const i of json.images ?? []) V.add(i.bufferView)
  const vm = new Map([...V].sort((a, b) => a - b).map((i, k) => [i, k]))
  for (const a of json.accessors) {
    if (a.bufferView !== undefined) a.bufferView = vm.get(a.bufferView)
    if (a.sparse) {
      a.sparse.indices.bufferView = vm.get(a.sparse.indices.bufferView)
      a.sparse.values.bufferView = vm.get(a.sparse.values.bufferView)
    }
  }
  for (const i of json.images ?? []) i.bufferView = vm.get(i.bufferView)
  const v = [...vm.keys()].map((i) => views[i]),
    b = [...vm.keys()].map((i) => json.bufferViews[i])
  views.splice(0, views.length, ...v)
  json.bufferViews = b
}
export async function splitAtlas(glb) {
  const { json, views } = glb,
    mi = json.meshes.findIndex((m) => m.primitives.some((p) => json.materials[p.material].name === 'Wolf3D_Avatar')),
    mesh = json.meshes[mi],
    p = mesh.primitives[0],
    names = p.extras?.targetNames ?? mesh.extras?.targetNames ?? [],
    mat = json.materials[p.material]
  const base = await decode(imageOf(glb, mat.pbrMetallicRoughness.baseColorTexture)),
    norm = await decode(imageOf(glb, mat.normalTexture))
  for (let i = 0; i < norm.d.length; i += 3)
    if (norm.d[i] + norm.d[i + 1] + norm.d[i + 2] < 0.15) {
      norm.d[i] = norm.d[i + 1] = 0.5
      norm.d[i + 2] = 1
    }
  const at = Object.fromEntries(Object.entries(p.attributes).map(([k, i]) => [k, { a: json.accessors[i], d: accessor(glb, i) }])),
    idx = accessor(glb, p.indices),
    uv = at.TEXCOORD_0.d,
    T = p.targets.map((t) => Object.fromEntries(Object.entries(t).map(([k, i]) => [k, accessor(glb, i)])))
  const view = (arr, target) => {
      views.push(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength))
      return json.bufferViews.push({ buffer: 0, byteOffset: 0, byteLength: arr.byteLength, ...(target && { target }) }) - 1
    },
    acc = (o) => json.accessors.push(o) - 1
  const crop = (img, [u, v, s], n = Math.round(img.w * s)) => {
    const X = Math.round(u * img.w),
      Y = Math.round(v * img.h),
      d = new Float32Array(n * n * 3)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) for (let e = 0; e < 3; e++) d[(y * n + x) * 3 + e] = img.d[((Y + y) * img.w + X + x) * 3 + e]
    return { w: n, h: n, c: 3, d }
  }
  const parts = [],
    node = json.nodes.findIndex((q) => q.mesh === mi),
    mats = []
  for (const [name, r] of Object.entries(REGION)) {
    const [u0, v0, s, label] = r,
      keep = [],
      map = new Map()
    for (let t = 0; t < idx.length; t += 3) {
      const c = [0, 1].map((e) => (uv[2 * idx[t] + e] + uv[2 * idx[t + 1] + e] + uv[2 * idx[t + 2] + e]) / 3)
      if (c[0] >= u0 && c[0] < u0 + s && c[1] >= v0 && c[1] < v0 + s)
        for (let e = 0; e < 3; e++) {
          const i = idx[t + e]
          if (!map.has(i)) map.set(i, map.size)
          keep.push(map.get(i))
        }
    }
    const from = [...map.keys()],
      n = from.length,
      prim = {
        attributes: {},
        indices: acc({
          bufferView: view(Uint16Array.from(keep), 34963),
          componentType: 5123,
          count: keep.length,
          type: 'SCALAR'
        }),
        material: mats.length
      }
    for (const [k, { a, d }] of Object.entries(at)) {
      const c = d.length / a.count,
        whole = k === 'JOINTS_0',
        out = whole ? new Uint8Array(n * c) : new Float32Array(n * c)
      from.forEach((i, q) => {
        for (let e = 0; e < c; e++) out[q * c + e] = k === 'TEXCOORD_0' ? (d[i * c + e] - (e ? v0 : u0)) / s : d[i * c + e]
      })
      const box =
        k === 'POSITION'
          ? {
              min: [0, 1, 2].map((e) => Math.min(...from.map((i) => Math.fround(d[i * 3 + e])))),
              max: [0, 1, 2].map((e) => Math.max(...from.map((i) => Math.fround(d[i * 3 + e]))))
            }
          : {}
      prim.attributes[k] = acc({
        bufferView: view(out, 34962),
        componentType: whole ? 5121 : 5126,
        count: n,
        type: a.type,
        ...box
      })
    }
    const moved = T.map((t) => {
      let hit = false
      const o = Object.fromEntries(
        Object.entries(t).map(([k, d]) => {
          const at2 = [],
            val = []
          from.forEach((i, q) => {
            if (Math.abs(d[3 * i]) + Math.abs(d[3 * i + 1]) + Math.abs(d[3 * i + 2]) > 1e-7) {
              at2.push(q)
              val.push(d[3 * i], d[3 * i + 1], d[3 * i + 2])
            }
          })
          if (at2.length && k === 'POSITION') hit = true
          return [k, [at2, val]]
        })
      )
      return [hit, o]
    })
    if (moved.some(([h]) => h))
      prim.targets = moved.map(([, o]) =>
        Object.fromEntries(
          Object.entries(o).map(([k, [at2, val]]) => {
            const box =
              k === 'POSITION'
                ? {
                    min: [0, 1, 2].map((e) => Math.min(0, ...val.filter((_, q) => q % 3 === e).map(Math.fround))),
                    max: [0, 1, 2].map((e) => Math.max(0, ...val.filter((_, q) => q % 3 === e).map(Math.fround)))
                  }
                : {}
            return [
              k,
              acc({
                componentType: 5126,
                count: n,
                type: 'VEC3',
                ...box,
                ...(at2.length && {
                  sparse: {
                    count: at2.length,
                    indices: { bufferView: view(Uint16Array.from(at2)), componentType: 5123 },
                    values: { bufferView: view(Float32Array.from(val)) }
                  }
                })
              })
            ]
          })
        )
      )
    const b = crop(base, r)
    let bt = b
    if (name === 'Wolf3D_Body' || name === 'Wolf3D_Hair') {
      const c = [0, 1, 2].map((e) => {
        const q = []
        for (let i = e; i < b.d.length; i += 3) q.push(b.d[i])
        q.sort((x, y) => x - y)
        return q[q.length >> 1]
      })
      bt = make(2, 2, 3, () => c)
    }
    const m = {
      name,
      pbrMetallicRoughness: {
        baseColorTexture: { index: addTexture(glb, await encode(bt, 'png'), 'image/png', name) },
        metallicFactor: 0,
        roughnessFactor: 0.6
      },
      ...((name === 'Wolf3D_Teeth' || name === 'Wolf3D_Hair') && { doubleSided: true })
    }
    if (/Hair|Outfit/.test(name))
      m.normalTexture = { index: addTexture(glb, await encode(crop(norm, r), 'png'), 'image/png', name + '-N') }
    mats.push(m)
    parts.push({
      name: label ?? name,
      primitives: [prim],
      ...(prim.targets && { extras: { targetNames: names }, weights: names.map(() => 0) })
    })
  }
  if (json.meshes.length !== 1) throw new Error('expected one mesh')
  json.meshes = parts
  json.materials = mats
  const old = json.nodes[node]
  old.mesh = 0
  old.name = parts[0].name
  delete old.weights
  const more = parts.slice(1).map((q, i) => json.nodes.push({ name: q.name, mesh: i + 1, skin: old.skin }) - 1),
    up = json.nodes.find((q) => q.children?.includes(node))
  if (up) up.children.push(...more)
  else json.scenes[0].nodes.push(...more)
  prune(glb)
}
