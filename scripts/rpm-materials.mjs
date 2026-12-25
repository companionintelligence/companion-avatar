#!/usr/bin/env node
/**
 * Redraw the pictures and materials of a Ready Player Me avatar. This is the first of two steps:
 *
 *   git show 016aea5:assets/avatars/<name>.glb > <name>.glb
 *   node scripts/rpm-materials.mjs <name>.glb <name>.pictures.glb
 *   node scripts/rpm-hd.mjs <name>.pictures.glb assets/avatars/<name>.hd.glb [<avatar with 72 face shapes>.glb]
 *
 * Keep the files' own names, and put all of them in one folder: some avatars take a picture from another one (BETTER), and
 * DRESSED goes by the name.
 *
 * What was wrong, and what it does about it:
 *
 * - The tongue was white and the teeth were one white band, because everything in the mouth mirrored the light. It draws
 *   a red tongue, gums and single teeth, and makes the mouth darker the further in it is.
 * - Hair was one flat colour with a hard shine. It draws strands along the direction the mesh gives, with a normal map.
 * - Skin had no pores, and the lips and brows were soft. It adds a fine normal map, less shine, and a mask for both.
 * - Eyes were 64 px small. It draws an iris of 256 px in the same colour, with a light in it.
 * - Cloth was partly metal. It gets a weave and no metal, and the shade of its folds is painted in.
 * - Glasses were nearly black. Their lenses are clear.
 * - rpm-mixamo-t-posed is one mesh with one picture. It is split into the parts the others have, so that each gets a surface of
 *   its own.
 * - Tops get Companion's colours and mark (companion-clothes.mjs).
 *
 * The mesh, the skeleton and the face shapes stay as they are. The steps are in rpm-materials/: glb reads and writes the
 * file, picture works on pixels, light finds what the light reaches, and face, mouth, hair, surfaces and split are what they say.
 */
import { dress, dressGloss } from './companion-clothes.mjs'
import { browMask, colours, eyes, hairMask, inMouth, innerRim, lips, tzone } from './rpm-materials/face.mjs'
import { addTexture, imageOf, readGlb, use, writeGlb } from './rpm-materials/glb.mjs'
import { cavity, flowOf, gradientOf, normalOf, resizeBox, strands } from './rpm-materials/hair.mjs'
import { Tree, density, meshes, normals, openness, paint, pose } from './rpm-materials/light.mjs'
import { mouthPicture } from './rpm-materials/mouth.mjs'
import { clamp, decode, encode, gauss, mix, resize, ss, to8, toLinear, toSrgb, undither } from './rpm-materials/picture.mjs'
import { splitAtlas } from './rpm-materials/split.mjs'
import { clothTile, iris, level, poreTile } from './rpm-materials/surfaces.mjs'

