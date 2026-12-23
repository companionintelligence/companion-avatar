// Capture the actual, unedited local Marketplace release. Only permit the
// scripted demo on loopback. A model or microphone must not receive user data.
import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

const endpoint = new URL(process.argv[2])
assert.equal(endpoint.hostname,'127.0.0.1')
assert.equal(endpoint.protocol,'http:')
assert(!endpoint.username && !endpoint.password && endpoint.port && endpoint.href === endpoint.origin+'/')
const output = 'output/playwright/marketplace'
await mkdir(output,{recursive:true})
const browser = await chromium.launch({
  channel: process.env.JUNE_CHROME === '1' ? 'chrome' : undefined,
  args: ['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']
})
try {
  const page = await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:2,serviceWorkers:'block'})
  page.setDefaultTimeout(120000)
  const bad = [], assets = new Set()
  page.on('response', r=>{if (r.ok()) assets.add(new URL(r.url()).pathname)})
  page.on('pageerror', e=>bad.push(e.message))
  await page.route('**/*',route=>{
    const req = route.request(), url = new URL(req.url())
    if(url.origin!==endpoint.origin || !['GET','HEAD'].includes(req.method())){
      bad.push('Unexpected '+req.method()+' request')
      return route.abort()
    }
    return route.continue()
  })
  await page.addInitScript(()=>{
    window.micAttempts=0
    navigator.mediaDevices.getUserMedia=async()=>{window.micAttempts++; throw new Error('Capture has no microphone')}
  })
  await page.goto(endpoint.origin+'/?env=retrofutura',{waitUntil:'domcontentloaded'})
  const tap=label=>page.getByRole('button',{name:label,exact:true}).first().click()
  await tap('Continue')
  await page.getByText('June · Scripted tour').waitFor()
  await page.locator('canvas[data-renderer]').first().waitFor()
  await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('/Female_Adult_07.mid.glb')))
  await page.waitForTimeout(4000)
  assert(assets.has('/assets/environments/bay07-02.glb'))
  const capture = async file=>{
    await page.mouse.move(1919,1079)
    await page.screenshot({path:join(output,file+'.png'),animations:'disabled'})
    console.log(file)
  }
  await capture('01-overview')
  await tap('Tape drives')
  await page.waitForFunction(()=>document.body.textContent.includes('magnetic tape'))
  await page.waitForFunction(()=>performance.getEntriesByType('resource').some(r=>r.name.endsWith('june-00.mp3')))
  await page.waitForTimeout(1000)
  await capture('03-tape')
  await page.getByLabel('Camera framing').selectOption('mid')
  await tap('Green screen')
  await page.waitForFunction(()=>document.body.textContent.includes('phosphor'))
  await tap('Show Chat')
  await page.getByRole('region',{name:'Chat log'}).first().getByText(/phosphor/).first().waitFor()
  await page.waitForTimeout(1500)
  await capture('02-chat-turn')
  assert.equal(await page.evaluate(()=>window.micAttempts),0)
  assert.deepEqual(bad,[])
  await writeFile(join(output,'report.json'),JSON.stringify({
    mode:'script',micAttempts:0,renderer:await page.locator('canvas[data-renderer]').first().getAttribute('data-renderer'),
    assets:[...assets].filter(p=>p.startsWith('/assets/')).sort(),dimensions:[3840,2160]
  },null,2)+'\n')
} finally { await browser.close() }
