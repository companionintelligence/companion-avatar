/**
 * Puts on an emulated headset and uses the app from inside it. The panel is pressed by the controller's ray, and in
 * rooms captured by a real headset the avatar is placed, called, followed and seated. Then it is a phone that somebody
 * holds up. Nothing leaves this computer, and the microphone has to stay closed throughout.
 *
 * Usage: node scripts/check-june-xr.mjs [http://localhost:5173] [--pictures=folder]
 *
 * The app must be running at that address, from `pnpm dev:web` or as a build. check-june-browser.mjs borrows the
 * headset, and one visit with a turn of talk, for its check of a build.
 */
import { chromium } from '@playwright/test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

/** The emulator that comes with the app's own XR library, and the rooms that come with that. */
const core = createRequire(new URL('../packages/core/package.json', import.meta.url))
const react = createRequire(core.resolve('@react-three/xr'))
const xr = createRequire(react.resolve('@pmndrs/xr'))
const part = (name, path) => readFileSync(resolve(dirname(xr.resolve(name)), '..', path), 'utf8')

/**
 * Runs in the page ahead of the app: a headset, and a visitor to wear it, `window.visitor`. Every place is given in
 * the headset's own space, metres. What the visitor sees is read from the scene itself, so a build serves as well.
 */
function wear(room, phone) {
  const scenes = []
  window.__THREE_DEVTOOLS__ = new EventTarget()
  window.__THREE_DEVTOOLS__.addEventListener('observe', ({ detail }) => {
    if (detail.isScene) scenes.push(detail)
  })

  const interactionMode = phone ? 'screen-space' : 'world-space'
  const device = new IWER.XRDevice({ ...IWER.metaQuest3, interactionMode })
  device.installRuntime()
  device.ipd = 0
  if (room) {
    device.installSEM(IWER_SEM.SyntheticEnvironmentModule)
    device.sem.loadEnvironment(room)
  }
  const { getViewerPose } = XRFrame.prototype

  let mics = 0
  const listen = navigator.mediaDevices?.getUserMedia.bind(navigator.mediaDevices)
  if (listen)
    navigator.mediaDevices.getUserMedia = (...asked) => {
      mics++
      return listen(...asked)
    }

  let session, over
  const visits = []
  const press = { from: 0, long: 0 }
  let trail = []
  const watch = () => {
    if (camera() && seen(find('scene-avatar'))) trail.push(place(find('scene-avatar')))
    session.requestAnimationFrame(watch)
  }
  const request = navigator.xr.requestSession.bind(navigator.xr)
  navigator.xr.requestSession = async (mode, { domOverlay: _, ...options }) => {
    session = await request(mode, options)
    const visit = { mode, asked: options.optionalFeatures, ended: false }
    visits.push(visit)
    over = new Promise((tell) => session.addEventListener('end', tell)).then(() => (visit.ended = true))
    session.addEventListener('selectstart', ({ timeStamp }) => (press.from = timeStamp))
    session.addEventListener('selectend', ({ timeStamp }) => (press.long = timeStamp - press.from))
    session.requestAnimationFrame(watch)
    return session
  }

  const find = (name) => scenes.map((scene) => scene.getObjectByName(name)).find(Boolean)
  const seen = (node) => !!node && node.visible && (!node.parent || node.parent.isScene || seen(node.parent))
  const camera = () => {
    let eyes
    for (const scene of scenes) scene.traverse((node) => node.isArrayCamera && (eyes = node))
    return eyes?.parent ? eyes : undefined
  }
  const worldOf = (node) => node.getWorldPosition(node.position.clone())
  const place = (node) => camera().parent.worldToLocal(worldOf(node)).toArray()
  const panel = () => {
    let face
    find('headset-panel')?.traverse((node) => node.userData.buttons && (face = node))
    return face
  }
  const flat = ([x, , z]) => Math.hypot(x, z)
  const less = (a, b) => a.map((value, i) => value - b[i])
  const angle = (a, b) =>
    Math.acos(
      Math.min(1, a.reduce((sum, value, i) => sum + value * b[i], 0) / (Math.hypot(...a) * Math.hypot(...b)))
    )

  /** Hold something at one spot, pointing at another. */
  const hold = (thing, from, to) => {
    const { position, quaternion, matrix } = scenes[0]
    const [Vector, Quaternion, Matrix] = [position, quaternion, matrix].map((value) => value.constructor)
    const turned = new Matrix().lookAt(new Vector(...from), new Vector(...to), new Vector(0, 1, 0))
    const { x, y, z, w } = new Quaternion().setFromRotationMatrix(turned)
    thing.position.set(...from)
    thing.quaternion.set(x, y, z, w)
  }
  /** The right hand, bare or with a controller in it. */
  const right = () => (device.primaryInputMode === 'hand' ? device.hands : device.controllers).right
  const close = (amount) =>
    device.primaryInputMode === 'hand'
      ? right().updatePinchValue(amount)
      : right().updateButtonValue('trigger', amount)
  /** Where it is held: in front of the visitor and a little to the side. */
  const hand = () => {
    const { position: p, quaternion: q } = device
    const [x, z] = [-2 * (q.x * q.z + q.w * q.y), 2 * (q.x * q.x + q.y * q.y) - 1]
    const long = Math.hypot(x, z) || 1
    const [ahead, aside] = [0.25 / long, 0.2 / long]
    return [p.x + x * ahead - z * aside, p.y - 0.4, p.z + z * ahead + x * aside]
  }

  /** What can only be read during a frame. */
  const read = async (what) => {
    const space = await session.requestReferenceSpace('local-floor')
    return new Promise((tell) => session.requestAnimationFrame((_, frame) => tell(what(frame, space))))
  }
  const fingertip = () =>
    read((frame, space) => {
      const { hand } = [...session.inputSources].find(({ handedness }) => handedness === 'right')
      const { x, y, z } = frame.getJointPose(hand.get('index-finger-tip'), space).transform.position
      return [x, y, z]
    })
  /** The middle of a button of the panel, or a spot this far in front of it. */
  const button = (id, out = 0) => {
    const face = panel()
    const { buttons, size } = face.userData
    const box = buttons.find((button) => button.id === id && !button.off)
    if (!box) throw new Error(`The panel has no ${id}, only ${buttons.map(({ id }) => id).join(', ')}`)
    const { x, y, w, h } = box
    const [across, up] = [x + w / 2 - size.width / 2, size.height / 2 - y - h / 2]
    face.updateWorldMatrix(true, false)
    const spot = face.localToWorld(face.position.clone().set(across / 1000, up / 1000, out))
    return camera().parent.worldToLocal(spot).toArray()
  }
  /** Wait for the panel to catch up with the visitor and come to rest. */
  const settled = async () => {
    const off = (a, b) => Math.hypot(...less(a, b))
    let at = place(panel())
    for (let tries = 0; tries < 60; tries++) {
      const from = at
      await visitor.frames(4)
      at = place(panel())
      if (off(at, from) < 0.002 && off(at, place(camera())) < 1) return
    }
    throw new Error('The panel does not come to rest beside the visitor')
  }

  const visitor = (window.visitor = {
    async frames(count) {
      // A session that is over has no more frames.
      const next = () => new Promise((tell) => session.requestAnimationFrame(tell))
      for (let i = 0; i < count; i++) await Promise.race([over, next()])
    },
    /** Stand somewhere and look at something, with the hand along. */
    look(from, to) {
      hold(device, from, to)
      visitor.aim(to)
    },
    aim: (to) => hold(right(), hand(), to),
    /** Pull the trigger, or pinch, and let go. A frame that stalls can make that too long for a click. */
    async press() {
      for (let tries = 0; tries < 9; tries++) {
        await visitor.frames(3)
        close(1)
        await visitor.frames(1)
        close(0)
        await visitor.frames(2)
        if (press.long < 850) return
      }
      throw new Error('This computer is too slow for a click')
    },
    /** Put the controllers down. */
    bareHanded: () => (device.primaryInputMode = 'hand'),
    async stick(side, x, y, long) {
      device.controllers[side].updateAxes('thumbstick', x, y)
      await new Promise((tell) => setTimeout(tell, long))
      device.controllers[side].updateAxes('thumbstick', 0, 0)
      await visitor.frames(2)
    },
    /** Walk at an easy pace, looking the same way, with the hand along. */
    async walk(by, long) {
      const moved = [device, right()].map(({ position }) => position)
      const from = moved.map(({ x, y, z }) => [x, y, z])
      const start = performance.now()
      for (let share = 0; share < 1; ) {
        share = Math.min(1, (performance.now() - start) / long)
        from.forEach(([x, y, z], i) => moved[i].set(x + by[0] * share, y, z + by[1] * share))
        await visitor.frames(1)
      }
    },
    /** Turn round on the spot, with what they see by held this far before them. */
    async turn(by, long, arm) {
      const { x, y, z, w } = device.quaternion
      const from = Math.atan2(-2 * (x * z + w * y), 2 * (x * x + y * y) - 1)
      const { x: right, y: high, z: back } = device.position
      const at = (way, far) => [
        right + far * Math.sin(way) - arm * Math.sin(from),
        high,
        back + far * Math.cos(way) - arm * Math.cos(from)
      ]
      const start = performance.now()
      for (let share = 0; share < 1; ) {
        share = Math.min(1, (performance.now() - start) / long)
        const way = from + by * share
        visitor.look(at(way, arm), at(way, arm + 1))
        await visitor.frames(1)
      }
    },
    /** Press a button of the panel by its ray, from the visitor's side or from this far in front of it. */
    async push(id, out) {
      await settled()
      hold(right(), out ? button(id, out) : hand(), button(id))
      await visitor.press()
    },
    /** Put the tip of a bare index finger through a button of the panel, and take it back. */
    async touch(id) {
      await settled()
      visitor.aim(button(id))
      const { position } = right()
      for (const out of [0.06, 0.03, 0.01, -0.005, 0.03, 0.08]) {
        await visitor.frames(2)
        if (visits.at(-1).ended) return
        const [x, y, z] = less(button(id, out), await fingertip())
        position.set(position.x + x, position.y + y, position.z + z)
      }
      await visitor.frames(2)
    },
    pointAt: (name) => visitor.aim(place(find(name))),
    /** Whether the avatar has a body yet. */
    ready() {
      let body = false
      find('scene-avatar')?.traverse((node) => (body ||= !!node.isSkinnedMesh))
      return body
    },
    /** Whether the headset has lost its place. */
    blind(on) {
      XRFrame.prototype.getViewerPose = on ? () => null : getViewerPose
    },
    recenter: () => device.recenter(),
    /** The level surfaces that the headset itself reports, with their corners. */
    surfaces: () =>
      read((frame, space) =>
        [...frame.detectedPlanes]
          .filter(({ orientation }) => orientation === 'horizontal')
          .map(({ semanticLabel: label, planeSpace, polygon }) => {
            const m = frame.getPose(planeSpace, space).transform.matrix
            return {
              label,
              points: polygon.map(({ x, z }) => [0, 1, 2].map((i) => m[i] * x + m[8 + i] * z + m[12 + i]))
            }
          })
      ),
    /** Everywhere the avatar has been since this was last asked. */
    been() {
      const spots = trail
      trail = []
      return spots
    },
    has: (id) => !!panel()?.userData.buttons.some((button) => button.id === id && !button.off),
    label: (id) => panel()?.userData.buttons.find((button) => button.id === id)?.label,
    sees: (name) => seen(find(name)),
    says: (words) => !!panel()?.userData.words.some(({ text }) => text.includes(words)),
    mics: () => mics,
    visits: () => visits,
    state() {
      const [eyes, avatar, ring, face] = [camera(), find('scene-avatar'), find('placing-ring'), panel()]
      const [at, from] = [worldOf(avatar), worldOf(eyes)]
      const toward = less(from.toArray(), at.toArray())
      const front = avatar.getWorldDirection(at.clone()).toArray()
      const low = (name) => {
        const heights = []
        avatar.traverse((node) => node.isBone && name.test(node.name) && heights.push(place(node)[1]))
        return Math.min(...heights)
      }
      const head = [at.x, at.y + 1.6, at.z]
      const hung = less(worldOf(face).toArray(), from.toArray())
      return {
        avatar: seen(avatar) && place(avatar),
        size: avatar.scale.y,
        /** How far the visitor is from the avatar, and how far it is turned from them, radians. */
        apart: flat(toward),
        turned: angle([toward[0], 0, toward[2]], [front[0], 0, front[2]]),
        feet: low(/foot|toe/i),
        hips: low(/pelvis|hips/i),
        room: seen(find('scene-room')),
        ring: seen(ring) && place(ring),
        tag: seen(find('name-tag')),
        eyes: from.toArray(),
        /** How far off a thing can be and still be drawn, metres. */
        sight: eyes.far,
        origin: eyes.parent.rotation.y,
        /** How far off the panel is, and how far beside the avatar's face, radians. */
        panel: { far: Math.hypot(...hung), beside: angle(hung, less(head, from.toArray())) },
        words: face.userData.words.map(({ text }) => text),
        buttons: face.userData.buttons.map(({ id }) => id)
      }
    }
  })
}