const RULES = {
  Wolf3D_Skin: {
    size: 1024,
    mask: 512,
    rough: 0.62,
    tzone: 0.09,
    lips: 0.5,
    hair: 0.92,
    specular: 0.65,
    tone: 0.16,
    lift: 0.0045,
    pale: 0.12,
    pores: 0.11,
    tile: 0.032,
    ao: 1.15,
    hairs: 0.2
  },
  Wolf3D_Body: { rough: 0.62, specular: 0.65, tone: 0.16, pores: 0.11, tile: 0.032, colour: [0.92, 0.97, 0.98] },
  Wolf3D_Teeth: { size: 256 },
  Wolf3D_Eye: { size: 256, rough: 0.08, specular: 0.6, glint: 0.6, white: 0.64 },
  Wolf3D_Hair: {
    size: 1024,
    rough: 0.68,
    specular: 0.5,
    tint: 0.6,
    strands: 0.26,
    cavity: 0.75,
    relief: 0.35,
    bump: 0.75,
    colour: 1,
    floor: 0.009
  },
  Wolf3D_Outfit_Top: {
    rough: 0.82,
    specular: 0.8,
    cloth: 'knit',
    tile: 0.024,
    light: 0.9,
    folds: 1.4,
    most: 0.15,
    white: 0.72,
    foil: 0.5
  },
  Wolf3D_Outfit_Bottom: {
    rough: 0.82,
    specular: 0.8,
    cloth: 'twill',
    tile: 0.024,
    light: 0.9,
    folds: 1.4,
    most: 0.15,
    white: 0.72
  },
  Wolf3D_Outfit_Footwear: { rough: 0.55, most: 0.15, white: 0.72 },
  Wolf3D_Glasses: { rough: 0.45, clear: 0.1, tint: 0.8, alpha: 0.75 }
}
const CLOTH = { radius: 3, space: 1.3, range: 0.02, guide: 0.65, passes: 1 }
const Q = { colour: 86, normal: 88, hair: 72, mask: 86 }
/** A picture without its dither. It goes through 8 bits, as a file would. */
async function smooth(bytes, options, size) {
  let picture = await decode(bytes)
  if (colours(picture) <= 256) picture = undither(picture, options)
  if (size && picture.w !== size) picture = resize(picture, size, size)
  return decode(await encode(picture, 'png', { compressionLevel: 3 }))
}
const web = async (glb, img, name, quality, o) =>
  addTexture(
    glb,
    await encode(img, 'webp', { quality, ...(img.c === 4 && { exact: true, alphaQuality: 90 }) }),
    'image/webp',
    name,
    o
  )
/** one picture for four slots: red = light that reaches the spot, green = roughness, blue = metal (none), alpha = strength of the reflection */
const pack = (n, light, rough, shine) => {
  const c = shine ? 4 : 3,
    d = new Float32Array(n * n * c)
  for (let i = 0; i < n * n; i++) {
    d[c * i] = clamp(light[i])
    d[c * i + 1] = clamp(rough[i])
    if (shine) d[c * i + 3] = clamp(shine[i], 0.06)
  }
  return { w: n, h: n, c, d }
}
const spec = (glb, m, factor, colour, mask) => {
  m.extensions = {
    ...m.extensions,
    KHR_materials_specular: {
      specularFactor: factor,
      ...(mask !== undefined && { specularTexture: { index: mask } }),
      ...(colour && { specularColorFactor: colour })
    }
  }
  delete m.extensions.KHR_materials_ior
  use(glb.json, 'KHR_materials_specular')
}
const tiled = (glb, index, scale, extra) => {
  use(glb.json, 'KHR_texture_transform')
  return { index, ...extra, extensions: { KHR_texture_transform: { scale: [scale, scale] } } }
}
const grow = (part, size) => {
  const a = new Float32Array(size * size)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = clamp(((x + 0.5) * part.w) / size - 0.5, 0, part.w - 1.001),
        v = clamp(((y + 0.5) * part.h) / size - 0.5, 0, part.h - 1.001),
        X = u | 0,
        Y = v | 0,
        p = u - X,
        q = v - Y,
        D = part.d
      a[y * size + x] =
        (D[Y * part.w + X] * (1 - p) + D[Y * part.w + X + 1] * p) * (1 - q) +
        (D[(Y + 1) * part.w + X] * (1 - p) + D[(Y + 1) * part.w + X + 1] * p) * q
    }
  return a
}

