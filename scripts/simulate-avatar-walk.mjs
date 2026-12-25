// Private, throwaway browser. No emulation code is shipped in the app.
import { chromium } from 'playwright'
import { createRequire } from 'node:module'
import { readFileSync, mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import assert from 'node:assert/strict'

const check = process.argv.includes('--check')
const hands = process.argv.includes('--hands')
const story = process.argv.find((v) => ['supper', 'wheels', 'moon', 'vinyl'].includes(v)) || 'vinyl'
const voice = process.argv.includes('--voice')
const given = process.argv.find((v) => v.startsWith('--port='))
const port = given ? Number(given.slice(7)) : process.argv.includes('--live') ? 5179 : voice ? 5196 : 5191
const origin = 'http://127.0.0.1:' + port
const core = createRequire(resolve('packages/core/package.json'))
const xr = createRequire(createRequire(core.resolve('@react-three/xr')).resolve('@pmndrs/xr'))
const asset = (pkg, path) => readFileSync(resolve(dirname(xr.resolve(pkg)), '..', path), 'utf8')
const scripts = [asset('iwer', 'build/iwer.min.js'), asset('@iwer/sem', 'build/iwer-sem.min.js')]
const room = asset('@iwer/sem', 'captures/meeting_room.json')

// Mouse rays start at eye height. Their projection matches IWER's mono camera.
// Keep the wearer's origin on the near side of the simulated conference table.
function controls(capture, hands) {
  const device = new window.IWER.XRDevice(window.IWER.metaQuest3, { stereoEnabled: false })
  device.installRuntime()
  window.walkDevice = device
  device.installSEM(window.IWER_SEM.SyntheticEnvironmentModule)
  device.sem.loadEnvironment(capture)
  device.primaryInputMode = hands ? 'hand' : 'controller'
  const right = hands ? device.hands.right : device.controllers.right
  const trigger = (value) => (hands ? right.updatePinchValue(value) : right.updateButtonValue('trigger', value))
  let yaw = 0,
    pitch = -0.22
  const rotate = (q, y, p) =>
    q.set(
      Math.sin(p / 2) * Math.cos(y / 2),
      Math.cos(p / 2) * Math.sin(y / 2),
      -Math.sin(p / 2) * Math.sin(y / 2),
      Math.cos(p / 2) * Math.cos(y / 2)
    )
  device.position.set(0, 1.6, 0.14)
  const position = () => rotate(device.quaternion, yaw, pitch)
  position()
  const aim = (e) => {
    const a = Math.tan(device.fovy / 2)
    const x = ((2 * e.clientX - innerWidth) * a) / innerHeight
    const v = (1 - (2 * e.clientY) / innerHeight) * a
    const y = v * Math.cos(pitch) + Math.sin(pitch),
      z = v * Math.sin(pitch) - Math.cos(pitch)
    const head = device.position
    right.position.set(head.x, head.y, head.z)
    rotate(right.quaternion, yaw + Math.atan2(-x, -z), Math.atan2(y, Math.hypot(x, z)))
  }
  const inRoom = () =>
    ['Room floor', 'Play area', 'Mark four corners', 'Marked floor'].includes(
      document.querySelector('.walk-state strong')?.innerText
    )
  window.addEventListener(
    'pointermove',
    (e) => {
      if (inRoom()) aim(e)
    },
    true
  )
  let pressed = false
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (!inRoom() || pressed || e.button !== 0) return
      aim(e)
      pressed = true
      trigger(1)
      window.setTimeout(() => {
        trigger(0)
        pressed = false
      }, 180)
    },
    true
  )
  window.addEventListener(
    'keydown',
    (e) => {
      if (!inRoom()) return
      const head = device.position
      switch (e.key.toLowerCase()) {
        case 'g':
          if (hands || e.repeat) return
          right.updateButtonValue('squeeze', 1)
          window.setTimeout(() => right.updateButtonValue('squeeze', 0), 220)
          break
        case 'a':
          head.x = Math.max(-1.45, head.x - 0.1)
          break
        case 'd':
          head.x = Math.min(1.45, head.x + 0.1)
          break
        case 'arrowleft':
          yaw += 0.075
          break
        case 'arrowright':
          yaw -= 0.075
          break
        case 'arrowup':
          pitch = Math.min(0.5, pitch + 0.05)
          break
        case 'arrowdown':
          pitch = Math.max(-1.3, pitch - 0.05)
          break
        case 'r':
          yaw = 0
          pitch = -0.22
          head.x = 0
          break
        default:
          return
      }
      e.preventDefault()
      position()
    },
    true
  )
}

