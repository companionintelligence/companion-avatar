#!/usr/bin/env node
/**
 * Draws every Companion Avatar app icon from its two sources, so the phone apps, the installed web app, Vision Pro,
 * the desktop app and the Unity builds ship one design:
 *
 *   pnpm gen-icons                       # every icon in this repository
 *   pnpm gen-icons --unity <file.png>    # also the Unity builds' icon, for companion-unity's Assets/Build/Icons/avatar.png
 *
 * The sources are apps/mobile/icon/background.svg (the teal gradient) and mark.svg (the head and shoulders with two
 * orbit rings). The phone and desktop apps ("Companion Avatar") and Vision Pro ("Avatar") wear the mark alone. Each
 * other build adds a badge (scripts/icon-source/badges.mjs), so builds on one device can be told apart: the installed
 * web app is "Avatar Web" and the Unity builds are "Avatar Unity". README.md, "Builds", names each of them.
 *
 * Needs librsvg (rsvg-convert) and ImageMagick (magick), which the icons always needed, and the desktop app's Tauri
 * CLI for the .icns and .ico. Store icons carry no alpha channel, and every PNG is written without metadata, so the
 * same sources give the same bytes.
 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { badgedDesign } from './icon-source/badges.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCES = join(ROOT, 'apps/mobile/icon')

/** A source SVG's markup without its <svg> wrapper, so it can be placed on another canvas. */
function inner(file) {
  const svg = readFileSync(join(SOURCES, file), 'utf8')
  return svg.slice(svg.indexOf('>', svg.indexOf('<svg')) + 1, svg.lastIndexOf('</svg>'))
}
const BACKGROUND = inner('background.svg')
const MARK = inner('mark.svg')

// A rounded icon's corner radius on the 1024-unit canvas, the same as apps/web/public/icons/avatar-icon.svg.
const RADIUS = 229

/**
 * One icon as SVG. `badge` names a design in badges.mjs; without one it is the plain mark. `shape` is `square` (full
 * bleed), `rounded` or `round`, and outside a rounded or round shape the image is transparent. `background: false`
 * draws the design alone, for Android's adaptive foreground. `inset` shrinks the design towards the centre, for the
 * icons a launcher crops.
 */
export function iconSvg({ size, badge, shape = 'square', background = true, inset = 1 }) {
  const design = badge ? badgedDesign(MARK, badge) : MARK
  const shift = 512 * (1 - inset)
  const body = (background ? BACKGROUND : '') + `<g transform="translate(${shift} ${shift}) scale(${inset})">${design}</g>`
  const clip = shape === 'rounded' ? `<rect width="1024" height="1024" rx="${RADIUS}"/>`
    : shape === 'round' ? '<circle cx="512" cy="512" r="512"/>'
      : null
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">`
    + (clip ? `<defs><clipPath id="shape">${clip}</clipPath></defs><g clip-path="url(#shape)">${body}</g>` : body)
    + '</svg>'
}

/** Renders an icon to PNG: opaque RGB when `opaque`, else RGBA. */
function png(icon) {
  const rgba = execFileSync('rsvg-convert', ['-w', String(icon.size), '-h', String(icon.size), '-f', 'png'], { input: iconSvg(icon) })
  const type = icon.opaque ? ['-alpha', 'off', '-define', 'png:color-type=2'] : ['-define', 'png:color-type=6']
  return execFileSync('magick', ['png:-', '-strip', ...type, 'png:-'], { input: rgba, maxBuffer: 64 * 1024 * 1024 })
}

// Opaque, full-bleed square icons: the stores and iOS want no transparency and round the corners themselves.
const square = (out, size, badge, inset) => ({ out, size, badge, inset, opaque: true })
// Rounded icons with transparent corners: browser tabs, the web app's "any" icons, desktop and the README.
const rounded = (out, size, badge) => ({ out, size, badge, shape: 'rounded' })

const WEB = 'apps/web/public/icons'
const VISION = 'apps/vision-pro/public/icons'
const ANDROID_RES = 'apps/mobile/android/app/src/main/res'
const LEGACY = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
const FOREGROUND = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 }