/** light that reaches each texel, for one mesh in one pose */
function openPicture(mesh, all, weights, { size, max, rays, keep }) {
  const parts = all.map((m) => ({ m, pos: m.names.length ? pose(m, weights) : m.pos, idx: m.idx })),
    pos = parts.find((p) => p.m === mesh).pos,
    nor = normals(pos, mesh.idx, mesh.nor),
    v = new Float64Array(pos.length * 2)
  for (let i = 0; i < pos.length / 3; i++)
    for (let e = 0; e < 3; e++) {
      v[6 * i + e] = pos[3 * i + e]
      v[6 * i + 3 + e] = nor[3 * i + e]
    }
  const im = paint(mesh, v, 6, size, { grow: 0, keep }),
    at = []
  for (let i = 0; i < size * size; i++) if (im.inside[i]) at.push(i)
  const p = new Float64Array(at.length * 3),
    n = new Float64Array(at.length * 3)
  at.forEach((i, k) => {
    const l = Math.hypot(im.d[6 * i + 3], im.d[6 * i + 4], im.d[6 * i + 5]) || 1
    for (let e = 0; e < 3; e++) {
      p[3 * k + e] = im.d[6 * i + e]
      n[3 * k + e] = im.d[6 * i + 3 + e] / l
    }
  })
  const o = openness(p, n, new Tree(parts), { max, rays }),
    out = { w: size, h: size, c: 1, d: new Float32Array(size * size).fill(1), inside: im.inside }
  at.forEach((i, k) => (out.d[i] = o[k]))
  let m = Uint8Array.from(im.inside)
  for (let g = 0; g < 6; g++) {
    const m2 = m.slice()
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const q = y * size + x
        if (m[q]) continue
        let s = 0,
          a = 0
        for (const [i, j] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1]
        ]) {
          const X = x + i,
            Y = y + j
          if (X >= 0 && Y >= 0 && X < size && Y < size && m[Y * size + X]) {
            s++
            a += out.d[Y * size + X]
          }
        }
        if (s) {
          m2[q] = 1
          out.d[q] = a / s
        }
      }
    m = m2
  }
  return out
}
/** very light skin burns out to white under the app's lights: its brightness above `tone` is halved in the logarithm */
const toneOf = (d, n, tone) => {
  let s = 0,
    k = 0
  for (let y = Math.floor(n * 0.36); y < n * 0.45; y++)
    for (const u of [0.27, 0.29, 0.31, 0.33, 0.67, 0.69, 0.71, 0.73]) {
      const i = (y * n + Math.floor(u * n)) * 3
      s += 0.2126 * toLinear(d[i]) + 0.7152 * toLinear(d[i + 1]) + 0.0722 * toLinear(d[i + 2])
      k++
    }
  return +Math.min(1, Math.sqrt((tone * k) / s)).toFixed(3)
}
const TALK = (m) =>
  m.names.includes('jawOpen')
    ? { jawOpen: 0.6, mouthLowerDownLeft: 0.25, mouthLowerDownRight: 0.25, mouthUpperUpLeft: 0.2, mouthUpperUpRight: 0.2 }
    : { mouthOpen: 1 }