/** Give the page a headset to find, or a `phone`, with nobody's room around it or a captured one. */
export async function installIwer(page, room, phone = false) {
  const scripts = [part('iwer', 'build/iwer.min.js')]
  if (room) scripts.push(part('@iwer/sem', 'build/iwer-sem.min.js'))
  const capture = room ? part('@iwer/sem', `captures/${room}.json`) : ''
  await page.addInitScript({ content: [...scripts, `(${wear})(${capture || null}, ${phone})`].join('\n;') })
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

/** The visitor in the page, to be asked from here. */
const visitorIn = (page) => {
  const ask =
    (name) =>
    (...asked) =>
      page.evaluate(([name, asked]) => window.visitor[name](...asked), [name, asked])
  // An async function that returns this looks for a `then` on it.
  return new Proxy({}, { get: (_, name) => (name === 'then' ? undefined : ask(name)) })
}

async function until(page, what, test, asked) {
  await page.waitForFunction(test, asked).catch(async (problem) => {
    const now = await page.evaluate(() => JSON.stringify(window.visitor.state())).catch(() => 'no scene')
    throw new Error(`Waited in vain for ${what}\n${now}\n${problem.message.split('\n')[0]}`)
  })
}

async function enter(page, button, mode) {
  const visitor = visitorIn(page)
  const mics = await visitor.mics()
  await button('Enter ' + mode).click()
  await until(page, 'the panel', () => window.visitor.label('hide'))
  assert.equal(await visitor.mics(), mics, 'Entering must not open the microphone')
  return visitor
}

async function leave(page, visitor, by = 'push') {
  // A scene that takes a picture of itself with another camera can leave the headset with that camera's sight.
  const { sight } = await visitor.state()
  assert.ok(sight > 50, `The headset sees no further than ${sight} m`)
  await visitor[by]('leave')
  await until(page, 'the end of the session', () => window.visitor.visits().at(-1).ended)
}

/** Do something with the panel put away, which would otherwise hang between the hand and the furniture. */
async function withoutPanel(page, visitor, act) {
  await visitor.push('hide')
  await until(page, 'the panel to be put away', () => window.visitor.label('menu'))
  await act()
  await visitor.push('menu')
  await until(page, 'the panel to be back', () => window.visitor.label('hide'))
}

/** One visit for check-june-browser.mjs: in, a look at the sizes, one turn of talk, and out, all from inside. */
export async function exerciseXR(page, button, mode) {
  console.log('enter', mode)
  const visitor = await enter(page, button, mode)
  if (mode === 'AR') {
    await until(page, 'the ring on the floor', () => window.visitor.state().ring)
    await visitor.aim([0.1, 0, -1.6])
    await visitor.press()
  }
  await until(page, 'the button to talk', () => window.visitor.label('talk') === 'Talk to June')
  const { size } = await visitor.state()
  await visitor.push('adjust')
  await visitor.push('bigger')
  await until(
    page,
    'a bigger avatar',
    (size) => Math.abs(window.visitor.state().size - size * 1.2) < 0.01,
    size
  )
  await visitor.push('life')
  await until(page, 'its own size again', (size) => Math.abs(window.visitor.state().size - size) < 0.01, size)
  await visitor.push('recenter')
  await until(page, 'the two face to face', () => window.visitor.state().turned < 0.2)
  console.log('panel', (await visitor.state()).buttons.join(' '))

  await visitor.push('talk')
  await until(page, 'a turn to send', () => window.visitor.label('talk') === 'Send voice')
  await page.waitForTimeout(1100)
  await visitor.push('talk')
  await until(page, 'the end of the turn', () => window.visitor.label('talk') === 'Talk to June')
  const turns = (await visitor.visits()).length
  await page.waitForFunction(
    (turns) => performance.getEntriesByName('ci-avatar:first-viseme').length >= turns,
    turns
  )
  await leave(page, visitor)
  console.log('left', mode, 'microphone opened', await visitor.mics())
}

/** Something that has to be so, said out loud. */
function check(what, holds, found) {
  if (!holds) throw new Error(`Not so: ${what}\n${JSON.stringify(found)}`)
  console.log('ok  ', what)
}
const near = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
const idle = () => !window.visitor.has('stop')
const seated = () => window.visitor.has('stand') && !window.visitor.has('stop')
const middleOf = (points) => [0, 1, 2].map((i) => points.reduce((sum, at) => sum + at[i], 0) / points.length)
const floorOf = (surfaces) => surfaces.find(({ label }) => label === 'floor').points[0][1]
/** Whether a spot is under a surface. */
const under = ([x, , z], { points }) =>
  points.reduce((odd, [ax, , az], i) => {
    const [bx, , bz] = points.at(i - 1)
    return az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az) ? !odd : odd
  }, false)

