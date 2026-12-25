#!/usr/bin/env node
/**
 * Dyes the clothes of some of the Microsoft Rocketbox people, for a second outfit each. It needs dwebp and cwebp.
 *
 *   node scripts/avatars/outfits.mjs
 *
 * Only the picture of the clothes changes, and only where it has the garment's own colour, so skin, hair and eyes stay
 * as they are. An outfit's file holds that one picture and takes everything else from the person's own file beside it,
 * which makes it 600 KB instead of 4 MB, and quick to change into.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { readGlb, writeVariant } from './glb.mjs'

const people = fileURLToPath(new URL('../../assets/avatars/rocketbox/', import.meta.url))

/**
 * `cloth` is the garment's colour in the picture, and after that its colour in the deepest folds where that differs.
 * `dye` is what the first of them becomes, and `reach` how far from any of them a colour may be and still be cloth.
 * For a garment whose colour is found elsewhere too, `within` are the parts of the picture that it is in, as fractions
 * of its sides, and `under` leaves out what is lighter.
 */
const OUTFITS = [
  {
    file: 'Female_Adult_01.rust-01.glb',
    cloth: ['#168a88', '#073d3c'],
    dye: '#a4472c',
    reach: 0.09,
    within: [
      [0.3, 0, 0.7, 1],
      [0, 0.2, 1, 0.56]
    ]
  },
  {
    file: 'Female_Adult_09.plum-02.glb',
    cloth: ['#22606c', '#0b3a44'],
    dye: '#5a2c45',
    reach: 0.075,
    within: [
      [0.3, 0, 0.7, 1],
      [0, 0.2, 1, 0.56]
    ]
  },
  {
    file: 'Male_Adult_07.navy-02.glb',
    cloth: ['#4b4b46'],
    dye: '#1d2840',
    reach: 0.07,
    under: 0.6,
    within: [
      [0.28, 0, 0.72, 0.83],
      [0, 0.43, 0.28, 0.85],
      [0.72, 0.43, 1, 0.85]
    ]
  },
  {
    file: 'Male_Adult_13.blue-01.glb',
    cloth: ['#6c6c6c'],
    dye: '#2a4b74',
    reach: 0.06,
    under: 0.72,
    within: [
      [0.31, 0, 0.69, 0.98],
      [0, 0.44, 0.31, 0.87],
      [0.69, 0.44, 1, 0.87]
    ]
  }
]

const toLinear = (value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
const fromLinear = (value) => (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055)
const linearOf = Float64Array.from({ length: 256 }, (_, value) => toLinear(value / 255))
const parse = (hex) => [1, 3, 5].map((i) => linearOf[parseInt(hex.slice(i, i + 2), 16)])
const brightness = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** A colour in OKLab, with its tint divided by its lightness, so that a fold in the shade has the tint of the cloth. */
function tint([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const light = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  return {
    light,
    a: (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s) / (light || 1),
    b: (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s) / (light || 1)
  }
}

/** 0 up to `from`, 1 from `to` on, and smooth between. */
const ramp = (value, from, to) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

/** Dyes a picture, given as rows of red, green and blue bytes, in place. The cloth keeps its own folds and weave. */
function dyeing(pixels, width, height, { cloth, dye, reach, within = [[0, 0, 1, 1]], under = 1 }) {
  const old = brightness(parse(cloth[0]))
  const fresh = parse(dye)
  const own = cloth.map((colour) => tint(parse(colour)))
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [u, v] = [x / width, y / height]
      if (!within.some(([left, top, right, bottom]) => u >= left && u < right && v >= top && v < bottom))
        continue
      const i = (y * width + x) * 3
      const colour = [linearOf[pixels[i]], linearOf[pixels[i + 1]], linearOf[pixels[i + 2]]]
      const { light, a, b } = tint(colour)
      const apart = Math.min(...own.map((sample) => Math.hypot(a - sample.a, b - sample.b)))
      const share = (1 - ramp(apart, reach * 0.6, reach)) * (1 - ramp(light, under, under + 0.08))
      const shade = brightness(colour) / old
      for (const c of [0, 1, 2]) {
        const value = colour[c] + (fresh[c] * shade - colour[c]) * share
        pixels[i + c] = Math.round(fromLinear(Math.min(1, value)) * 255)
      }
    }
}

/** Red, green and blue bytes from and to a picture's file. */
function repaint(webp, outfit) {
  const scratch = mkdtempSync(join(tmpdir(), 'outfit-'))
  const at = (name) => join(scratch, name)
  try {
    writeFileSync(at('old.webp'), webp)
    execFileSync('dwebp', ['-quiet', at('old.webp'), '-ppm', '-o', at('cloth.ppm')])
    const picture = readFileSync(at('cloth.ppm'))
    const [header, width, height] = picture.toString('latin1', 0, 32).match(/^P6\s(\d+)\s(\d+)\s255\s/)
    dyeing(picture.subarray(header.length), Number(width), Number(height), outfit)
    writeFileSync(at('cloth.ppm'), picture)
    execFileSync('cwebp', [
      '-quiet',
      '-q',
      '88',
      '-m',
      '6',
      '-sharp_yuv',
      at('cloth.ppm'),
      '-o',
      at('new.webp')
    ])
    return readFileSync(at('new.webp'))
  } finally {
    rmSync(scratch, { recursive: true })
  }
}

for (const outfit of OUTFITS) {
  const base = readGlb(join(people, `${outfit.file.split('.')[0]}.hd.glb`))
  const view = base.gltf.images.find(({ name }) => /_body_color$/.test(name)).bufferView
  const { byteOffset, byteLength } = base.gltf.bufferViews[view]
  const bytes = repaint(base.bin.subarray(byteOffset, byteOffset + byteLength), outfit)
  writeVariant(join(people, outfit.file), base, {}, { view, bytes })
}