async function skin(glb, m, mesh, all, r) {
  const base = m.pbrMetallicRoughness,
    n = r.size,
    bytes = imageOf(glb, base.baseColorTexture),
    im = await smooth(bytes, {}, n),
    first = await decode(bytes),
    old = first.w === n ? first : resize(first, n, n),
    soft = gauss(im, 1.2),
    hair = hairMask(soft),
    brows = browMask(gauss(old, 0.8)),
    N = n * n
  // hairs in the painted hair, running away from the middle of the face, and along the brows
  const flow = { w: n, h: n, d: new Float32Array(N * 2) }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n,
        v = (y + 0.5) / n,
        i = y * n + x,
        a = u - 0.5,
        b = (v - 0.36) * 1.1,
        l = Math.hypot(a, b) || 1
      flow.d[2 * i] = a / l
      flow.d[2 * i + 1] = b / l
    }
  const st = strands(flow, { width: 0.55, length: 6, seed: 21 }).d,
    st2 = strands(flow, { width: 1.1, length: 11, seed: 22 }).d
  // the skin colour under the hair and the hair colour beside it, both spread out from where they are known
  const spread = (keep) => {
    const o = { w: n, h: n, c: 4, d: new Float32Array(N * 4) }
    for (let i = 0; i < N; i++) {
      const k = keep(i) + 1e-5
      for (let e = 0; e < 3; e++) o.d[4 * i + e] = im.d[3 * i + e] * k
      o.d[4 * i + 3] = k
    }
    const q = resizeBox(o, 2),
      a = resize(gauss(q, 3), n, n),
      b = resize(gauss(resizeBox(q, 4), 4), n, n)
    for (let i = 0; i < a.d.length; i++) a.d[i] += 0.01 * b.d[i]
    return a
  } // near colours first, far ones only where there are none
  const near = gauss(hair, 1.4).d,
    fill = spread((i) => clamp(1 - 3 * near[i])),
    dye = spread((i) => ss(0.6, 0.95, hair.d[i])),
    wide = gauss(hair, 2.6).d,
    out = new Float32Array(N * 3),
    cover = new Float32Array(N)
  for (let i = 0; i < N; i++) {
    const u = ((i % n) + 0.5) / n,
      v = (Math.floor(i / n) + 0.5) / n,
      h = wide[i],
      s = 0.6 * st[i] + 0.55 * st2[i],
      c = h < 0.01 ? 0 : ss(0.18, 0.82, h + 0.12 * s * 4 * h * (1 - h)) * (1 - 0.02 * ss(0.4, 1.8, -s)),
      ghost = ss(0.01, 0.12, near[i]),
      rgb = [0, 0, 0]
    for (let e = 0; e < 3; e++) {
      const here = toLinear(mix(im.d[3 * i + e], old.d[3 * i + e], brows.d[i])),
        bare = toLinear(clamp(fill.d[4 * i + e] / fill.d[4 * i + 3])),
        dark = mix(toLinear(clamp(dye.d[4 * i + e] / dye.d[4 * i + 3])), here, ss(0.6, 0.95, hair.d[i]))
      rgb[e] = c || ghost ? mix(mix(here, bare, ghost), dark * (1 + r.hairs * s), c) : here
    }
    const lip = r.pale * lips(u, v),
      grey = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
    cover[i] = Math.max(c, brows.d[i])
    for (let e = 0; e < 3; e++) out[3 * i + e] = toSrgb(clamp(mix(rgb[e], grey, lip) + r.lift * ss(0.003, 0.02, grey)))
  }
  const dim = toneOf(out, n, r.tone)
  glb.dim = dim
  base.baseColorFactor = [dim, dim, dim, 1]
  base.baseColorTexture = { index: await web(glb, { w: n, h: n, c: 3, d: out }, 'skin-colour', Q.colour) }
  // light, roughness
  const k = r.mask,
    rest = openPicture(mesh, all, {}, { size: 256, max: 0.09, rays: 96 }),
    talk = openPicture(mesh, all, TALK(mesh), { size: 256, max: 0.2, rays: 96 }),
    blink = mesh.names.includes('eyeBlinkLeft')
      ? openPicture(mesh, all, { eyeBlinkLeft: 1, eyeBlinkRight: 1 }, { size: 256, max: 0.09, rays: 64 })
      : rest
  const A = new Float32Array(256 * 256)
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const u = (x + 0.5) / 256,
        v = (y + 0.5) / 256,
        i = y * 256 + x,
        mouth = Math.max(inMouth(u, v), lips(u, v, 0.012)),
        eye = eyes(u, v)
      let a = rest.d[i]
      a = mix(a, Math.max(a, 0.9 * talk.d[i]), mouth)
      a = mix(a, Math.max(a, blink.d[i], 0.45), eye)
      A[i] = inMouth(u, v) ? 0.75 * a : a ** r.ao
    }
  const ao = grow({ w: 256, h: 256, d: gauss({ w: 256, h: 256, c: 1, d: A }, 0.7).d }, k),
    rough = new Float32Array(k * k),
    shine = new Float32Array(k * k),
    hs = resizeBox({ w: n, h: n, c: 1, d: cover }, n / k).d
  for (let y = 0; y < k; y++)
    for (let x = 0; x < k; x++) {
      const u = (x + 0.5) / k,
        v = (y + 0.5) / k,
        i = y * k + x
      let q = r.rough - r.tzone * tzone(u, v)
      q = mix(q, r.lips, lips(u, v, 0.006))
      q = mix(q, r.hair, hs[i])
      if (inMouth(u, v)) q = 0.6
      rough[i] = q
      shine[i] = inMouth(u, v) ? 0.08 : (1 - 0.92 * innerRim(u, v)) * (1 - 0.5 * hs[i])
    }
  const mask = await web(glb, pack(k, ao, rough, shine), 'skin-mask', Q.mask)
  base.metallicRoughnessTexture = { index: mask }
  m.occlusionTexture = { index: mask }
  base.metallicFactor = 0
  base.roughnessFactor = 1
  m.normalTexture = {
    ...tiled(glb, (glb.pores ??= await web(glb, poreTile(), 'skin-pores', Q.normal)), density(mesh) / r.tile),
    scale: r.pores
  }
  spec(glb, m, r.specular, null, mask)
}
async function body(glb, m, mesh, all, r) {
  const b = m.pbrMetallicRoughness
  b.baseColorFactor = r.colour.map((v) => +(v * (glb.dim ?? 1)).toFixed(3)).concat(1)
  b.roughnessFactor = r.rough
  b.metallicFactor = 0
  spec(glb, m, r.specular)
  if (m.normalTexture)
    m.normalTexture = {
      index: await web(
        glb,
        await smooth(imageOf(glb, m.normalTexture), { radius: 3, space: 1.6, range: 0.09, guide: 1, passes: 1 }),
        'body-normal',
        Q.normal
      )
    }
  else
    m.normalTexture = {
      ...tiled(glb, (glb.pores ??= await web(glb, poreTile(), 'skin-pores', Q.normal)), density(mesh) / r.tile),
      scale: r.pores
    }
}
async function teeth(glb, m, mesh, all, r) {
  const { colour, rough, shine } = mouthPicture(r.size),
    n = r.size,
    b = m.pbrMetallicRoughness,
    a = openPicture(mesh, all, TALK(mesh), {
      size: 128,
      max: 0.25,
      rays: 128,
      keep: (i, j, k) => mesh.pos[3 * i] + mesh.pos[3 * j] + mesh.pos[3 * k] >= -1e-6
    }),
    ao = grow({ w: 128, h: 128, d: gauss(a, 1).d }, n)
  b.baseColorTexture = { index: await web(glb, colour, 'mouth-colour', 88) }
  const t = await web(
    glb,
    pack(
      n,
      ao.map((v) => clamp(0.12 + 1.1 * v)),
      rough.d,
      shine.d
    ),
    'mouth-mask',
    Q.mask
  )
  b.metallicRoughnessTexture = { index: t }
  m.occlusionTexture = { index: t }
  b.metallicFactor = 0
  b.roughnessFactor = 1
  spec(glb, m, 1, null, t)
}
async function eye(glb, m, mesh, all, r) {
  const b = m.pbrMetallicRoughness
  b.baseColorTexture = {
    index: await web(glb, iris(await decode(imageOf(glb, b.baseColorTexture)), r.size, r), 'eye-colour', 90)
  }
  b.metallicFactor = 0
  b.roughnessFactor = r.rough
  spec(glb, m, r.specular)
}
async function hair(glb, m, mesh, all, r) {
  const n = r.size,
    N = n * n,
    b = m.pbrMetallicRoughness,
    im = await smooth(imageOf(glb, m.normalTexture), { radius: 3, space: 1.6, range: 0.09, guide: 1, passes: 1 }, n),
    col = await decode(imageOf(glb, b.baseColorTexture)),
    own = [0, 1, 2].map((e) => toLinear(col.d[e])),
    lack = Math.max(0, r.floor - (0.2126 * own[0] + 0.7152 * own[1] + 0.0722 * own[2])),
    lin = own.map((q, e) => q + lack * [1.05, 0.985, 1][e]) // pure black hair can show nothing but reflections, like plastic
  const g = gradientOf(im),
    f = flowOf(g, [
      [6, 1],
      [16, 0.5],
      [42, 0.08],
      [110, 0.01]
    ]),
    a = strands(f, { width: 0.7, length: 34, seed: 1 }).d,
    w = strands(f, { width: 2.4, length: 60, seed: 2 }).d,
    c = cavity(g).d,
    occ = grow({ w: 256, h: 256, d: gauss(openPicture(mesh, all, {}, { size: 256, max: 0.07, rays: 64 }), 1).d }, n),
    used = paint(mesh, new Float32Array(mesh.pos.length / 3), 1, n, { grow: 0 }).inside
  const s = new Float32Array(N),
    v = new Float32Array(N),
    k = new Float32Array(N)
  let sum = 0,
    cnt = 0
  for (let i = 0; i < N; i++) {
    s[i] = (0.55 * a[i] + 0.65 * w[i]) * ss(0.05, 0.45, f.coh[i])
    v[i] = 1 / (1 + Math.exp(3 * (c[i] - 0.25)))
    k[i] = Math.max(0.05, 1 + r.strands * s[i]) * (1 - r.cavity + r.cavity * v[i] * 1.15)
    if (used[i]) {
      sum += k[i]
      cnt++
    }
  }
  const even = (r.colour * cnt) / sum,
    rgb = new Float32Array(N * 3)
  for (let i = 0; i < N; i++) for (let e = 0; e < 3; e++) rgb[3 * i + e] = toSrgb(clamp(lin[e] * k[i] * even))
  b.baseColorTexture = { index: await web(glb, { w: n, h: n, c: 3, d: rgb }, 'hair-colour', Q.colour) }
  const G = Float32Array.from(g.d)
  for (let y = 1; y < n - 1; y++)
    for (let x = 1; x < n - 1; x++) {
      const i = y * n + x
      G[2 * i] += (r.relief * (a[i + 1] - a[i - 1])) / 2
      G[2 * i + 1] += (r.relief * (a[i + n] - a[i - n])) / 2
    }
  m.normalTexture = { index: await web(glb, normalOf({ w: n, h: n, c: 2, d: G }), 'hair-normal', Q.hair), scale: r.bump }
  const h = n / 2,
    half = (src) => resizeBox({ w: n, h: n, c: 1, d: src }, 2).d,
    V = half(v),
    O = half(occ),
    T = half(s),
    t = await web(
      glb,
      pack(
        h,
        V.map((q, i) => (0.25 + 0.75 * q) * O[i] ** 0.8),
        T.map((q, i) => clamp(r.rough + 0.06 * q + 0.2 * (1 - V[i]), 0.25, 1))
      ),
      'hair-mask',
      Q.mask
    )
  b.metallicRoughnessTexture = { index: t }
  m.occlusionTexture = { index: t }
  b.metallicFactor = 0
  b.roughnessFactor = 1
  const mx = Math.max(...lin, 0.02)
  spec(
    glb,
    m,
    r.specular,
    lin.map((q) => 1 + r.tint * (q / mx - 1))
  )
}
async function outfit(glb, m, mesh, all, r) {
  const b = m.pbrMetallicRoughness
  const clothes = mesh.material === 'Wolf3D_Outfit_Top' && Object.keys(DRESSED).find((who) => glb.path.endsWith(`${who}.glb`))
  if (b.baseColorTexture) {
    const im = await smooth(imageOf(glb, b.baseColorTexture), CLOTH)
    for (let i = 0; i < im.d.length; i += 3) {
      const c = [0, 1, 2].map((e) => toLinear(im.d[i + e])),
        k = Math.max(...c)
      if (k > 0.45) for (let e = 0; e < 3; e++) im.d[i + e] = toSrgb((c[e] * (0.45 + ((k - 0.45) * (r.white - 0.45)) / 0.55)) / k)
    } // no cloth is whiter than `white`, or it glows in the app's bloom
    if (clothes) {
      const data = to8(im)
      await dress(DRESSED[clothes], { data, size: im.w }, { bind: IDENTITY, position: mesh.pos, normal: mesh.nor, triangles: mesh.idx, others: { TEXCOORD_0: mesh.uv } })
      im.d = Float32Array.from(data, (v) => v / 255)
    }
    b.baseColorTexture = { index: await web(glb, im, 'cloth-colour', Q.colour) }
  }
  if (m.normalTexture)
    m.normalTexture = {
      ...m.normalTexture,
      index: await web(
        glb,
        await smooth(imageOf(glb, m.normalTexture), { radius: 3, space: 1.6, range: 0.09, guide: 1, passes: 1 }),
        'cloth-normal',
        Q.normal
      )
    }
  let shiny = false // leather, satin or foil, not cloth
  if (b.metallicRoughnessTexture) {
    const im = await decode(imageOf(glb, b.metallicRoughnessTexture))
    if (clothes) dressGloss(DRESSED[clothes], { data: im.d, size: im.w })
    const n = im.w * im.h,
      used = paint(mesh, new Float32Array(mesh.pos.length / 3), 1, im.w, { grow: 0 }).inside,
      g = [],
      me = []
    for (let i = 0; i < n; i++)
      if (used[i]) {
        g.push(im.d[3 * i + 1])
        me.push(im.d[3 * i + 2])
      }
    g.sort((p, q) => p - q)
    me.sort((p, q) => p - q)
    const mid = g[g.length >> 1],
      low = me[Math.floor(me.length * 0.05)],
      up = clamp(r.rough - mid, 0, r.most),
      foil = low > 0.9 && (b.metallicFactor ?? 1) === 1,
      solid = low > 0.9 && !foil // metal 1 everywhere with factor 0.5 is a mistake (cloth trousers); with factor 1 it is the foil jacket
    shiny = mid < 0.6
    for (let i = 0; i < n; i++) {
      im.d[3 * i] = 0
      im.d[3 * i + 1] = clamp(im.d[3 * i + 1] + (foil ? 0.12 : up), 0.2, 1)
      if (solid) im.d[3 * i + 2] = 0
    }
    if (solid) b.metallicFactor = 0
    if (foil) b.baseColorFactor = [r.foil, r.foil, r.foil, 1] // it stays metal but half as bright, or it burns out to white
    b.metallicRoughnessTexture = { index: await web(glb, im, 'cloth-rough', Q.mask) }
  } else b.roughnessFactor = Math.max(r.rough, b.roughnessFactor ?? 1)
  if (!r.cloth) return
  if (shiny) {
    spec(glb, m, r.specular)
    return
  }
  const key = 'cloth_' + r.cloth,
    tile = (glb[key] ??= await web(glb, clothPicture(r.cloth), 'cloth-' + r.cloth, 82)),
    times = density(mesh) / r.tile
  m.occlusionTexture = { ...tiled(glb, tile, times), strength: r.light }
  spec(glb, m, r.specular)
  m.extensions.KHR_materials_specular.specularTexture = tiled(glb, tile, times)
  if (m.normalTexture) m.normalTexture.scale = r.folds
}
const clothPicture = (kind) => {
  const { w, h, d } = level(clothTile(kind), 0.8),
    o = new Float32Array(w * h * 4)
  for (let i = 0; i < d.length; i++) {
    o[4 * i] = o[4 * i + 1] = o[4 * i + 2] = d[i]
    o[4 * i + 3] = clamp(d[i] ** 3, 0.1)
  }
  return { w, h, c: 4, d: o }
}
async function glasses(glb, m, mesh, all, r) {
  const b = m.pbrMetallicRoughness
  if ((m.alphaMode ?? 'OPAQUE') === 'OPAQUE') {
    b.roughnessFactor = r.rough
    return
  }
  const im = await decode(imageOf(glb, b.baseColorTexture), 4)
  let bright = 0,
    count = 0
  const glass = (i) => im.d[i + 3] < 0.9 && im.d[i + 3] > 0.02
  for (let i = 0; i < im.d.length; i += 4)
    if (glass(i)) {
      bright += im.d[i]
      count++
    }
  const clear = bright / count > 0.7
  for (let i = 0; i < im.d.length; i += 4) {
    const a = im.d[i + 3]
    if (!glass(i)) continue
    for (let e = 0; e < 3; e++) im.d[i + e] = clear ? 0.08 : im.d[i + e] * r.tint
    im.d[i + 3] = clear ? r.clear : a * r.alpha
  } // a clear lens is drawn white at 27 %, which looks like milk
  b.baseColorTexture = { index: addTexture(glb, await encode(im, 'png'), 'image/png', 'glasses-colour') }
}
const DO = {
  Wolf3D_Skin: skin,
  Wolf3D_Body: body,
  Wolf3D_Teeth: teeth,
  Wolf3D_Eye: eye,
  Wolf3D_Hair: hair,
  Wolf3D_Outfit_Top: outfit,
  Wolf3D_Outfit_Bottom: outfit,
  Wolf3D_Outfit_Footwear: outfit,
  Wolf3D_Glasses: glasses
}