/** In a scene of ours the visitor moves, and points at what is there. */
async function inScene(page, button, picture) {
  const visitor = await enter(page, button, 'VR')
  const [{ asked }] = await visitor.visits()
  const nosy = asked.filter((feature) => /plane|depth|hit-test|anchor|overlay/.test(feature))
  check('a scene of ours never asks to know the visitor’s room', !nosy.length, nosy)
  await visitor.look([0, 1.6, 0], [0, 1.2, -1.8])
  await visitor.frames(20)
  const start = await visitor.state()
  check('the visitor and the avatar stand face to face', start.apart < 2.3 && start.turned < 0.2, start)
  check('the panel is at hand and beside the face', start.panel.far < 0.9 && start.panel.beside > 0.4, start)
  check('it has a button to talk', (await visitor.label('talk')) === 'Talk to Maya', start.buttons)
  await picture('scene-panel')

  await withoutPanel(page, visitor, () => {})
  check('the panel can be put away and called back', true)
  await until(page, 'the end of the greeting', idle)
  await visitor.push('gestures', 0.1)
  await until(page, 'the gestures', () => window.visitor.has('wave'))
  await visitor.push('walk', 0.1)
  await until(page, 'the walks', () => window.visitor.has('come'))
  check(
    'a hand right in front of the panel presses that, and not the floor behind it',
    !(await visitor.has('stop'))
  )

  const spot = [-1, 0, -1.5]
  await visitor.aim(spot)
  await visitor.press()
  await until(page, 'a walk', () => window.visitor.has('stop'))
  await until(page, 'the end of the walk', idle)
  const walked = await visitor.state()
  check('the avatar walks to where the ray meets the floor', near(walked.avatar, spot) < 0.3, walked)

  await visitor.stick('right', 1, 0, 300)
  const turned = await visitor.state()
  const degrees = Math.round(((walked.origin - turned.origin) * 180) / Math.PI)
  check('one push of the right stick is one turn of 30 degrees', degrees === 30, degrees)
  await visitor.stick('right', -1, 0, 300)
  await visitor.stick('left', 0, 1, 700)
  const { eyes } = await visitor.state()
  check('the left stick steps the visitor about', near(eyes, walked.eyes) > 0.3, eyes)

  await visitor.pointAt('stage-thing-stove')
  await until(page, 'the name of the thing', () => window.visitor.state().tag)
  await picture('scene-thing')
  await visitor.press()
  await until(page, 'a walk to the thing', () => window.visitor.has('stop'))
  check('a thing under the ray has its name on it, and a press shows it', true)
  await visitor.push('stop')
  await until(page, 'an end to the walk and to the voice', idle)
  check('Stop on the panel ends both the walk and what is being said', true)

  await withoutPanel(page, visitor, async () => {
    await visitor.pointAt('stage-thing-chair')
    await visitor.press()
  })
  await until(page, 'a seated avatar', seated)
  check('a press on a chair sits the avatar down on it', true)
  await leave(page, visitor)
}

