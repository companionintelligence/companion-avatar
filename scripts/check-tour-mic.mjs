// Exercise the shipped detector with synthetic silence. Never open hardware,
// send audio to a backend or reuse a user's browser profile.
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const root = resolve('apps/web')
const { preview } = await import(pathToFileURL(createRequire(resolve(root, 'package.json')).resolve('vite')))
const server = await preview({
  root,
  configFile: false,
  build: { outDir: resolve(process.argv[2] ?? 'apps/web/dist') },
  preview: { host: '127.0.0.1', port: 0 },
  logLevel: 'error'
})
const origin = 'http://127.0.0.1:' + server.httpServer.address().port
const out = resolve('output/playwright/mic')
const browser = await chromium.launch({
  channel: process.env.JUNE_CHROME === '1' ? 'chrome' : undefined,
  args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']
})
try {
  await mkdir(out, { recursive: true })
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(120_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (!['GET', 'HEAD'].includes(request.method())) {
      errors.push('Unexpected ' + request.method())
      return route.abort()
    }
    if (url.origin !== origin || url.pathname.startsWith('/api/')) return route.abort()
    return route.continue()
  })
  await page.addInitScript(() => {
    window.streams = []
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext()
      const destination = context.createMediaStreamDestination()
      const silence = context.createConstantSource()
      silence.offset.value = 0
      silence.connect(destination)
      silence.start()
      window.streams.push(destination.stream)
      return destination.stream
    }
  })
  const click = name => page.getByRole('button', { name, exact: true }).first().click()
  const field = page.getByRole('textbox', { name: 'Message' })
  try {
    await page.goto(origin + '/?env=retrofutura', { waitUntil: 'domcontentloaded' })
    await click('Continue')
    await page.getByText('June · Scripted tour').waitFor()
    await click('Show Controls')
    assert.equal(await page.evaluate(() => window.streams.length), 0)
    await click('Mic')
    await page.getByPlaceholder('Mic on · Speak or type').waitFor({ timeout: 35_000 })
    assert.equal(await field.isEditable(), true)
    assert.equal(await page.evaluate(() => window.streams.filter(stream => stream.active).length), 1)
    await field.fill('Show me the tape drives')
    await page.screenshot({ path: resolve(out, 'tablet-draft.png') })
    await click('Mic on')
    await page.waitForFunction(() => window.streams.every(stream => !stream.active))
    assert.equal(await field.inputValue(), 'Show me the tape drives')
    await click('Hide Controls')
    await click('Send message')
    await page.waitForFunction(() => document.body.textContent.includes('magnetic tape'))
    assert.equal(await field.inputValue(), '')
    assert.deepEqual(errors, [])
    console.log('Passed. Synthetic stream ready, editable silent interval, mic off, all tracks ended, draft sent, scripted reply.')
  } catch (error) {
    await page.screenshot({ path: resolve(out, 'failure.png') })
    console.error(await page.locator('body').innerText(), errors)
    throw error
  }
} finally {
  await browser.close()
  await server.close()
}