const browser = await chromium.launch({
  executablePath: chromium.executablePath(),
  headless: check,
  args: ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
})
try {
  const page = await browser.newPage({ viewport: { width: 1060, height: 720 }, serviceWorkers: 'block' })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript({
    content:
      'if (location.origin === ' +
      JSON.stringify(origin) +
      ' && new URLSearchParams(location.search).has("walk")) {\n' +
      scripts.join('\n;') +
      '\n;(' +
      controls.toString() +
      ')(' +
      room +
      ',' +
      String(hands) +
      ')\n}'
  })
  await page.goto(origin + '/?walk=' + story, { waitUntil: 'domcontentloaded' })
  const wait = async (text) => {
    const status = page.locator('.walk-state')
    await status.getByText(text, { exact: true }).waitFor({ state: 'attached', timeout: 60000 })
    console.log((await status.innerText()).replaceAll('\n', ' / '))
  }
  await wait('Practice courtyard')
  await page.getByRole('button', { name: 'Enter AR' }).click()
  await wait('Room floor')
  console.log(hands ? 'Hand input · click pinches' : 'Controller input · click triggers, G grips')
  await page.waitForTimeout(800)
  if (!check) {
    console.log(
      'Click open floor to place, then click to walk. A and D move sideways. Arrows look around. R resets the view. Close the window to quit.'
    )
    await page.waitForEvent('close', { timeout: 0 }).catch(() => {})
  } else {
    const out = 'output/playwright'
    mkdirSync(out, { recursive: true })
    const click = async (x, y) => {
      await page.mouse.move(x, y)
      await page.waitForTimeout(160)
      await page.mouse.click(x, y)
      await page.waitForTimeout(410)
      console.log('Selected', x, y, (await page.locator('.walk-state').innerText()).replaceAll('\n', ' / '))
    }
    // The control strip hangs in the same place in front of the wearer, split evenly between its buttons.
    const press = (index, count) => click(Math.round(398 + (266 * (index + 0.5)) / count), 355)
    const strip = 6,
      extra = 8
    const shot = async (label) => page.screenshot({ path: out + '/walk-' + story + '-' + label + '.jpg' })
    await shot('place')
    // The table is no place to stand.
    await click(530, 560)
    await wait('That spot is blocked')
    await click(294, 565)
    await wait('Ready')
    await click(788, 568)
    await wait('Walking')
    await shot('walking')
    await wait('Arrived')
    await press(0, strip)
    await wait('Following')
    // Move in two 40 cm steps. Each crosses the panel's 36 cm follow
    // threshold, so the next click lands in the same place at any frame rate.
    for (let step = 0; step < 2; step++) {
      for (let k = 0; k < 4; k++) await page.keyboard.press('a')
      await page.waitForTimeout(250)
    }
    await wait('Beside you')
    await shot('follow')
    if (!hands) {
      await page.keyboard.press('g')
      await wait('Staying here')
      console.log('Controller grip stopped Follow')
      await press(0, strip)
    }
    // Something else takes over the headset for a moment. The walk waits to be resumed.
    await page.evaluate(() => window.walkDevice.updateVisibilityState('visible-blurred'))
    await page.waitForTimeout(1500)
    await page.evaluate(() => window.walkDevice.updateVisibilityState('visible'))
    await wait('Paused. Select Resume to carry on')
    await shot('paused')
    await press(0, strip)
    await wait('Beside you')
    await press(1, strip)
    await wait('Staying here')
    await press(4, strip)
    await press(1, extra)
    await wait('Arrived')
    await shot('back')
    await press(0, extra)
    await wait('Arrived')
    await shot('closer')
    await press(extra - 1, extra)
    await wait('Practice courtyard')
    await page.getByText('Select the paving to walk.', { exact: false }).waitFor()
    await shot('exit')
    if (voice) {
      // Delay the real local command response, as if recognition ran long.
      // This regression uses typed input, so CI never opens the microphone.
      const submit = async () => {
        await page.getByRole('button', { name: 'More walk options' }).click()
        const input = page.getByLabel('Type a command')
        await input.fill('Follow me')
        await input.press('Enter')
      }
      const delayed = Promise.withResolvers()
      const url = origin + '/api/stories/turn'
      await page.route(
        url,
        async (route) => {
          const response = await route.fetch()
          await delayed.promise
          await route.fulfill({ response })
        },
        { times: 1 }
      )
      const pending = page.waitForRequest(url)
      await submit()
      await pending
      await page.getByRole('button', { name: 'Stay', exact: true }).click()
      await wait('Staying here')
      delayed.resolve()
      await page.locator('.walk-bottom[data-mode="Ready"]').waitFor()
      assert.equal(await page.locator('[role=alert]').count(), 0)
      assert.equal(await page.locator('.walk-heard').count(), 0)
      await wait('Staying here')
      await submit()
      await page.getByRole('button', { name: 'Follow', pressed: true }).waitFor()
      console.log('Stay superseded the delayed command. The next Follow worked.')
    }
    assert.deepEqual(errors, [])
  }
} finally {
  await browser.close()
}
