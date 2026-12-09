/**
 * The badge that tells Companion Avatar's builds apart on one device: the avatar mark, a little smaller and higher,
 * standing on a coloured pill with a short word. scripts/generate-icons.mjs draws the icons from this.
 *
 * The pills match Companion Scan's (scripts/icon-source/badges.mjs in Companion-Scan), so "UNITY" or "WEB" means the
 * same thing under either app. The letters are paths, not a font, so an icon comes out the same on every machine.
 * README.md, "Builds", names each build and shows its icon.
 */

/** Each badged build: the word on its pill, the pill's colour and the letters' colour. */
export const BADGES = {
  web: { text: 'WEB', fill: '#eff0f0', ink: '#041620' },
  unity: { text: 'UNITY', fill: '#5f8a68', ink: '#ffffff' },
}

// Each letter is [width, path]: the path of its strokes' centre lines, 8 units tall and `width` units wide.
// The stroke is 2 units wide with round ends, so a letter covers 10 units by width + 2. Same shapes as Companion Scan's.
const GLYPHS = {
  B: [5, 'M0 0V8H3C4.3 8 5 7.1 5 6S4.3 4 3 4H0M3 4C4.1 4 4.7 3.1 4.7 2S4.1 0 3 0H0'],
  E: [4.6, 'M4.6 0H0V8H4.6M0 4H3.9'],
  I: [0, 'M0 0V8'],
  N: [5.6, 'M0 8V0L5.6 8V0'],
  T: [5.6, 'M0 0H5.6M2.8 0V8'],
  U: [5.6, 'M0 0V5.3C0 7 1.2 8 2.8 8S5.6 7 5.6 5.3V0'],
  W: [8, 'M0 0L2 8L4 2L6 8L8 0'],
  Y: [5.8, 'M0 0L2.9 4.1L5.8 0M2.9 4.1V8'],
}
const STROKE = 2
const SPACE = 1.2

// The design on the mark's own 1024-unit canvas. The mark (apps/mobile/icon/mark.svg) draws the head's top at y 248
// and the shoulders' base at y 840. Badged, it shrinks to MARK.scale and its head moves up to MARK.headTop; the pill
// sits just under the shoulders, like a nameplate. Everything stays inside a centred circle, so a round launcher mask
// cuts nothing: the farthest point, the small orbiting dot, is 0.42 of the side from the centre.
const MARK = { scale: 0.86, headTop: 102 }
const SOURCE_HEAD_TOP = 248
const PILL = { width: 450, height: 174, top: 635, outline: 12 }
// The background gradient's colour behind the pill, so the outline only shows where the pill meets the mark.
const PILL_OUTLINE = '#0d5c65'

/** The word's paths, centred on (x, y), no taller than half the pill and no wider than most of it. */
function word(text, x, y, pillWidth, pillHeight, ink) {
  const letters = [...text].map((letter) => {
    if (!GLYPHS[letter]) throw new Error(`badges: no letter shape for "${letter}"`)
    return GLYPHS[letter]
  })
  const units = letters.reduce((sum, [width]) => sum + width + STROKE, 0) + SPACE * (letters.length - 1)
  const unit = Math.min((pillHeight * 0.52) / 10, (pillWidth * 0.82) / units)
  let left = x - (units * unit) / 2
  const paths = letters.map(([width, d]) => {
    const path = `<path transform="translate(${(left + (STROKE / 2) * unit).toFixed(3)} ${(y - 4 * unit).toFixed(3)}) scale(${unit.toFixed(5)})" d="${d}"/>`
    left += (width + STROKE + SPACE) * unit
    return path
  })
  return `<g fill="none" stroke="${ink}" stroke-width="${STROKE}" stroke-linecap="round" stroke-linejoin="round">${paths.join('')}</g>`
}

/**
 * The badged design as SVG markup on the 1024-unit canvas, without a background or an <svg> wrapper. `mark` is
 * mark.svg's inner markup.
 */
export function badgedDesign(mark, name) {
  const badge = BADGES[name]
  if (!badge) throw new Error(`badges: no badge named "${name}"`)
  const x = 512 - 512 * MARK.scale
  const y = MARK.headTop - SOURCE_HEAD_TOP * MARK.scale
  return `<g transform="translate(${x.toFixed(3)} ${y.toFixed(3)}) scale(${MARK.scale})">${mark}</g>`
    + `<rect x="${(1024 - PILL.width) / 2}" y="${PILL.top}" width="${PILL.width}" height="${PILL.height}" rx="${PILL.height / 2}"`
    + ` fill="${badge.fill}" stroke="${PILL_OUTLINE}" stroke-width="${PILL.outline}"/>`
    + word(badge.text, 512, PILL.top + PILL.height / 2, PILL.width, PILL.height, badge.ink)
}
