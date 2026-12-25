import {
  closeCrisisHelp,
  crisisHelpFor,
  helpSign,
  MODEL_NOTICE,
  noticeSign,
  paintSign,
  SIGN_PIXELS_PER_METRE,
  type Paragraph
} from '@ci-avatar/core'
import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { loadBody } from '../live/stage.mjs'
import { performer } from '../live/performance.mjs'
import type { LiveSession } from '../live/session'
import {
  Room,
  Walker,
  corners,
  delta,
  distance,
  free,
  heading,
  inside,
  walkRelative,
  type Area,
  type Point
} from './navigation'
import { courtyard, demoArea, shadow } from './court'
import { Panel } from './panel'
import { gripStops, inputHint, pointerMissing } from './inputs'
import { frameWalker, resizeCourtyard } from './framing'
import { Tracking } from './tracking'

export interface WalkState {
  mode: string
  message: string
  source: string
  xr: boolean
  placed: boolean
  /** A walk was cut short, and waits for Resume. */
  held: boolean
}
/** Walks to a point worked out from where the visitor stands. */
const relative = ['Come', 'Closer', 'Front', 'Back', 'Left', 'Right'] as const
type Host = {
  update: (state: WalkState) => void
  speak: () => void
  voice: () => string
  motion?: LiveSession
  direct: () => boolean
  directVoice: () => void
  session?: LiveSession
  /** An AI model answers. Without one, only voice commands are understood. */
  answers: boolean
}
const outsideArea = 'Step back onto the marked floor'

/** A walker that makes way for a person who comes close. */
function companion(position: Point, yaw = 0) {
  const walker = new Walker(position, yaw)
  walker.yields = true
  return walker
}

/** What the page says itself, as a sign on the panel. The panel hangs farther away than the signs are made for. */
function sign(paragraphs: Paragraph[], above: boolean) {
  const map = paintSign(paragraphs)
  const metres = 1.48 / SIGN_PIXELS_PER_METRE
  const height = map.image.height * metres
  const mesh = new T.Mesh(
    new T.PlaneGeometry(map.image.width * metres, height),
    new T.MeshBasicMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })
  )
  mesh.position.y = (above ? 1 : -1) * (0.115 + height / 2)
  mesh.renderOrder = 30
  return mesh
}