const TARGETS = [
  // The browser tab's icon is the plain mark. The installed web app, "Avatar Web", wears the WEB badge: the
  // manifest's icons and the iOS home screen's. Maskable icons are cropped to a circle or squircle, so the whole
  // design sits inside the central 80 %.
  rounded(`${WEB}/icon-192.png`, 192),
  rounded(`${WEB}/icon-512.png`, 512),
  rounded(`${WEB}/icon-web-192.png`, 192, 'web'),
  rounded(`${WEB}/icon-web-512.png`, 512, 'web'),
  square(`${WEB}/icon-maskable-512.png`, 512, 'web', 0.7),
  square(`${WEB}/apple-touch-icon-180.png`, 180, 'web'),

  // "Avatar" on iPhone and iPad. Xcode makes the other sizes from the one 1024 image.
  square('apps/mobile/ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', 1024),

  // "Avatar" on Android: the legacy square and round icons for API 24 and 25, and the adaptive foreground, whose mark
  // stays inside the 66 dp safe circle of its 108 dp canvas. values/ic_launcher_background.xml is the background.
  ...Object.entries(LEGACY).flatMap(([density, size]) => [
    square(`${ANDROID_RES}/mipmap-${density}/ic_launcher.png`, size),
    { out: `${ANDROID_RES}/mipmap-${density}/ic_launcher_round.png`, size, shape: 'round' },
  ]),
  ...Object.entries(FOREGROUND).map(([density, size]) => (
    { out: `${ANDROID_RES}/mipmap-${density}/ic_launcher_foreground.png`, size, background: false, inset: 0.76 })),
  // Google Play's listing icon: 512 px, opaque. Play rounds the corners.
  square('apps/mobile/icon/play-store-512.png', 512),

  // "Avatar" on Vision Pro. visionOS masks the icon to a circle.
  square(`${VISION}/icon192.png`, 192),
  square(`${VISION}/icon512.png`, 512),
  square(`${VISION}/icon1024.png`, 1024),
  square(`${VISION}/icon1024maskable.png`, 1024, undefined, 0.8),

  // "Avatar" on macOS, Windows and Linux. The Tauri CLI makes the platform sizes from app-icon.png (below).
  rounded('apps/desktop/app-icon.png', 1024),
  rounded('snap/gui/icon.png', 512),

  // The pictures in README.md's table of builds.
  rounded('docs/images/builds/avatar.png', 128),
  rounded('docs/images/builds/avatar-web.png', 128, 'web'),
  rounded('docs/images/builds/avatar-unity.png', 128, 'unity'),
]

// The desktop icon files tauri.conf.json lists, plus the 64 px and 512 px PNGs the Linux bundles read.
const DESKTOP_ICONS = ['32x32.png', '64x64.png', '128x128.png', '128x128@2x.png', 'icon.png', 'icon.icns', 'icon.ico']

function write(out, bytes) {
  const file = resolve(ROOT, out)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, bytes)
  console.log(`${out}  ${bytes.length} bytes`)
}

for (const tool of ['rsvg-convert', 'magick']) {
  try {
    execFileSync(tool, ['--version'], { stdio: 'ignore' })
  } catch {
    throw new Error(`generate-icons: ${tool} is not installed (macOS: brew install librsvg imagemagick)`)
  }
}

const args = process.argv.slice(2)
const unityAt = args.indexOf('--unity')
if (unityAt >= 0 && !args[unityAt + 1]) throw new Error('generate-icons: --unity needs a file path')

for (const icon of TARGETS) write(icon.out, png(icon))

// The plain favicon of the Vision Pro web layer, as SVG.
write(`${VISION}/icon.svg`, Buffer.from(`${iconSvg({ size: 1024, shape: 'rounded' })}\n`))

// The desktop app's platform icons, from app-icon.png. `tauri icon` also writes Windows Store tiles and mobile sizes
// this app does not use, so it writes into a scratch folder and only the listed files are kept.
const tauri = join(ROOT, 'apps/desktop/node_modules/.bin/tauri')
if (!existsSync(tauri)) throw new Error('generate-icons: the desktop app\'s Tauri CLI is missing; run pnpm install first')
const scratch = mkdtempSync(join(tmpdir(), 'avatar-icons-'))
try {
  execFileSync(tauri, ['icon', join(ROOT, 'apps/desktop/app-icon.png'), '--output', scratch], { stdio: 'ignore' })
  for (const file of DESKTOP_ICONS) {
    copyFileSync(join(scratch, file), join(ROOT, 'apps/desktop/src-tauri/icons', file))
    console.log(`apps/desktop/src-tauri/icons/${file}  from app-icon.png`)
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}

// "Avatar Unity" (companion-unity), opaque like the store icons: Unity uses one image for every platform.
if (unityAt >= 0) write(args[unityAt + 1], png(square(args[unityAt + 1], 1024, 'unity')))
