/**
 * The app icons scripts/generate-icons.mjs draws: each is where its app looks for it and as large as it says, the
 * store icons carry no alpha channel, and the builds that share a device wear their own badge
 * (scripts/icon-source/badges.mjs): "Avatar Web" WEB, "Avatar Unity" UNITY, the mark and its pill centred top to
 * bottom. README.md, "Builds", names them.
 */
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BADGES, badgedDesign } from './icon-source/badges.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const bytes = (path) => readFileSync(join(ROOT, path))
const json = (path) => JSON.parse(readFileSync(join(ROOT, path), 'utf8'))

/** Width, height and whether the PNG has an alpha channel, from its IHDR chunk. */
function png(path) {
  const data = bytes(path)
  expect(data.subarray(1, 4).toString('latin1'), `${path} is not a PNG`).toBe('PNG')
  const colourType = data[25]
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20), alpha: colourType === 4 || colourType === 6 }
}

// generate-icons.mjs draws with librsvg and ImageMagick. Without them, the check of the drawn design is skipped.
const CAN_DRAW = ['rsvg-convert', 'magick'].every((tool) => {
  try {
    execFileSync(tool, ['--version'], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
})

/** A source SVG's markup without its <svg> wrapper, as generate-icons.mjs places it on its canvas. */
function inner(file) {
  const svg = readFileSync(join(ROOT, 'apps/mobile/icon', file), 'utf8')
  return svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'))
}

/** Markup on the 1024-unit canvas, drawn `side` px square as generate-icons.mjs draws it: RGBA, 4 bytes a pixel. */
function draw(markup, side) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 1024 1024">${markup}</svg>`
  const drawn = execFileSync('rsvg-convert', ['-w', String(side), '-h', String(side), '-f', 'png'], { input: svg })
  return execFileSync('magick', ['png:-', '-depth', '8', 'rgba:-'], { input: drawn, maxBuffer: 5 * side * side })
}

// A pixel of a design shows when, drawn over the background, its colour is more than this far from the background's
// (RGB distance, 255 a channel). The pill's outline is the colour behind the pill and comes within about 22 of it; the
// faintest part that shows, the UNITY pill, is more than 70 away.
const SHOWS = 40

const ANDROID_RES = 'apps/mobile/android/app/src/main/res'
const LEGACY = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
const FOREGROUND = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }

// Opaque icons: the App Store and Google Play refuse alpha, iOS draws it black, and visionOS composites its own.
const OPAQUE = {
  'apps/mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png': 1024,
  'apps/mobile/icon/play-store-512.png': 512,
  'apps/web/public/icons/apple-touch-icon-180.png': 180,
  'apps/web/public/icons/icon-maskable-512.png': 512,
  'apps/vision-pro/public/icons/icon192.png': 192,
  'apps/vision-pro/public/icons/icon512.png': 512,
  'apps/vision-pro/public/icons/icon1024.png': 1024,
  'apps/vision-pro/public/icons/icon1024maskable.png': 1024,
  ...Object.fromEntries(Object.entries(LEGACY).map(([density, size]) => [`${ANDROID_RES}/mipmap-${density}/ic_launcher.png`, size])),
}

// Icons with transparent corners or surroundings.
const TRANSPARENT = {
  'apps/web/public/icons/icon-192.png': 192,
  'apps/web/public/icons/icon-512.png': 512,
  'apps/web/public/icons/icon-web-192.png': 192,
  'apps/web/public/icons/icon-web-512.png': 512,
  'apps/desktop/app-icon.png': 1024,
  'snap/gui/icon.png': 512,
  'docs/images/builds/avatar.png': 128,
  'docs/images/builds/avatar-web.png': 128,
  'docs/images/builds/avatar-unity.png': 128,
  ...Object.fromEntries(Object.entries(LEGACY).map(([density, size]) => [`${ANDROID_RES}/mipmap-${density}/ic_launcher_round.png`, size])),
  ...Object.fromEntries(Object.entries(FOREGROUND).map(([density, size]) => [`${ANDROID_RES}/mipmap-${density}/ic_launcher_foreground.png`, size])),
}

