#!/usr/bin/env node
import { chromium } from 'playwright'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdir, writeFile } from 'node:fs/promises'
const root = fileURLToPath(new URL('../../', import.meta.url))
const [output, server = 'http://127.0.0.1:5173'] = process.argv.slice(2)
if (!output || !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(server))
  throw Error('Usage: export-museum.mjs <output> [http://127.0.0.1:5173]')
const out = resolve(output)
await mkdir(out, { recursive: true })
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  await page.routeWebSocket(/.*/, () => {})
  await page.route(server + '/', (route) =>
    route.fulfill({ body: '<!DOCTYPE html><title>Museum exporter</title>', contentType: 'text/html' })
  )
  await page.goto(server)
  await page.exposeFunction('send', async (file, body, binary) => {
    if (!/^museum-19[6-9]0s(-\d+)?\.(png|glb|json)$/.test(file)) throw Error('Invalid output name')
    await writeFile(join(out, file), body, binary ? 'base64' : 'utf8')
  })
  const rooms = []
  for (let i = 0; i < 4; i++) {
    const room = await page.evaluate(
      async ([entry, i]) => (await import(entry)).exportRoom(i, window.send),
      ['/@fs' + join(root, 'packages/core/export-museum.ts'), i]
    )
    console.log(room.id, room.triangles, room.meshes, room.parts.join(' '))
    rooms.push(room)
  }
  await writeFile(join(out, 'museum.json'), JSON.stringify({ rooms }, null, 2) + '\n')
} finally {
  await browser.close()
}