export async function createWalk(
  container: HTMLDivElement,
  story: { id: string; code: string; name: string },
  host: Host,
  signal: AbortSignal
) {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(39, 1, 0.025, 70)
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' })
  renderer.xr.enabled = true
  renderer.xr.setReferenceSpaceType('local-floor')
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.setClearColor(0, 0)
  const sun = new T.DirectionalLight(0xffefcf, 2.25)
  sun.position.set(-3, 6, 4)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -6, right: 6, bottom: -6, top: 6, near: 0.1, far: 21 })
  sun.shadow.bias = -0.00035
  sun.shadow.normalBias = 0.016
  sun.shadow.camera.updateProjectionMatrix()
  scene.add(sun, new T.HemisphereLight(0xfcfaff, 0xffe6be, 1.04))
  const court = courtyard(),
    dome = new T.Color('#b9e0e2')
  const haze = new T.Fog(0xe9ebcd, 8, 29)
  scene.add(court)
  scene.background = dome
  scene.fog = haze
  const model = new T.Group()
  scene.add(model)
  const [body, hdr] = await Promise.all([
    loadBody(scene, story.code, true),
    new HDRLoader().loadAsync('/assets/environments/studio_small_03_1k.hdr').catch(() => null)
  ]).catch((e) => {
    renderer.dispose()
    throw e
  })
  if (!body.act.walk || !(body.stride > 0.6)) {
    renderer.dispose()
    throw Error('Missing walk animation')
  }
  if (hdr) {
    hdr.mapping = T.EquirectangularReflectionMapping
    scene.environment = hdr
    scene.environmentIntensity = 0.28
  }
  body.a.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.castShadow = true
      o.receiveShadow = false
    }
  })
  model.add(body.a)
  const perform = performer(body, story)
  const contact = shadow(),
    panel = new Panel()
  panel.mesh.visible = false
  // In AR nothing of the page is in sight.
  const notice = sign(noticeSign(MODEL_NOTICE), false)
  notice.visible = host.answers
  panel.mesh.add(notice)
  let help: ReturnType<typeof sign> | undefined
  let dangers = crisisHelpFor()
  /** Where to find help, while the card for it is open on the page. */
  function showHelp(now: typeof dangers) {
    if (help) {
      panel.mesh.remove(help)
      help.geometry.dispose()
      help.material.map?.dispose()
      help.material.dispose()
    }
    dangers = now
    help = now.length ? sign(helpSign(now), true) : undefined
    if (help) panel.mesh.add(help)
  }
  showHelp(dangers)
  const routeDots = new T.InstancedMesh(
    new T.CircleGeometry(0.034, 14).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x087676 }),
    128
  )
  routeDots.frustumCulled = false
  const marks = new T.InstancedMesh(
    new T.RingGeometry(0.33, 0.37, 48).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0xfd865d, side: T.DoubleSide }),
    20
  )
  marks.frustumCulled = false
  const dot = new T.Object3D()
  const cursor = new T.Mesh(
    new T.SphereGeometry(0.018, 10, 10),
    new T.MeshBasicMaterial({ color: 0x8dffe3, depthTest: false, depthWrite: false })
  )
  cursor.renderOrder = 31
  // Draw from the runtime ray, leaving a gap around the eye for head rays.
  const beam = new T.Mesh(
    new T.CylinderGeometry(0.0024, 0.0038, 1, 8, 1, true).rotateX(Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x72ddd4, transparent: true, opacity: 0.82, depthWrite: false })
  )
  beam.visible = false
  const endpoint = new T.Vector3()
  let pointing = ''
  scene.add(beam)
  function showBeam(point: T.Vector3, valid = true) {
    if (!session || !tracking.on) return
    const origin = ray.ray.origin
    const length = origin.distanceTo(point)
    const gap = origin.distanceTo(head) < 0.18 ? 0.32 : 0.03
    if (length <= gap) return
    beam.visible = true
    beam.material.color.setHex(valid ? 0x72ddd4 : 0xff8866)
    beam.scale.z = length - gap
    ray.ray.at((length + gap) / 2, beam.position)
    beam.lookAt(point)
  }
  const ring = (outer: number, color: number) =>
    new T.Mesh(
      new T.RingGeometry(outer - 0.019, outer, 48).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color, side: T.DoubleSide })
    )
  const focus = ring(0.12, 0x42fdd4),
    me = ring(0.19, 0x035854)
  const cap = new T.Mesh(
    new T.ConeGeometry(0.09, 0.16, 3).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x035854 })
  )
  me.add(cap)
  scene.add(contact, routeDots, marks, panel.mesh, cursor, focus, me)
  const ray = new T.Raycaster(),
    plane = new T.Plane(new T.Vector3(0, 1, 0), 0)
  let room = new Room(),
    space: XRReferenceSpace | undefined,
    session: XRSession | undefined
  let head = new T.Vector3(0, 1.62, 2.55),
    look = Math.PI,
    area = demoArea
  let walker = companion({ x: -2.08, z: -0.66 }),
    placed = true,
    tool = '',
    scale = 1,
    weight = 0,
    shown = '',
    note = '',
    until = 0
  let prev = 0,
    width = 0,
    height = 0,
    disposed = false,
    more = false,
    entering = false
  const tracking = new Tracking()
  let lastInput: XRInputSource | undefined
  let missingRayAt: number | undefined
  const manual: Area['circles'] = []
  const say = (s: string) => {
    note = s
    until = performance.now() + 2100
  }
  const tell = () => {
    const source = session ? room.source : 'Practice courtyard'
    const held = walker.held && tracking.on && walker.status === 'Paused'
    let message = held ? 'Paused. Select Resume to carry on' : walker.status
    if (tool === 'Mark') message = 'Point at an obstacle to mark or remove it'
    if (tool === 'Move me') message = 'Select a new position for yourself'
    if (tool === 'Place' || !placed) message = 'Select clear floor to place ' + story.name
    // Why the last spot was refused, whatever it was chosen for.
    if (performance.now() < until) message = note
    if (session && !area.bounds.length)
      message = 'Select clear floor corners in order · ' + room.manual.length + ' / 4'
    const mode = tool || walker.mode
    const state = { mode, message, xr: !!session, source, placed, held }
    const key = JSON.stringify(state)
    if (shown !== key) {
      host.update(state)
      shown = key
    }
    if (session) {
      const buttons = !area.bounds.length
        ? ['Undo', 'Reset']
        : more
          ? ['Closer', 'Back', 'Left', 'Right', 'Mark', 'Place', 'Less']
          : [
              held ? 'Resume' : 'Follow',
              'Stay',
              'Come',
              'Explore',
              ...(host.voice() ? [host.voice()] : []),
              ...(host.direct() ? ['Move'] : []),
              'More'
            ]
      const hint = pointerMissing(missingRayAt, performance.now(), session.interactionMode)
        ? 'No pointer · Switch to hands or controllers, then re-enter AR'
        : message + '   ·   ' + (pointing || source)
      panel.update(head, look, hint, [...buttons, 'Exit'], mode)
    }
  }
  function supersedeMovement() {
    host.session?.supersedeMovement()
    host.motion?.supersedeMovement()
  }
  function command(name: string, fromVoice = false) {
    const walks = ['Stay', 'Follow', 'Explore', 'Resume', 'Mark', 'Place', ...relative]
    if (!fromVoice && walks.includes(name)) supersedeMovement()
    note = ''
    until = 0
    if (name === 'Exit') {
      void session?.end()
      return
    }
    if (name === 'Close help') {
      closeCrisisHelp()
      return
    }
    if (name === 'Undo') {
      room.manual.pop()
      return
    }
    if (name === 'Reset') {
      room.manual = []
      return
    }
    if (name === 'More' || name === 'Less') {
      more = name === 'More'
      return
    }
    if (name === 'Small' || name === 'Full size') {
      scale = name === 'Small' ? 0.64 : 1
      return
    }
    if (name === 'Move me') {
      tool = tool === name ? '' : name
      return
    }
    if (name === 'Mark' || name === 'Place') {
      walker.stop()
      tool = tool === name ? '' : name
      return
    }
    tool = ''
    const order = relative.find((option) => option === name)
    if (order) {
      if (placed && tracking.on) walkRelative(order, walker, area, head, look)
      return
    }
    if (name === 'Resume') {
      walker.resume()
      return
    }
    if (name === 'Follow' || name === 'Stay' || name === 'Explore') {
      if (placed) walker.command(name)
    } else if (name === 'Move' && host.direct()) host.directVoice()
    else if (name === host.voice()) host.speak()
  }
  function at(p: Point) {
    if (!Number.isFinite(p.x + p.z)) return
    until = 0
    if (!area.bounds.length && session) {
      if (room.manual.length >= 4 || distance(p, head) > 6) return
      room.manual.push({ ...p })
      if (room.manual.length === 4 && !corners(room.manual)) room.manual = []
      return
    }
    if (!area.bounds.every((poly) => inside(p, poly))) {
      say('Outside the walk area')
      return
    }
    if (tool === 'Mark') {
      const list = session ? room.markers : manual
      const i = list.findIndex((c) => distance(p, c) < 0.43)
      if (i >= 0) list.splice(i, 1)
      else if (list.length < 16 && (!placed || distance(p, walker.position) > 0.68))
        list.push({ ...p, radius: 0.36 })
      tool = ''
      return
    }
    if (!free(p, area)) {
      say('That spot is blocked')
      return
    }
    if (tool === 'Move me' && !session) {
      if (distance(p, walker.position) < 0.9) {
        say('Leave space for ' + story.name)
        return
      }
      head.set(p.x, 1.62, p.z)
      tool = ''
      return
    }
    if (distance(p, head) < 0.9) {
      say('Select a spot farther away')
      return
    }
    supersedeMovement()
    if (tool === 'Place' || !placed) {
      walker = companion(p, heading(p, head))
      placed = true
      weight = 0
      tool = ''
    } else walker.command('Walk', p)
  }
  function point(select: boolean) {
    const closing = session && help && ray.intersectObject(help, false)[0]
    const hit = closing ? { point: closing.point, action: 'Close help' } : session ? panel.pick(ray) : null
    panel.hover = hit?.action
    cursor.visible = !!hit
    focus.visible = false
    if (hit) {
      cursor.position.copy(hit.point)
      showBeam(hit.point)
      if (select && hit.action) command(hit.action)
      return
    }
    const p = ray.ray.intersectPlane(plane, endpoint)
    if (!p || distance(p, head) > 9) return
    const q = { x: p.x, z: p.z }
    focus.visible = true
    focus.position.set(p.x, 0.018, p.z)
    const valid =
      !area.bounds.length ||
      (area.bounds.every((poly) => inside(p, poly)) &&
        (tool === 'Mark' || (free(p, area) && distance(p, head) >= 0.9)))
    focus.material.color.setHex(valid ? 0x26b498 : 0xe66543)
    showBeam(p, valid)
    if (select) at(q)
  }
  function mouse(e: PointerEvent) {
    if (session || entering) return
    const r = renderer.domElement.getBoundingClientRect()
    ray.setFromCamera(
      new T.Vector2((2 * (e.clientX - r.left)) / r.width - 1, 1 - (2 * (e.clientY - r.top)) / r.height),
      camera
    )
    point(e.type === 'pointerup')
  }
  function aim(frame: XRFrame, input: XRInputSource, select = false) {
    if (!space || !tracking.on) return
    const pose = frame.getPose(input.targetRaySpace, space)
    if (!pose) return
    const mat = new T.Matrix4().fromArray(pose.transform.matrix)
    ray.ray.origin.setFromMatrixPosition(mat)
    ray.ray.direction.set(0, 0, -1).transformDirection(mat)
    pointing = inputHint(input)
    point(select)
    return true
  }
  function grip(e: XRInputSourceEvent) {
    if (gripStops(e.inputSource, tracking.on && session?.visibilityState === 'visible', placed)) command('Stay')
  }
  function selected(e: XRInputSourceEvent) {
    lastInput = e.inputSource
    if (aim(e.frame, e.inputSource, true)) missingRayAt = undefined
  }
  function hush() {
    host.motion?.stop()
    host.session?.stop()
  }
  /** Nothing can be pointed at while the headset does not know where it is, and the walk waits. */
  function lose(now: number) {
    beam.visible = cursor.visible = focus.visible = false
    panel.hover = undefined
    pointing = ''
    missingRayAt = undefined
    if (tracking.lost(now, walker)) hush()
  }
  function halt() {
    lose(performance.now())
    walker.stop('Paused')
    hush()
  }
  function reset() {
    halt()
    room = new Room(roomBound)
    area = room.area
    placed = false
    tool = ''
    panel.reset()
  }
  function hidden() {
    if (!document.hidden && (!session || session.visibilityState === 'visible')) return
    lose(performance.now())
    if (document.hidden || session?.visibilityState === 'hidden') hush()
  }
  let roomBound: XRBoundedReferenceSpace | undefined
  function ended() {
    halt()
    space?.removeEventListener('reset', reset)
    session?.removeEventListener('select', selected)
    session?.removeEventListener('squeeze', grip)
    session?.removeEventListener('visibilitychange', hidden)
    session = space = roomBound = lastInput = undefined
    room = new Room()
    area = demoArea
    tool = ''
    more = false
    head = new T.Vector3(0, 1.62, 2.55)
    look = Math.PI
    walker = companion({ x: -2.08, z: -0.66 })
    placed = true
    manual.length = 0
    scene.background = dome
    scene.fog = haze
    court.visible = me.visible = true
    panel.mesh.visible = false
    renderer.shadowMap.enabled = true
    sun.castShadow = true
    camera.fov = 39
    camera.zoom = 1
    camera.near = 0.025
    camera.far = 70
    width = 0
    prev = 0
    until = 0
    note = ''
  }
  async function enter() {
    if (!navigator.xr || session || entering || disposed) return
    entering = true
    let xr: XRSession | undefined
    try {
      xr = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['local-floor'],
        optionalFeatures: ['bounded-floor', 'plane-detection', 'depth-sensing', 'hand-tracking'],
        depthSensing: {
          usagePreference: ['cpu-optimized'],
          dataFormatPreference: ['float32', 'luminance-alpha'],
          matchDepthView: true
        }
      })
      if (disposed) {
        await xr.end()
        return
      }
      host.motion?.stop()
      host.session?.stop()
      session = xr
      court.visible = me.visible = model.visible = contact.visible = focus.visible = cursor.visible = false
      routeDots.count = marks.count = 0
      scene.background = null
      scene.fog = null
      renderer.shadowMap.enabled = false
      sun.castShadow = false
      renderer.setClearColor(0, 0)
      roomBound = (await xr.requestReferenceSpace('bounded-floor').catch(() => undefined)) as
        | XRBoundedReferenceSpace
        | undefined
      camera.clearViewOffset()
      width = 0
      await renderer.xr.setSession(xr)
      space = renderer.xr.getReferenceSpace() ?? undefined
      if (!space) throw Error('No tracked floor')
      xr.addEventListener('end', ended, { once: true })
      xr.addEventListener('select', selected)
      xr.addEventListener('squeeze', grip)
      xr.addEventListener('visibilitychange', hidden)
      space.addEventListener('reset', reset)
      reset()
      panel.mesh.visible = true
      prev = 0
    } catch (e) {
      await xr?.end().catch(() => {})
      ended()
      throw e
    } finally {
      entering = false
    }
  }
  const headForward = new T.Vector3()
  function draw(ms: number, frame?: XRFrame) {
    if (disposed) return
    const dt = Math.min(0.05, Math.max(0, (ms - prev) / 1000))
    prev = ms
    if (session) {
      const pose = session.visibilityState === 'visible' && space && frame?.getViewerPose(space)
      if (!space || !frame || !pose) {
        lose(ms)
        return
      }
      tracking.found(ms, walker)
      head.setFromMatrixPosition(new T.Matrix4().fromArray(pose.transform.matrix))
      const forward = headForward
        .set(0, 0, -1)
        .transformDirection(new T.Matrix4().fromArray(pose.transform.matrix))
      if (Math.hypot(forward.x, forward.z) > 0.15) look = Math.atan2(forward.x, forward.z)
      room.update(frame, space, pose, ms)
      area = room.area
      const src = Array.from(session.inputSources)
      const active =
        lastInput && src.includes(lastInput) ? lastInput : (src.find((s) => s.handedness === 'right') ?? src[0])
      cursor.visible = focus.visible = false
      // Input may arrive after the Android system sheet closes. A missing ray
      // should show recovery instructions, never auto-select a gaze target.
      beam.visible = false
      panel.hover = undefined
      pointing = ''
      const tracked = (active && aim(frame, active)) || src.some((s) => s !== active && aim(frame, s))
      if (tracked) missingRayAt = undefined
      else missingRayAt ??= performance.now()
    } else {
      if (entering || !container.clientWidth || !container.clientHeight) return
      tracking.found(ms, walker)
      area = { ...demoArea, circles: manual }
      if (width !== container.clientWidth || height !== container.clientHeight) {
        width = container.clientWidth
        height = container.clientHeight
        resizeCourtyard(camera, width, height)
        renderer.setSize(width, height, false)
      }
    }
    const outside = session && area.bounds.length && !area.bounds.every((b) => inside(head, b))
    if (placed && outside) {
      // A walk that already waits for Resume keeps waiting for it.
      if (!walker.held) walker.hold(outsideArea)
    } else if (placed) {
      // Following waits at the edge. It goes on when the wearer is back on the floor it knows.
      if (walker.status === outsideArea) {
        walker.status = 'Staying here'
        walker.resume()
      }
      walker.tick(dt, area, head, look, undefined, session?.interactionMode === 'screen-space')
    }
    model.visible = contact.visible = placed
    const p = walker.position
    if (!session) frameWalker(camera, p)
    if (placed) {
      const live = host.session?.frame()
      const angle = T.MathUtils.clamp(delta(walker.yaw, heading(p, head)), -0.46, 0.46)
      weight = T.MathUtils.damp(weight, Math.min(1, Math.abs(walker.speed) / 0.6), 15, dt)
      model.position.set(p.x, 0, p.z)
      model.rotation.y = walker.yaw
      model.scale.setScalar(scale)
      perform(ms * 0.001, angle, live?.line, live?.clock ?? 0, live?.listen ?? false, {
        weight,
        distance: walker.travelled / scale
      })
      // Toe pivots on the two rigs are slightly above the sole.
      const toe = Math.min(body.at('L_Toe0').y, body.at('R_Toe0').y)
      model.position.y = 0.017 * scale - toe
      contact.position.set(p.x, 0.009, p.z)
      contact.scale.set(1.04 * scale, 0.73 * scale, 1)
    }
    me.position.set(head.x, 0.012, head.z)
    let n = 0,
      from = p
    for (const to of walker.path) {
      const d = distance(from, to),
        a = heading(from, to)
      for (let i = 0.085; i < d && n < 128; i += 0.125) {
        dot.position.set(from.x + i * Math.sin(a), 0.012, from.z + i * Math.cos(a))
        dot.updateMatrix()
        routeDots.setMatrixAt(n++, dot.matrix)
      }
      from = to
    }
    routeDots.count = n
    routeDots.instanceMatrix.needsUpdate = true
    routeDots.material.color.setHex(session ? 0x84ffe3 : 0x056d65)
    n = 0
    for (const c of session ? [...room.markers, ...room.manual] : manual) {
      dot.position.set(c.x, 0.016, c.z)
      dot.scale.setScalar('radius' in c ? 1 : 0.34)
      dot.updateMatrix()
      marks.setMatrixAt(n++, dot.matrix)
    }
    dot.scale.setScalar(1)
    marks.count = n
    marks.instanceMatrix.needsUpdate = true
    tell()
    if (dangers !== crisisHelpFor()) showHelp(crisisHelpFor())
    const opacity = placed && walker.path.length && !cursor.visible && tool === '' ? 0.22 : 1
    panel.mesh.material.opacity = T.MathUtils.damp(panel.mesh.material.opacity, opacity, 9, dt)
    renderer.render(scene, camera)
  }
  function dispose() {
    if (disposed) return
    disposed = true
    renderer.setAnimationLoop(null)
    document.removeEventListener('visibilitychange', hidden)
    if (session) void session.end().catch(() => {})
    body.mixer.stopAllAction()
    scene.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        obj.geometry.dispose()
        for (const m of [obj.material].flat()) {
          m.map?.dispose()
          m.dispose()
        }
        if (obj instanceof T.InstancedMesh) obj.dispose()
      }
    })
    sun.shadow.dispose()
    hdr?.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
  if (signal.aborted) dispose()
  else {
    signal.addEventListener('abort', dispose, { once: true })
    document.addEventListener('visibilitychange', hidden)
    container.replaceChildren(renderer.domElement)
    renderer.domElement.addEventListener('pointerup', mouse)
    renderer.domElement.addEventListener('pointermove', mouse)
    renderer.domElement.addEventListener('pointerleave', () => {
      focus.visible = false
    })
    renderer.setAnimationLoop(draw)
  }
  return { command, enter }
}
