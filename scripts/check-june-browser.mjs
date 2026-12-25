/**
 * Exercise an already built guide with Chromium's fake microphone, a local
 * speech fixture and intercepted requests. No external connections or Hub grant.
 * Usage: node scripts/check-june-browser.mjs apps/web/dist [webgpu|webgl2|xr]
 */
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { existsSync, createReadStream } from 'node:fs'
import { createServer } from 'node:http'
import { resolve, sep, extname } from 'node:path'

const root = resolve(process.argv[2] ?? 'apps/web/dist')
const immersive = process.argv[3] === 'xr'
const renderer = immersive ? 'webgl2' : (process.argv[3] ?? 'webgl2')
const vision = root.includes('vision-pro')

assert(['webgpu', 'webgl2'].includes(renderer))
assert(!(vision && immersive), 'Run the immersive check against the web bundle')
assert(existsSync(resolve(root, 'index.html')), 'Build the application before running the guide check')

// A one-second mono WAV with two closures and a pause. No voice recordings are bundled.
function timedReply() {
  const samples = 16000
  const wav = Buffer.alloc(44 + samples * 2)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(samples, 24)
  wav.writeUInt32LE(samples * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(samples * 2, 40)
  for (let i = 0; i < samples * 0.8; i++) {
    wav.writeInt16LE(Math.round(Math.sin((i * Math.PI * 440) / samples) * 2500), 44 + i * 2)
  }
  return {
    audio: wav.toString('base64'),
    contentType: 'audio/wav',
    timings: {
      words: [],
      wtimes: [],
      wdurations: [],
      visemes: ['PP', 'aa', 'PP', 'aa', 'sil'],
      vtimes: [0, 120, 400, 520, 800],
      vdurations: [120, 280, 120, 280, 200]
    }
  }
}

const browser = await chromium.launch({
  channel: process.env.JUNE_CHROME === '1' ? 'chrome' : undefined,
  args: [
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    ...(process.env.JUNE_CHROME === '1' ? [] : ['--enable-unsafe-swiftshader']),
    '--autoplay-policy=no-user-gesture-required'
  ]
})

// AudioWorklet scripts load in a separate context, so serve the actual bundled
// files from loopback and intercept only the simulated application API.
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://127.0.0.1').pathname
  const file = resolve(root, path === '/' ? 'index.html' : '.' + path)
  if (!file.startsWith(root + sep) || !existsSync(file)) {
    response.writeHead(404).end()
    return
  }
  const type = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.wasm': 'application/wasm',
    '.svg': 'image/svg+xml'
  }
  response.setHeader('Content-Type', type[extname(file)] ?? 'application/octet-stream')
  createReadStream(file)
    .on('error', () => response.destroy())
    .pipe(response)
})
try {
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready))
  const origin = 'http://127.0.0.1:' + server.address().port
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(120000)
  const xr = immersive ? await import('./check-june-xr.mjs') : null
  if (xr) await xr.installIwer(page)
  const errors = []
  const calls = []
  const said = []
  let pcm = 0
  let sampleRate = ''
  let history = []
  page.on('pageerror', (error) => {
    console.error(error.message)
    errors.push(error.message)
  })
  page.on('console', (event) => {
    if (process.env.JUNE_DEBUG && ['error', 'warning'].includes(event.type()))
      console.log(event.type(), event.text().slice(0, 360))
    // WebGPU refuses a wrong frame with a warning, and the canvas stays empty.
    if (/visemesSequence: Empty words array|Invalid CommandBuffer/.test(event.text())) errors.push(event.text())
  })
  await page.addInitScript(() => localStorage.setItem('ci_avatar_onboarded', 'true'))
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (xr && url.hostname === 'cdn.jsdelivr.net') return xr.stubController(route, url.pathname)
    if (url.origin !== origin) return route.abort()
    if (process.env.JUNE_DEBUG && /\.glb|\.hdr|\.vrm/.test(url.pathname))
      console.log('scene request', url.pathname)
    const path = url.pathname
    if (path.startsWith('/api/')) {
      console.log(path)
      calls.push(path)
    }
    switch (path) {
      case '/config.json':
        return route.fulfill({
          json: {
            llm: { llm_provider: 'proxy', proxy_url: '/api/chat', proxy_model: 'guide-test' },
            tts: { mode: 'headtts', voice: 'bf_emma' },
            stt: { remote: true }
          }
        })
      case '/api/health':
        return route.fulfill({ json: { reachable: true, provider: 'proxy' } })
      case '/api/stt':
        pcm = request.postDataBuffer()?.length ?? 0
        sampleRate = url.searchParams.get('sampleRate')
        return route.fulfill({ json: { text: 'How can I try the Hub?' } })
      case '/api/chat':
        history = request.postDataJSON().messages
        return route.fulfill({
          contentType: 'text/event-stream',
          body: 'data: {"type":"chunk","content":"Try the Hub on your computer."}\n\ndata: {"type":"done"}\n\n'
        })
      case '/api/tts/timed':
        said.push(request.postDataJSON().text)
        return route.fulfill({ json: timedReply() })
    }
    return route.continue()
  })
  await page.goto(origin + '/?env=retrofutura&renderer=' + renderer, { waitUntil: 'domcontentloaded' })
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  await button('Talk to June').waitFor()
  const canvas = page.locator('canvas[data-renderer]').first()
  await canvas.waitFor()
  assert.equal(await canvas.getAttribute('data-renderer'), renderer)
  console.log('ready', renderer)
  if (xr) {
    await button('Show Controls').click()
    await xr.exerciseXR(page, button, 'VR')
    await xr.exerciseXR(page, button, 'AR')
  } else {
    if (vision) {
      // The message box stands above the control bar, so it can be used while that is open. A trial presses nothing.
      await button('Show Controls').click()
      const message = page.getByRole('textbox', { name: 'Message' })
      await message.click({ trial: true, timeout: 20000 })
      await message.fill('Hello')
      await button('Send message').click({ trial: true, timeout: 20000 })
      await message.fill('')
      await button('Hide Controls').click()
      console.log('message box free')
    }
    await button('Talk to June').click()
    if (vision) await button('Allow').click()
    await button('Send voice').or(page.getByRole('alert')).first().waitFor()
    if (await page.getByRole('alert').count()) throw new Error(await page.getByRole('alert').first().innerText())
    await page.waitForTimeout(900)
    await button('Send voice').click()
    if (vision) {
      await button('Allow').click()
      await button('Allow').click()
    }
  }
  console.log('voice sent')
  const turns = immersive ? 2 : 1
  await page.waitForFunction(
    (count) => performance.getEntriesByName('ci-avatar:first-viseme').length >= count,
    turns
  )
  // A model says that it is not a person before its first answer, and not again within the hour.
  const answers = Array(turns).fill('Try the Hub on your computer.')
  for (let tries = 0; said.length <= turns && tries < 600; tries++) await page.waitForTimeout(100)
  assert.deepEqual(said, ['I’m an AI, not a person.', ...answers])
  const marks = await page.evaluate(() =>
    performance
      .getEntriesByType('mark')
      .map((m) => m.name)
      .filter((n) => n.startsWith('ci-avatar:'))
  )
  assert.equal(sampleRate, '16000')
  assert(pcm > 8000 && pcm % 4 === 0)
  assert.equal(history.at(-1)?.content, 'How can I try the Hub?')
  for (const route of ['/api/stt', '/api/chat']) {
    assert.equal(calls.filter((call) => call === route).length, turns)
  }
  for (const stage of ['stt-final', 'llm-first-token', 'tts-first-byte', 'first-audio', 'first-viseme']) {
    assert.equal(marks.filter((name) => name === 'ci-avatar:' + stage).length, turns)
  }
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ renderer, sampleRate, pcm, calls, marks }))
  if (process.env.JUNE_SCREENSHOT) {
    await page.waitForTimeout(9000)
    console.log('canvas', await canvas.evaluate((c) => [c.width, c.height, c.dataset.engine]))
    await page.screenshot({ path: process.env.JUNE_SCREENSHOT, timeout: 120000 })
  }
} finally {
  server.close()
  await browser.close()
}
