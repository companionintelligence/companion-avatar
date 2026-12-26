#!/usr/bin/env node
/** Capture a repeatable avatar A* walk in the real web harness. */
import { chromium } from 'playwright'
import { mkdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputDir = join(repoRoot, 'docs/qa/avatar-ux-2026-12-01')
const origin = process.env.AVATAR_CAPTURE_URL || 'http://127.0.0.1:5173'
const width = 1440
const height = 900
mkdirSync(outputDir, { recursive: true })

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: 1,
  recordVideo: { dir: outputDir, size: { width, height } }
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))

try {
  await page.goto(`${origin}/harness.html?walk=astar&avatar=Lena`, {
    waitUntil: 'domcontentloaded',
    timeout: 30_000
  })
  await page.waitForFunction(() => window.__harnessReady && window.__avatarLoaded, null, { timeout: 30_000 })
  await page.waitForTimeout(1_000)

  const initial = await page.evaluate(() => ({
    avatar: window.__harness?.currentAvatar?.(),
    clips: window.__harness?.listClips?.()
  }))
  if (initial.avatar !== '/assets/avatars/vrm/sportwoman.vrm' || !initial.clips?.includes('idle_loop')) {
    throw new Error(`Expected the full-body Lena VRM with its idle VRMA catalog; received ${JSON.stringify(initial)}`)
  }

  const prepared = await page.evaluate(() => window.__harness?.prepareAStarWalk?.())
  if (!prepared) throw new Error('The avatar rig could not be prepared for the A* route.')
  await page.waitForTimeout(350)

  const video = page.video()
  const startBounds = await page.evaluate(() => window.__harness?.avatarScreenBounds?.())
  const headIsFramed = (bounds) => {
    const [x, y, z] = bounds?.headInCamera ?? []
    return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)
      && Math.abs(x) <= 1 && Math.abs(y) <= 1 && z >= -1 && z <= 1
  }
  if (!startBounds?.visible || !headIsFramed(startBounds)) {
    throw new Error(`Avatar head is outside the camera frustum at route start: ${JSON.stringify({ prepared, startBounds })}`)
  }
  await page.screenshot({ path: join(outputDir, 'astar-walk-lena-overview.png') })

  await page.getByRole('button', { name: 'Run A* walking route' }).click()
  await page.getByRole('status').filter({ hasText: 'Walking A* route' }).waitFor({ timeout: 5_000 })
  const startProgress = await page.evaluate(() => window.__harness?.walkAStarProgress?.())
  await page.waitForTimeout(2_500)
  const progress = await page.evaluate(() => window.__harness?.walkAStarProgress?.())
  const midBounds = await page.evaluate(() => window.__harness?.avatarScreenBounds?.())
  if (!progress || Math.abs(progress.x + 2.6) < 0.1) {
    throw new Error(`The avatar did not make measurable route progress: ${JSON.stringify(progress)}`)
  }
  if (!midBounds?.visible || !headIsFramed(midBounds)) {
    throw new Error(`Avatar left the camera frustum during its route: ${JSON.stringify(midBounds)}`)
  }
  await page.screenshot({ path: join(outputDir, 'astar-walk-lena-midroute.png') })

  await page.getByRole('status').filter({ hasText: 'Route complete' }).waitFor({ timeout: 90_000 })
  await page.screenshot({ path: join(outputDir, 'astar-walk-lena-arrival.png') })
  await context.close()
  const videoPath = join(outputDir, 'astar-walk-lena.webm')
  await video.saveAs(videoPath)
  await video.delete()
  const videoBytes = statSync(videoPath).size
  if (videoBytes < 10_000) throw new Error(`Recorded video is unexpectedly small (${videoBytes} bytes).`)
  if (errors.length) throw new Error(`Browser runtime errors: ${errors.join('; ')}`)

  console.log(JSON.stringify({
    status: 'pass',
    origin,
    avatar: initial.avatar,
    walkingClip: initial.clips.includes('walking'),
    walkMode: startProgress?.startInfo?.walkMode ?? 'A* route and rig gait capture',
    startBounds,
    startProgress,
    startHeadInFrustum: headIsFramed(startBounds),
    midRoute: progress,
    midRouteBounds: midBounds,
    midRouteHeadInFrustum: headIsFramed(midBounds),
    arrivalStatus: 'Route complete · avatar returned to idle',
    videoPath,
    videoBytes,
    screenshots: ['astar-walk-lena-overview.png', 'astar-walk-lena-midroute.png', 'astar-walk-lena-arrival.png']
  }, null, 2))
} finally {
  await context.close().catch(() => {})
  await browser.close()
}
