/** Check the actual built tour with native select behavior in both browser engines. */
import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const web = resolve('apps/web')
const { preview } = await import(pathToFileURL(createRequire(resolve(web, 'package.json')).resolve('vite')))
const output = resolve('output/playwright/camera')
mkdirSync(output, { recursive: true })
const server = await preview({
  root: web,
  build: { outDir: resolve(process.argv[2] ?? 'apps/web/dist') },
  configFile: false,
  preview: { host: '127.0.0.1', port: 0 },
  logLevel: 'error',
})
const base = 'http://127.0.0.1:' + server.httpServer.address().port
try {
  for (const engine of [webkit, chromium]) {
    const browser = await engine.launch(engine === chromium ? { args: ['--enable-unsafe-swiftshader'] } : {})
    try {
      const page = await browser.newPage({ serviceWorkers: 'block' })
      page.setDefaultTimeout(60000)
      const errors = []
      page.on('pageerror', e => errors.push(e.message))
      await page.route('**/*', r => new URL(r.request().url()).origin === base && r.request().method() === 'GET'
        ? r.continue() : r.abort())
      await page.goto(base + '/?env=retrofutura', { waitUntil: 'domcontentloaded' })
      const picker = page.getByLabel('Camera framing')
      await page.getByRole('button', { name: 'Continue', exact: true }).click()
      await picker.waitFor()
      await page.evaluate(async () => { await document.fonts.ready })
      await page.waitForFunction(() => performance.getEntriesByType('resource').some(r => r.name.endsWith('Female_Adult_07.mid.glb')))
      const canvas = page.locator('canvas[data-renderer]').first()
      await canvas.waitFor()
      assert.equal(await canvas.locator('button, h2').count(), 0, 'Do not announce a failed renderer from a working canvas')
      for (const [width, height] of [[320, 640], [360, 740], [393, 852], [820, 1180], [1280, 800]]) {
        await page.setViewportSize({ width, height })
        for (const opt of ['room', 'full', 'mid', 'upper', 'head']) {
          await picker.selectOption(opt)
          await page.waitForFunction(value => document.querySelector('.bay-framing')?.value === value, opt, { timeout: 8000 })
          assert.equal(await picker.inputValue(), opt)
          const data = await picker.evaluate(el => {
            const style = getComputedStyle(el)
            const rect = el.getBoundingClientRect()
            const icon = el.parentElement.querySelector('svg').getBoundingClientRect()
            const textStart = rect.left + parseFloat(style.paddingLeft)
            const arrow = getComputedStyle(el.parentElement, '::after')
            const c = document.createElement('canvas').getContext('2d')
            c.font = style.fontSize + ' ' + style.fontFamily
            return {
              appearance: style.appearance,
              safe: rect.left >= 0 && rect.right <= innerWidth && rect.height >= 44 && textStart >= icon.right,
              arrow: arrow.pointerEvents === 'none' && arrow.content !== 'none',
              fits: c.measureText(el.selectedOptions[0].textContent).width <= el.clientWidth -
                parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 1,
            }
          })
          assert.deepEqual(data, { appearance: 'none', safe: true, arrow: true, fits: true },
            JSON.stringify({ engine: engine.name(), width, opt, ...data }))
        }
        await picker.selectOption('room')
        await page.locator('.bay-label').screenshot({ path: resolve(output, engine.name() + '-' + width + '.png') })
        console.log(engine.name(), width, 'PASS all five camera labels')
      }
      assert.deepEqual(errors, [])
    } finally { await browser.close() }
  }
} finally { await server.close() }