/** Give the avatar a place in a captured room, and look it over there. */
async function placed(page, button, picture, spot) {
  const visitor = await enter(page, button, 'AR')
  await until(page, 'the ring on the floor', () => window.visitor.state().ring)
  const before = await visitor.state()
  check(
    'nothing of the scene is in the visitor’s room, and nor is the avatar',
    !before.room && !before.avatar
  )
  await visitor.aim(spot)
  await until(
    page,
    'the ring under the ray',
    ([x, , z]) => {
      const { ring } = window.visitor.state()
      return ring && Math.hypot(ring[0] - x, ring[2] - z) < 0.15
    },
    spot
  )
  check('the ring goes where the ray meets the floor', true)
  const { ring } = await visitor.state()
  await picture('room-placing')
  await visitor.press()
  await until(page, 'the avatar', () => window.visitor.state().avatar)
  const { avatar, turned, feet } = await visitor.state()
  const floor = floorOf(await visitor.surfaces())
  check(
    'a press stands the avatar there, facing the visitor',
    near(avatar, ring) < 0.1 && turned < 0.2,
    avatar
  )
  check('its feet are on the floor of the room', Math.abs(feet - floor) < 0.05, { feet, floor })
  check('it is not asked to show what is not there', !(await visitor.has('show')))
  return visitor
}