/** Tops that companion-clothes.mjs changes, by avatar. */
const DRESSED = {
  female_Brit: 'jacket',
  female_Courtney: 'jacket',
  female_Shanee: 'jacket',
  male_Brad: 't_shirt',
  male_Greg: 'jacket',
  'rpm-mixamo-t-posed': 'plain_shirt'
}
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]

/** the same garment picture survives with more colours in another file (same UVs, same triangles) */
const BETTER = {
  female_Ash: { Wolf3D_Outfit_Top: 'male_Jack' },
  female_Cara: { Wolf3D_Outfit_Top: 'male_Jack' },
  male_Greg: { Wolf3D_Outfit_Top: 'female_Courtney' },
  female_Brit: { Wolf3D_Outfit_Top: 'female_Courtney' },
  male_Brad: { Wolf3D_Outfit_Footwear: 'male_Jack' }
}
function borrow(glb) {
  const who = Object.keys(BETTER).find((k) => glb.path.endsWith(`_${k}.glb`))
  for (const [mat, from] of Object.entries(BETTER[who] ?? {})) {
    const other = readGlb(glb.path.replace(who, from)),
      a = glb.json.materials.find((m) => m.name === mat),
      b = other.json.materials.find((m) => m.name === mat)
    for (const at of [
      (m) => m.pbrMetallicRoughness.baseColorTexture,
      (m) => m.pbrMetallicRoughness.metallicRoughnessTexture,
      (m) => m.normalTexture
    ])
      if (at(a) && at(b)) {
        const t = other.json.textures[at(b).index],
          i = other.json.images[t.source]
        at(a).index = addTexture(glb, imageOf(other, at(b)), i.mimeType, i.name)
      }
  }
}
async function improve(glb) {
  borrow(glb)
  if (glb.json.materials.some((m) => m.name === 'Wolf3D_Avatar')) await splitAtlas(glb)
  const all = meshes(glb),
    solid = all.filter((m) => !/Glasses/.test(m.material))
  // The body last: it takes the brightness that the head was given.
  for (const m of [...glb.json.materials].sort((p, q) => /Body/.test(p.name) - /Body/.test(q.name))) {
    const key = Object.keys(DO).find((k) => m.name.startsWith(k))
    if (key)
      await DO[key](
        glb,
        m,
        all.find((q) => q.material === m.name),
        solid,
        RULES[key]
      )
  }
}

const [inPath, outPath] = process.argv.slice(2)
if (!outPath) {
  console.error('usage: node scripts/rpm-materials.mjs <avatar.glb> <avatar.pictures.glb>')
  process.exit(1)
}
const glb = readGlb(inPath)
await improve(glb)
console.log(`${outPath}: ${writeGlb(glb, outPath)} bytes`)
