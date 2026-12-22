#!/usr/bin/env node
/**
 * Photographs every scene for its card in the gallery: as it opens, with its host, and without the page's controls. It
 * takes the pictures in the app itself, so it needs a dev server (`pnpm dev:web`), and it needs cwebp.
 *
 *   node scripts/rooms/cards.mjs [address of the server] [scene …]
 *
 * With scenes, as their addresses spell them, it takes only those again. Every scene has to have a card in the end: a
 * test looks for each.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../../', import.meta.url))
const [server = 'http://127.0.0.1:5173', ...only] = process.argv.slice(2)

const width = 640
const height = 400
/** The most a card may weigh, bytes. */
const heaviest = 36_000

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] })
const scratch = mkdtempSync(join(tmpdir(), 'cards-'))

/** Nothing but the picture, out to its corners, and at once: the page's own buttons fade. */
const bare = `
  #root * { border: 0 !important; border-radius: 0 !important; transition: none !important }
  #root *:not(:has(canvas), canvas) { visibility: hidden !important }
`

/** Opens the page at a scene, once its room and somebody in it can be seen. */
async function open({ id, room }) {
  const page = await browser.newPage({ viewport: { width: width * 2, height: height * 2 } })
  // Without the server's socket, a file saved half-way through does not reload the page.
  await page.routeWebSocket(/.*/, () => {})
  await page.addInitScript(() => {
    localStorage.setItem('ci_avatar_onboarded', 'true')
    // Whoever the visitor chose stands in a scene without a host. On its card that is our own figure.
    localStorage.setItem('ci_avatar_selected_model', '/assets/avatars/ci-companion-teal-01.glb')
    // three.js announces every scene to its devtools. The one React draws leads to the camera and the renderer.
    const scenes = []
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.__THREE_DEVTOOLS__.addEventListener(
      'observe',
      ({ detail }) => detail.isScene && scenes.push(detail)
    )
    window.stage = () => scenes.map((scene) => scene.__r3f?.root).find(Boolean)
  })
  await page.goto(`${server}/?env=${id}`)
  await page.waitForFunction(
    (groups) => {
      const scene = window.stage()?.getState().scene
      return groups.every((group) => {
        let drawn = false
        scene?.getObjectByName(group)?.traverseVisible((node) => (drawn ||= node.isMesh))
        return drawn
      })
    },
    ['scene-avatar', ...(room ? ['scene-room'] : [])]
  )
  await page.waitForLoadState('networkidle')
  return page
}

/** Saves a picture as a card, as good as it can be for its weight. */
function save(picture, card) {
  mkdirSync(dirname(card), { recursive: true })
  const size = ['-resize', width, height, '-m', 6, '-sharp_yuv'].map(String)
  for (let quality = 90; quality > 0; quality -= 4) {
    execFileSync('cwebp', ['-quiet', ...size, '-q', String(quality), picture, '-o', card])
    if (statSync(card).size <= heaviest) return quality
  }
}

/** Lets time pass in the scene. */
function wait(seconds) {
  const { setFrameloop, clock } = window.stage().getState()
  setFrameloop('never')
  for (let now = clock.elapsedTime, end = now + seconds; now < end; now += 1 / 30)
    window.stage().getState().advance(now)
}

try {
  const first = await open({ id: 'none' })
  const scenes = await first.evaluate(async (file) => {
    const { SCENES } = await import(file)
    return SCENES.map(({ id, room }) => ({ id, room }))
  }, `/@fs${root}packages/core/src/components/scene/environment/scenes/index.ts`)
  await first.close()

  for (const { id, room } of scenes) {
    if (only.length && !only.includes(id)) continue
    const page = await open({ id, room })
    // Long enough for the wave they greet with to be over.
    await page.evaluate(wait, 9)
    const message = page.getByPlaceholder('Type your message here...')
    await message.fill('Look at me')
    await message.press('Enter')
    await page.addStyleTag({ content: bare })
    // The hands may answer that first. The eyes stay for longer.
    await page.evaluate(wait, 4)
    const taken = join(scratch, `${id}.png`)
    await page.screenshot({ path: taken })
    await page.close()

    const card = join(root, 'assets/environments', id, 'card.webp')
    const quality = save(taken, card)
    console.log(`${id}: ${(statSync(card).size / 1024).toFixed(1)} KiB at quality ${quality}`)
  }
} finally {
  rmSync(scratch, { recursive: true })
  await browser.close()
}