/** In a large office with a hall: round a table, back at a call, through a loss of tracking, and after the visitor. */
async function inOffice(page, button, picture) {
  await visitorIn(page).look([0.3, 1.6, -0.9], [-0.2, 0.9, 0.7])
  const visitor = await placed(page, button, picture, [-0.45, 0, 0.7])
  await picture('room-placed')

  const hall = [0.35, 0, 2.4]
  await visitor.been()
  await visitor.aim(hall)
  await visitor.press()
  await until(page, 'a walk', () => window.visitor.has('stop'))
  await until(page, 'the end of the walk', idle)
  const sent = await visitor.state()
  check('a press on the floor sends the avatar there', near(sent.avatar, hall) < 0.3, sent)
  const tables = (await visitor.surfaces()).filter(({ label }) => label === 'table')
  const through = (await visitor.been()).filter((spot) => tables.some((table) => under(spot, table)))
  check('and it goes round the table in between', tables.length > 0 && !through.length, through[0])

  await visitor.walk([-0.2, -0.65], 600)
  await visitor.push('come')
  await until(page, 'a walk', () => window.visitor.has('stop'))
  await wait(500)
  await visitor.blind(true)
  await until(page, 'word of the loss', () => window.visitor.says('lost its place'))
  const lost = await visitor.state()
  await wait(500)
  const still = await visitor.state()
  check('it stands still while the headset has lost its place', near(still.avatar, lost.avatar) < 0.02, still)
  await visitor.blind(false)
  await until(page, 'the question', () => window.visitor.has('carry-on'))
  await wait(900)
  const waits = await visitor.state()
  check('and does not start again by itself', near(waits.avatar, lost.avatar) < 0.02, waits)
  await picture('room-question')
  await visitor.push('carry-on')
  await until(page, 'a walk', () => window.visitor.has('stop'))
  await until(page, 'the end of the walk', idle)
  const came = await visitor.state()
  check('at a word it comes, to a talking distance', came.apart > 0.85 && came.apart < 1.5, came)

  await visitor.push('follow')
  await visitor.walk([-0.5, 1.3], 1000)
  await visitor.walk([0.75, 3.1], 2300)
  await until(
    page,
    'the avatar beside the visitor',
    (from) => {
      const { avatar } = window.visitor.state()
      return Math.hypot(avatar[0] - from[0], avatar[2] - from[2]) > 0.5 && window.visitor.says('Beside you')
    },
    came.avatar
  )
  const beside = await visitor.state()
  check('it follows a visitor who walks past it', beside.apart > 0.85 && beside.apart < 1.9, beside)

  await visitor.push('stop')
  await visitor.frames(20)
  const { avatar } = await visitor.state()
  await visitor.recenter()
  await visitor.frames(20)
  const kept = await visitor.state()
  check(
    'it keeps its place in the room when the headset is recentered',
    near(kept.avatar, avatar) < 0.05,
    kept
  )
  await leave(page, visitor)
  await until(page, 'the scene', () => window.visitor.sees('scene-room'))
  check('the scene is back when the visitor leaves', true)
}

