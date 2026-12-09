/**
 * The app icons scripts/generate-icons.mjs draws: each is where its app looks for it and as large as it says, the
 * store icons carry no alpha channel, and the builds that share a device wear their own badge
 * (scripts/icon-source/badges.mjs): "Avatar Web" WEB, "Avatar Unity" UNITY. README.md, "Builds", names them.
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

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
