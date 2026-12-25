#!/usr/bin/env node
/**
 * Photographs every avatar for the settings: one frame, one light, one backdrop. It takes the pictures in the app's own
 * capture page, so it needs a dev server (`pnpm dev:web`), and it needs cwebp.
 *
 *   node scripts/avatars/portraits.mjs [address of the server] [name …]
 *
 * With names it takes only those again. Every avatar has to be there in the end: a test looks for each picture.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = fileURLToPath(new URL('../../', import.meta.url))
const source = `/@fs${root}packages/core/src/`
const [server = 'http://127.0.0.1:5173', ...only] = process.argv.slice(2)

const width = 160
const height = 200
/** Between dark hair and fair hair, and dark enough for an orb to glow on. */
const backdrop = 'radial-gradient(circle at 50% 38%, #56696d, #27373b 75%)'

const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu'] })
const page = await browser.newPage({ viewport: { width: width * 2, height: height * 2 } })
// Without the server's socket, a file saved half-way through does not reload the page.
await page.routeWebSocket(/.*/, () => {})
await page.addInitScript(() => {
  // three.js announces every scene to its devtools. The one React draws leads to the camera and the renderer.
  const scenes = []
  window.__THREE_DEVTOOLS__ = new EventTarget()
  window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail }) => detail.isScene && scenes.push(detail))
  window.stage = () => scenes.map((scene) => scene.__r3f?.root).find(Boolean)
  // An avatar that has arrived stays out of sight until the graphics card has all of it, and the body of a drawn one
  // comes later than the shape that takes a tap, which nobody sees.
  const inSight = (node) => node.visible && (node.material?.colorWrite || node.children.some(inSight))
  window.canSeeAvatar = () => window.__avatarLoaded && inSight(window.stage().getState().scene)
})

/** Lets some time pass in the scene, then takes its picture: the eyes always in the same place, a head always as big. */
async function pose({ namedEyes, studioScene, seconds }) {
  const { namedEyeNodes } = await import(namedEyes)
  const { studio } = await import(studioScene)
  // They greet when they arrive, some for ten seconds. Here they only stand.
  const { captureClip, listClips } = window.__harness
  await captureClip(listClips().find((clip) => /idle/i.test(clip)))
  const { setFrameloop, clock } = window.stage().getState()
  setFrameloop('never')
  for (let now = clock.elapsedTime, end = now + seconds; now < end; now += 1 / 30)
    window.stage().getState().advance(now)

  const { scene, camera, gl } = window.stage().getState()
  scene.updateMatrixWorld(true)
  let head
  const point = scene.position.clone()
  scene.traverse((node) => (head ??= node.isBone && /head(_m)?$/i.test(node.name) ? node : undefined))
  if (head) {
    const { x, y, z } = head.getWorldPosition(point)
    let top = y
    scene.traverse((mesh) => {
      if (!mesh.isSkinnedMesh || !mesh.visible) return
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld)
        if (Math.hypot(point.x - x, point.z - z) < 0.2) top = Math.max(top, point.y)
      }
    })
    const eyes = namedEyeNodes(head).filter((node) => node.isBone)
    const heights = eyes.map((eye) => eye.getWorldPosition(point).y)
    // A head in a helmet has no eyes. They would be a little under half-way up.
    const eyeLine = eyes.length
      ? heights.reduce((sum, each) => sum + each) / eyes.length
      : y + (top - y) * 0.45

    const tall = (top - eyeLine) / 0.25
    const aim = eyeLine - tall * 0.12
    camera.fov = 20
    camera.updateProjectionMatrix()
    camera.position.set(x, aim, z + tall / 2 / Math.tan(Math.PI / 18))
    camera.lookAt(x, aim, z)
  }
  // This page has more of the studio’s light than the app, enough to burn out a white shirt.
  scene.environmentIntensity = studio.look.iblIntensity
  gl.render(scene, camera)
}

const scratch = mkdtempSync(join(tmpdir(), 'portraits-'))
try {
  await page.goto(`${server}/harness.html?shot=face&bg=transparent&d=1.4&fov=20`)
  await page.addStyleTag({ content: `html, body, #root { background: ${backdrop} !important }` })
  await page.waitForFunction(() => window.__harnessReady)

  const avatars = await page.evaluate(async (file) => {
    const { CAST, ROSTER, portraitOf } = await import(file)
    const listed = [
      ...ROSTER.flatMap((shelf) => shelf.avatars),
      ...CAST.flatMap(({ outfits }) => outfits ?? [])
    ]
    return listed
      .map(({ name, source }) => ({ name, source, file: portraitOf(source) }))
      .filter((each) => each.file)
  }, `${source}services/characters/index.ts`)

  for (const { name, source: avatar, file } of avatars) {
    if (only.length && !only.includes(name)) continue
    await page.evaluate((avatar) => {
      window.stage().getState().setFrameloop('always')
      // Not in the middle of a blink.
      window.__harness.setMorph({ eyeBlinkLeft: 0, eyeBlinkRight: 0 })
      window.__harness.selectAvatar(avatar)
    }, avatar)
    await page.waitForFunction(() => window.canSeeAvatar())
    // Long enough for hair and clothes to hang still.
    await page.evaluate(pose, {
      namedEyes: `${source}services/emote/modules/faceFrame.ts`,
      studioScene: `${source}components/scene/environment/scenes/studio.ts`,
      seconds: 3
    })
    const taken = join(scratch, 'portrait.png')
    await page.screenshot({ path: taken })
    const portrait = join(root, file)
    mkdirSync(dirname(portrait), { recursive: true })
    const size = ['-resize', width, height, '-q', 90, '-m', 6, '-sharp_yuv']
    execFileSync('cwebp', ['-quiet', ...size.map(String), taken, '-o', portrait])
    console.log(`${name}: ${basename(portrait)}, ${(statSync(portrait).size / 1024).toFixed(1)} KiB`)
  }
} finally {
  rmSync(scratch, { recursive: true })
  await browser.close()
}
