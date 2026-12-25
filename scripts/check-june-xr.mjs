import { createRequire } from 'node:module'
import { resolve, dirname } from 'node:path'
import { readFileSync } from 'node:fs'

// Borrow the runtime installed alongside the app's XR store. No device settings
// or real controller input are accessed by this isolated browser session.
export async function installIwer(page) {
  const core = createRequire(resolve('packages/core/package.json'))
  const react = createRequire(core.resolve('@react-three/xr'))
  const xr = createRequire(react.resolve('@pmndrs/xr'))
  const script = resolve(dirname(xr.resolve('iwer')), '../build/iwer.min.js')
  const setup = () => {
    window.__THREE_DEVTOOLS__ = new EventTarget()
    window.testScenes = []
    window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail }) => {
      if (detail.isScene) window.testScenes.push(detail)
    })
    const device = (window.testDevice = new IWER.XRDevice(IWER.metaQuest3))
    device.installRuntime()
    device.ipd = 0
    const native = navigator.xr.requestSession.bind(navigator.xr)
    window.entered = []
    window.endedModes = []
    window.selects = 0
    window.mics = 0
    const mic = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = (...args) => {
      window.mics++
      return mic(...args)
    }
    navigator.xr.requestSession = async (mode, options) => {
      const session = await native(mode, options)
      window.session = session
      window.entered.push(mode)
      session.addEventListener('select', () => window.selects++)
      session.addEventListener('selectstart', (event) => { window.pressStart = event.timeStamp })
      session.addEventListener('selectend', (event) => { window.pressLength = event.timeStamp - window.pressStart })
      session.addEventListener('end', () => window.endedModes.push(mode))
      return session
    }
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (label, ...args) {
      if (this.canvas.width === 512 && this.canvas.height === 128) window.xrLabel = label
      return draw.call(this, label, ...args)
    }
  }
  await page.addInitScript({ content: readFileSync(script, 'utf8') + '\n;(' + setup.toString() + ')()' })
}

// Keep the default controller loader offline. The model is intentionally empty.
// The input source, projection, ray, trigger and hit test still run in the XR scene.
export async function stubController(route, path) {
  if (path.endsWith('profilesList.json')) {
    return route.fulfill({ json: { 'generic-trigger': { path: 'generic-trigger/profile.json' } } })
  }
  if (path.endsWith('profile.json')) {
    const layout = {
      assetPath: 'empty.gltf',
      selectComponentId: 'xr-standard-trigger',
      components: {
        'xr-standard-trigger': { type: 'trigger', gamepadIndices: { button: 0 }, visualResponses: {} }
      }
    }
    return route.fulfill({ json: { profileId: 'generic-trigger', layouts: { right: layout, left: layout } } })
  }
  if (path.endsWith('empty.gltf'))
    return route.fulfill({ json: { asset: { version: '2.0' }, scene: 0, scenes: [{}] } })
  return route.abort()
}

export async function exerciseXR(page, button, mode) {
  const start = await page.evaluate(() => window.mics)
  console.log('enter', mode)
  await page.evaluate(() => {
    window.xrLabel = ''
  })
  await button('Enter ' + mode).click()
  await page.waitForFunction(() => window.xrLabel === 'Talk to June', null, { timeout: 40000 })
  const mics = await page.evaluate(() => window.mics)
  if (mics !== start) throw new Error('XR entry unexpectedly activated microphone')
  console.log(
    'active',
    await page.evaluate(() => [window.entered, window.session.inputSources.length, window.xrLabel])
  )
  await button('Larger').dispatchEvent('click')
  await page.waitForFunction(
    () => {
      for (const scene of window.testScenes) {
        const world = scene.children.find((group) => group.isGroup && Math.abs(group.scale.x - 1.1) < 0.001)
        if (world) {
          window.enlargedWorld = world
          return true
        }
      }
      return false
    },
    null,
    { timeout: 12000 }
  )
  await button('Recenter').dispatchEvent('click')
  await page.waitForFunction(() => window.enlargedWorld.scale.x === 1, null, { timeout: 12000 })
  console.log('recenter restored scale')
  // Re-aim at the target in tracked space after recentering. The guide's
  // head position can shift the origin between sessions.
  const aim = await page.evaluate(() => {
    let camera, target
    window.enlargedWorld.parent.traverse((node) => {
      if (node.isArrayCamera) camera = node
      const image = node.material?.map?.image
      if (image?.width === 512 && image?.height === 128 && node.isMesh) target = node
    })
    if (!camera || !target) throw new Error('Missing camera or talk target')
    const point = camera.parent.worldToLocal(target.getWorldPosition(target.position.clone()))
    const controller = window.testDevice.controllers.right
    controller.position.set(point.x, point.y, -0.25)
    controller.quaternion.set(0, 0, 0, 1)
    return point.toArray()
  })
  console.log('controller target', aim)
  const select = () =>
    page.evaluate(async () => {
      const next = () => new Promise((ok) => window.session.requestAnimationFrame(ok))
      const controller = window.testDevice.controllers.right
      await next()
      await next()
      controller.updateButtonValue('trigger', 1)
      await next()
      controller.updateButtonValue('trigger', 0)
      await next()
      await next()
    })
  // IWER applies the release at the next frame. A stalled software renderer
  // sometimes stretches one frame beyond the XR pointer's 300 ms click limit.
  // Retry only a long press that demonstrably didn't toggle the guide.
  const tap = async (before) => {
    await select()
    const [length, label] = await page.evaluate(() => [window.pressLength, window.xrLabel])
    console.log('trigger', Math.round(length), 'ms', label)
    if (length > 300 && label === before) {
      console.log('Retrying long press')
      await select()
    }
  }
  await page.waitForTimeout(1600)
  await tap('Talk to June')
  await page.waitForFunction(() => window.xrLabel === 'Send voice', null, { timeout: 18000 })
  await page.waitForTimeout(1100)
  await tap('Send voice')
  await page.waitForFunction(() => window.xrLabel === 'Talk to June', null, { timeout: 18000 })
  await page.waitForFunction(() => performance.getEntriesByName('ci-avatar:first-viseme').length >= window.entered.length)
  await button('Exit XR').dispatchEvent('click')
  await page.waitForFunction((last) => window.endedModes.includes(last), 'immersive-' + mode.toLowerCase())
  console.log('exit', await page.evaluate(() => [window.endedModes, window.mics, window.selects]))
}