/** With a phone that knows of no furniture. It is held out before the body, and swings aside as somebody turns. */
async function withPhone(page, button) {
  await visitorIn(page).look([0, 1.6, 0], [0, 0, -1.9])
  const visitor = await enter(page, button, 'AR')
  await until(page, 'the ring on the floor', () => window.visitor.state().ring)
  await visitor.press()
  await until(page, 'the avatar', () => window.visitor.state().avatar)
  await visitor.push('follow')
  await wait(1500)
  await visitor.been()
  await visitor.turn(Math.PI, 2400, 0.45)
  await wait(4000)
  const steps = (await visitor.been()).map((at, i, all) => near(at, all[Math.max(0, i - 1)]))
  const gone = steps.reduce((sum, step) => sum + step, 0)
  check('it does not run round somebody who only turns on the spot', gone < 1.5, gone)
  await leave(page, visitor)
}

/** With bare hands, in a music room that has a couch at its far end. */
async function inMusicRoom(page, button, picture) {
  const doorway = [-0.6, 1.6, 2.2]
  await visitorIn(page).bareHanded()
  await visitorIn(page).look(doorway, [0.2, 0.7, -0.6])
  const visitor = await placed(page, button, picture, [0.1, 0.06, 0.3])
  await until(page, 'a seat', () => window.visitor.has('sit'))
  await visitor.push('gestures')
  await until(page, 'the gestures', () => window.visitor.has('wave'))
  check('a pinch opens another tab of the panel', true)
  await visitor.touch('walk')
  await until(page, 'the walks', () => window.visitor.has('sit'))
  check('and so does the tip of a finger', true)
  await visitor.touch('sit')
  await until(page, 'a seated avatar', seated)
  // So near the wall the panel hangs close by, where a hand touches and does not point.
  await visitor.look([-0.6, 1.5, 0.6], [0.5, 0.7, -1.9])
  await visitor.frames(30)
  const { avatar, hips, feet } = await visitor.state()
  const surfaces = await visitor.surfaces()
  const floor = floorOf(surfaces)
  check('it sits on the couch', hips - floor > 0.35 && hips - floor < 0.65, { hips, floor })
  check('with its feet on the floor', Math.abs(feet - floor) < 0.08, { feet, floor })
  await picture('room-seated')
  await visitor.touch('stand')
  await until(page, 'an avatar on its feet', () => window.visitor.has('sit') && !window.visitor.has('stop'))

  // The panel comes along, unless a hand points at it on its way.
  await visitor.look(doorway, [-0.6, 1.6, -2])
  // Another couch has no floor in front to come from. The avatar stands before the middle of this one.
  const byAvatar = (a, b) => near(a, avatar) - near(b, avatar)
  const couches = surfaces.filter(({ label }) => label === 'couch').map(({ points }) => points)
  const [couch] = couches.sort((a, b) => byAvatar(middleOf(a), middleOf(b)))
  await withoutPanel(page, visitor, async () => {
    await visitor.aim(middleOf([middleOf(couch), [...couch].sort(byAvatar).at(-1)]))
    await visitor.press()
  })
  await until(page, 'a seated avatar', seated)
  check('a pinch at the couch sits it down there', true)
  await leave(page, visitor)
}

