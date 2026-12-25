#!/usr/bin/env node
/** Capture the web companion onboarding, chat and avatar/personality/voice settings flows. */
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputDir = join(repoRoot, 'docs/qa/avatar-ux-2026-12-01')
const origin = process.env.AVATAR_CAPTURE_URL || 'http://127.0.0.1:5173'
mkdirSync(outputDir, { recursive: true })

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 })
const page = await context.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(error.message))

try {
  await page.goto(`${origin}/`, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  await page.getByText('Start your companion').waitFor({ timeout: 20_000 })
  await page.screenshot({ path: join(outputDir, 'web-first-run-onboarding.png') })

  await page.getByRole('button', { name: 'Continue', exact: true }).click()
  await page.getByText(/Say hello, or type below\.$/).waitFor({ timeout: 10_000 })
  await page.screenshot({ path: join(outputDir, 'web-chat-main.png') })

  const chatInput = page.getByPlaceholder('Type your message here...')
  await chatInput.fill('Hello, what can you help me with?')
  await chatInput.press('Enter')
  // The first bubble is the visitor's, the second the reply.
  await page.locator('[data-chat-text]').nth(1).waitFor({ timeout: 30_000 })
  await page.waitForTimeout(750)
  await page.screenshot({ path: join(outputDir, 'web-chat-reply.png') })

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true })
  await dialog.waitFor({ timeout: 10_000 })
  await page.screenshot({ path: join(outputDir, 'web-settings-overview.png') })

  // Keep the account capture deterministic and offline. This records the UI
  // state after a Portal device-code response; it is not a live login approval.
  await page.route('https://hub.ci.computer/api/auth/device/code', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        device_code: 'capture-only-device-code',
        user_code: 'ABCD1234',
        verification_uri: 'https://hub.ci.computer/device',
        verification_uri_complete: 'https://hub.ci.computer/device?user_code=ABCD1234',
        expires_in: 300,
        interval: 5
      })
    })
  })
  await page.route('https://hub.ci.computer/api/auth/device/token', async (route) => {
    await route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'authorization_pending' })
    })
  })
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByText('ABCD-1234', { exact: true }).waitFor({ timeout: 10_000 })
  await page.screenshot({ path: join(outputDir, 'web-settings-account-code.png') })
  await page.getByRole('button', { name: 'Cancel', exact: true }).first().click()
  await page.unrouteAll({ behavior: 'wait' })

  await page.getByRole('radio', { name: 'Aria', exact: true }).check()
  const personality = page.getByLabel('Conversation and motion style')
  await personality.selectOption('thoughtful')
  await page.waitForFunction(() => document.getElementById('settings-personality')?.value === 'thoughtful')
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const selectedPersonality = await personality.inputValue()
  if (selectedPersonality !== 'thoughtful') throw new Error(`Personality selector did not update: ${selectedPersonality}`)
  await page.screenshot({ path: join(outputDir, 'web-settings-avatar-personality.png') })

  const kind = page.getByLabel('Kind of voice')
  await kind.scrollIntoViewIfNeeded()
  await kind.selectOption('remote')
  const voiceId = page.getByLabel('Voice', { exact: true })
  await voiceId.fill('coral')
  await voiceId.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(outputDir, 'web-settings-voice-remote.png') })

  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await dialog.waitFor({ state: 'detached', timeout: 10_000 })
  const saved = await page.evaluate(() => ({
    avatar: localStorage.getItem('ci_avatar_selected_model'),
    personality: localStorage.getItem('ci_avatar_personality'),
    tts: localStorage.getItem('ci_avatar_tts_overrides')
  }))
  await page.screenshot({ path: join(outputDir, 'web-settings-saved.png') })

  if (!saved.avatar || !saved.personality || !saved.tts) {
    throw new Error(`Expected avatar, personality and voice selections in local settings; got ${JSON.stringify(saved)}`)
  }
  if (errors.length) throw new Error(`Browser runtime errors: ${errors.join('; ')}`)
  console.log(JSON.stringify({ status: 'pass', origin, saved, selectedPersonality, screenshots: [
    'web-first-run-onboarding.png',
    'web-chat-reply.png',
    'web-chat-main.png',
    'web-settings-overview.png',
    'web-settings-account-code.png',
    'web-settings-avatar-personality.png',
    'web-settings-voice-remote.png',
    'web-settings-saved.png'
  ] }, null, 2))
} finally {
  await context.close().catch(() => {})
  await browser.close()
}