describe('the app icons', () => {
  it('are opaque where a store or platform needs it, and the size each app expects', () => {
    for (const [path, size] of Object.entries(OPAQUE)) {
      expect(png(path), path).toEqual({ width: size, height: size, alpha: false })
    }
  })

  it('keep their transparent corners where the icon is rounded or round', () => {
    for (const [path, size] of Object.entries(TRANSPARENT)) {
      expect(png(path), path).toEqual({ width: size, height: size, alpha: true })
    }
  })

  it('give the installed web app and the Unity builds badges of their own', () => {
    const plain = bytes('docs/images/builds/avatar.png')
    const web = bytes('docs/images/builds/avatar-web.png')
    const unity = bytes('docs/images/builds/avatar-unity.png')
    expect(web.equals(plain)).toBe(false)
    expect(unity.equals(plain)).toBe(false)
    expect(unity.equals(web)).toBe(false)
    expect(bytes('apps/web/public/icons/icon-web-512.png').equals(bytes('apps/web/public/icons/icon-512.png'))).toBe(false)
  })

  it.skipIf(!CAN_DRAW)('centre what shows of each badged design top to bottom, and keep all of it inside the circle a round mask leaves', () => {
    const side = 1024
    const background = draw(inner('background.svg'), side)
    for (const badge of Object.keys(BADGES)) {
      const design = draw(badgedDesign(inner('mark.svg'), badge), side)
      expect(design.length).toBe(4 * side * side)
      let top = side
      let bottom = -1
      let farthest = 0
      for (let i = 0; i < side * side; i++) {
        const alpha = design[4 * i + 3] / 255
        if (!alpha) continue
        const x = i % side
        const y = (i - x) / side
        farthest = Math.max(farthest, Math.hypot(Math.max(x + 1 - side / 2, side / 2 - x), Math.max(y + 1 - side / 2, side / 2 - y)))
        // Over the background, the pixel moves from the background's colour by its alpha times their difference.
        const at = 4 * i
        const away = alpha * Math.hypot(design[at] - background[at], design[at + 1] - background[at + 1], design[at + 2] - background[at + 2])
        if (away <= SHOWS) continue
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
      // As much room above the mark's highest point, the orbiting dot, as under the foot of the pill's fill.
      const above = top
      const below = side - 1 - bottom
      expect(Math.abs(above - below), `${badge}: ${above} px above what shows, ${below} px under it`).toBeLessThanOrEqual(1)
      expect(farthest, `${badge}: drawn ${farthest.toFixed(1)} px from the centre`).toBeLessThan(side / 2)
    }
  }, 30_000)

  it('show the phone apps, Vision Pro and the desktop app the plain mark: each is the one "Avatar" on its device', () => {
    // The same 512 px design, drawn square for Google Play and Vision Pro.
    expect(bytes('apps/vision-pro/public/icons/icon512.png').equals(bytes('apps/mobile/icon/play-store-512.png'))).toBe(true)
    // The same rounded design for the desktop app's Linux snap and the browser tab.
    expect(bytes('snap/gui/icon.png').equals(bytes('apps/web/public/icons/icon-512.png'))).toBe(true)
  })

  it('give the desktop app every icon file tauri.conf.json lists', () => {
    const config = json('apps/desktop/src-tauri/tauri.conf.json')
    for (const icon of config.bundle.icon) expect(bytes(`apps/desktop/src-tauri/${icon}`).length, icon).toBeGreaterThan(0)
    expect(png('apps/desktop/src-tauri/icons/128x128@2x.png')).toEqual({ width: 256, height: 256, alpha: true })
  })

  it('are all drawn by pnpm gen-icons', () => {
    expect(json('package.json').scripts['gen-icons']).toBe('node scripts/generate-icons.mjs')
    const generator = readFileSync(join(ROOT, 'scripts/generate-icons.mjs'), 'utf8')
    for (const path of [...Object.keys(OPAQUE), ...Object.keys(TRANSPARENT)]) {
      const file = path.split('/').pop()
      expect(generator.includes(file) || /mipmap-\$\{density\}/.test(generator), `${path} is not drawn by the generator`).toBe(true)
    }
  })
})