async function main([address = 'http://localhost:5173', ...rest]) {
  const started = performance.now()
  const { origin } = new URL(address)
  const folder = rest.find((option) => option.startsWith('--pictures='))?.slice('--pictures='.length)
  if (folder) mkdirSync(folder, { recursive: true })
  const browser = await chromium.launch({
    args: [
      '--enable-gpu',
      ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required'
    ]
  })

  const visit = async (room, parts, phone) => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, serviceWorkers: 'block' })
    page.setDefaultTimeout(30000)
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await installIwer(page, room, phone)
    await page.addInitScript(() => localStorage.setItem('ci_avatar_onboarded', 'true'))
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.hostname === 'cdn.jsdelivr.net') return stubController(route, url.pathname)
      return url.origin === origin || !url.protocol.startsWith('http') ? route.continue() : route.abort()
    })
    // A file that is saved meanwhile must not load the page afresh half way through.
    await page.routeWebSocket(/.*/, () => {})
    await page.goto(origin + '/?env=kitchen', { waitUntil: 'domcontentloaded' })
    const button = (name) => page.getByRole('button', { name, exact: true }).first()
    await button('Show Controls').click()
    await until(page, 'the avatar', () => window.visitor.ready())
    const picture = async (name) => {
      if (!folder) return
      // What is in the headset, and none of the page.
      const content = `* { transition: none !important }
        #root *:not(:has(canvas)):not(canvas) { visibility: hidden !important }`
      const hidden = await page.addStyleTag({ content })
      await page.screenshot({ path: resolve(folder, name + '.png') })
      await hidden.evaluate((style) => style.remove())
    }
    for (const [title, part] of Object.entries(parts)) {
      console.log(`\n${title}`)
      await part(page, button, picture).catch(async (problem) => {
        await picture('failed')
        throw problem
      })
    }
    assert.equal(await visitorIn(page).mics(), 0, 'Nobody asked for the microphone')
    // The picture of a hand is on another host. The app has to do without it, and says that it does.
    const faults = errors.filter((message) => !message.includes('/generic-hand/'))
    assert.deepEqual(faults, [])
    await page.close()
  }
  try {
    await visit('office_large', { 'In a scene of ours': inScene, 'In a real office': inOffice })
    await visit(undefined, { 'With a phone': withPhone }, true)
    await visit('music_room', { 'In a real music room, with bare hands': inMusicRoom })
    console.log(`\nAll of it holds, in ${Math.round((performance.now() - started) / 1000)} seconds`)
  } finally {
    // A busy computer can take its time over this.
    await Promise.race([browser.close(), wait(5000)])
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const late = wait(180_000).then(() => Promise.reject(new Error('Not done in three minutes')))
  await Promise.race([main(process.argv.slice(2)), late]).then(
    () => process.exit(0),
    (problem) => {
      console.error(problem.message)
      process.exit(1)
    }
  )
}
