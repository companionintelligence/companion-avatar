import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import { loadBody } from '../live/stage.mjs'
import { performer } from '../live/performance.mjs'
import type { LiveSession } from '../live/session'
import { Walker, delta, heading, free, inside, distance, type Point, type Area } from './navigation'
import { Room, corners } from './room'
import { courtyard, demoArea, shadow } from './court'
import { Panel } from './panel'
import { walkRelative } from './relative'

export interface WalkState {
  mode: string
  message: string
  source: string
  xr: boolean
  placed: boolean
}
type Host = {
  update: (state: WalkState) => void
  speak: () => void
  voice: () => string
  motion?: LiveSession
  direct: () => boolean
  directVoice: () => void
  session?: LiveSession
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
  let walker = new Walker({ x: -2.08, z: -0.66 }),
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
    tracking = false,
    entering = false
  let lastInput: XRInputSource | undefined
  let missingRayAt: number | undefined
  const manual: Area['circles'] = []
  const say = (s: string) => {
    note = s
    until = performance.now() + 2100
  }
  const tell = () => {
    const source = session ? room.source : 'Practice courtyard'
    let message = performance.now() < until ? note : walker.status
    if (tool === 'Block') message = 'Point at an obstacle to mark or remove it'
    if (tool === 'Move me') message = 'Select a new position for yourself'
    if (tool === 'Place' || !placed) message = 'Select clear floor to place ' + story.name
    if (session && !area.bounds.length)
      message = 'Select clear floor corners in order · ' + room.manual.length + ' / 4'
    const mode = tool || walker.mode
    const state = { mode, message, xr: !!session, source, placed }
    const key = JSON.stringify(state)
    if (shown !== key) {
      host.update(state)
      shown = key
    }
    if (session) {
      const buttons = !area.bounds.length
        ? ['Undo', 'Reset']
        : [
            'Follow',
            'Stay',
            'Explore',
            'Block',
            'Place',
            ...(host.voice() ? [host.voice()] : []),
            ...(host.direct() ? ['Move'] : [])
          ]
      const hint =
        missingRayAt !== undefined && performance.now() - missingRayAt > 2800
          ? 'No pointer · Switch to hands or controllers, then re-enter AR'
          : message + '   ·   ' + source
      panel.update(head, look, hint, [...buttons, 'Exit'], mode)
    }
  }
  function supersedeMovement() {
    host.session?.supersedeMovement()
    host.motion?.supersedeMovement()
  }
  function command(name: string, fromVoice = false) {
    if (!fromVoice && ['Stay', 'Follow', 'Explore', 'Block', 'Place'].includes(name)) supersedeMovement()
    note = ''
    until = 0
    if (name === 'Exit') {
      void session?.end()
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
    if (name === 'Small' || name === 'Full size') {
      scale = name === 'Small' ? 0.64 : 1
      return
    }
    if (name === 'Move me') {
      tool = tool === name ? '' : name
      return
    }
    if (name === 'Block' || name === 'Place') {
      walker.stop()
      tool = tool === name ? '' : name
      return
    }
    tool = ''
    if (name === 'Come' || name === 'Left' || name === 'Right') {
      if (placed && (!session || tracking)) walkRelative(name, walker, area, head, look)
      return
    }
    if (name === 'Follow' || name === 'Stay' || name === 'Explore') {
      if (placed) walker.command(name)
    } else if (name === 'Move' && host.direct()) host.directVoice()
    else if (name === host.voice()) host.speak()
  }
  function at(p: Point) {
    if (!Number.isFinite(p.x + p.z)) return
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
    if (tool === 'Block') {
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
      walker = new Walker(p)
      walker.yaw = heading(p, head)
      placed = true
      weight = 0
      tool = ''
    } else walker.command('Walk', p)
  }
  function point(select: boolean) {
    const hit = session ? panel.pick(ray) : null
    cursor.visible = !!hit
    focus.visible = false
    if (hit) {
      cursor.position.copy(hit.point)
      if (select && hit.action) command(hit.action)
      return
    }
    const p = ray.ray.intersectPlane(plane, new T.Vector3())
    if (!p || distance(p, head) > 9) return
    const q = { x: p.x, z: p.z }
    focus.visible = true
    focus.position.set(p.x, 0.018, p.z)
    focus.material.color.setHex(!area.bounds.length || tool === 'Block' || free(p, area) ? 0x26b498 : 0xe66543)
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
    if (!space || !tracking) return
    const pose = frame.getPose(input.targetRaySpace, space)
    if (!pose) return
    const mat = new T.Matrix4().fromArray(pose.transform.matrix)
    ray.ray.origin.setFromMatrixPosition(mat)
    ray.ray.direction.set(0, 0, -1).transformDirection(mat)
    point(select)
    return true
  }
  function selected(e: XRInputSourceEvent) {
    lastInput = e.inputSource
    if (aim(e.frame, e.inputSource, true)) missingRayAt = undefined
  }
  function halt() {
    walker.stop('Paused')
    tracking = false
    missingRayAt = undefined
    host.motion?.stop()
    host.session?.stop()
    cursor.visible = focus.visible = false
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
    if (document.hidden || (session && session.visibilityState !== 'visible')) halt()
  }
  let roomBound: XRBoundedReferenceSpace | undefined
  function ended() {
    halt()
    space?.removeEventListener('reset', reset)
    session?.removeEventListener('select', selected)
    session?.removeEventListener('visibilitychange', hidden)
    session = space = roomBound = lastInput = undefined
    room = new Room()
    area = demoArea
    tool = ''
    head = new T.Vector3(0, 1.62, 2.55)
    look = Math.PI
    walker = new Walker({ x: -2.08, z: -0.66 })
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
        optionalFeatures: ['bounded-floor', 'plane-detection', 'depth-sensing'],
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
      await renderer.xr.setSession(xr)
      space = renderer.xr.getReferenceSpace() ?? undefined
      if (!space) throw Error('No tracked floor')
      xr.addEventListener('end', ended, { once: true })
      xr.addEventListener('select', selected)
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
      if (!space || !frame || session.visibilityState !== 'visible') {
        halt()
        return
      }
      const pose = frame.getViewerPose(space)
      if (!pose) {
        halt()
        return
      }
      tracking = true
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
      const tracked = (active && aim(frame, active)) || src.some((s) => s !== active && aim(frame, s))
      if (tracked) missingRayAt = undefined
      else missingRayAt ??= performance.now()
    } else {
      if (entering || !container.clientWidth || !container.clientHeight) return
      area = { ...demoArea, circles: manual }
      if (width !== container.clientWidth || height !== container.clientHeight) {
        width = container.clientWidth
        height = container.clientHeight
        camera.aspect = width / height
        renderer.setSize(width, height, false)
        const back = Math.max(5.65, 4.7 / camera.aspect)
        camera.position.set(0, 2.85 + (back - 5.65) * 0.28, back)
        camera.lookAt(0, 0.83, 0)
        camera.updateProjectionMatrix()
      }
    }
    if (placed && session && (!area.bounds.length || !area.bounds.every((b) => inside(head, b))))
      walker.stop('Outside walk area')
    else if (placed) walker.tick(dt, area, head, look)
    model.visible = contact.visible = placed
    const p = walker.position
    if (placed) {
      const live = host.session?.frame()
      const angle = T.MathUtils.clamp(delta(walker.yaw, heading(p, head)), -0.46, 0.46)
      weight = T.MathUtils.damp(weight, Math.min(1, walker.speed / 0.6), 15, dt)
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
