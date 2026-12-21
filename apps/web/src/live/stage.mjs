import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
const get = async (path) => await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/assets/' + path)
const v = (...p) => new T.Vector3(...p)
import { stage } from './rooms.mjs'
import { performer } from './performance.mjs'
export async function loadBody(scene, code, walking = false) {
  const sex = code[0] === 'F' ? 'Female' : 'Male'
  const [model, an] = await Promise.all([
    get('avatars/rocketbox/' + sex + '_Adult_' + code.slice(1) + '.mid.glb'),
    get('animations/rocketbox/rocketbox-anims-' + sex.toLowerCase() + '.glb')
  ])
  const a = model.scene
  let mesh
  a.traverse((o) => {
    if (o.isSkinnedMesh) {
      o.frustumCulled = false
      if (o.morphTargetInfluences) mesh = o
    }
  })
  const act = {}
  const mixer = new T.AnimationMixer(a)
  let stride = 0
  for (const clip of an.animations.filter(
    (c) => ['talk', 'listen', 'idle', 'wave'].includes(c.name) || (walking && c.name === 'walk')
  )) {
    if (clip.name === 'walk') {
      const position = clip.tracks.find((t) => t.name === 'Bip01_Pelvis.position')?.values
      if (position) stride = Math.hypot(position.at(-1) - position[2], position.at(-3) - position[0])
    }
    clip.tracks = clip.tracks.filter((t) =>
      /^Bip01_(Pelvis|Spine\d?|[LR]_(Clavicle|UpperArm|Forearm|Hand|Finger\d+|Thigh|Calf|Foot|Toe0))\.quaternion$/.test(
        t.name
      )
    )
    act[clip.name] = mixer
      .clipAction(clip)
      .play()
      .setEffectiveWeight(clip.name === 'talk' ? 1 : 0)
  }
  scene.add(a)
  const bone = (name) => a.getObjectByName('Bip01_' + name)
  const at = (name) => bone(name).getWorldPosition(v())
  mixer.setTime(1.6)
  a.updateMatrixWorld(true)
  return { a, at, bone, mixer, act, mesh, stride }
}

export async function mount(el, story, signal, frame) {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  const camera = new T.PerspectiveCamera(28, 1, 0.02, 60)
  const scene = new T.Scene()
  const light = (x, y, z, i, c) => {
    const l = new T.DirectionalLight(c, i)
    l.position.set(x, y, z)
    scene.add(l)
    return l
  }
  const key = light(-3, 4, 4, 1.9, 0xffeddc),
    fill = light(4, 2, 1, 0.8, 0xc3defa),
    rim = light(1, 2, -2, 2.1, 0xffefcd)
  const hemi = new T.HemisphereLight(0xfff5ef, 0xffd7ca, 1.25)
  scene.add(hemi)
  let raf = 0,
    disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    cancelAnimationFrame(raf)
    scene.traverse((o) => {
      o.geometry?.dispose()
      for (const mat of [o.material].flat())
        if (mat) {
          mat.map?.dispose()
          mat.dispose()
        }
    })
    scene.environment?.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }
  try {
    const [avatar, env] = await Promise.all([
      loadBody(scene, story.code),
      new HDRLoader().loadAsync('/assets/environments/studio_small_03_1k.hdr')
    ])
    scene.environment = env
    env.mapping = T.EquirectangularReflectionMapping
    if (signal.aborted) {
      dispose()
      return
    }
    signal.addEventListener('abort', dispose, { once: true })
    const { a } = avatar
    const world = stage(story.id, scene),
      act = performer(avatar, story)
    let w = 0,
      h = 0,
      previous = 0
    const ht = story.code[0] === 'M' ? 1.682 : 1.604
    renderer.setPixelRatio(Math.min(1.65, devicePixelRatio))
    renderer.setClearColor(0x000000, 0)
    const bg = document.createElement('canvas')
    bg.className = 'live-back'
    const ctx = bg.getContext('2d')
    el.replaceChildren(bg, renderer.domElement)
    function portrait() {
      camera.position.set(0.04, ht + 0.007, 2.09)
      camera.lookAt(0, ht - 0.133, 0.068)
    }
    function draw(ms) {
      if (disposed) return
      raf = requestAnimationFrame(draw)
      if (ms - previous < 1000 / 36 || document.hidden) return
      previous = ms
      const t = ms * 0.001
      const { line, clock, listen, detail } = frame()
      if (!el.clientWidth || !el.clientHeight) return
      if (el.clientWidth !== w || el.clientHeight !== h) {
        w = el.clientWidth
        h = el.clientHeight
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        portrait()
        world.room.visible = true
        world.detail.visible = a.visible = false
        scene.background = new T.Color(story.id === 'moon' ? 0x091e37 : 0x3e4a4b)
        scene.environmentIntensity = 0.28
        key.intensity = 0.64
        fill.intensity = 0.44
        hemi.intensity = 0.58
        rim.intensity = 0.28
        renderer.render(scene, camera)
        bg.width = w
        bg.height = h
        ctx.drawImage(renderer.domElement, 0, 0, w, h)
        world.room.visible = false
      }
      world.detail.visible = detail
      a.visible = !detail
      if (detail) {
        const id = story.id
        const dt = (1 + Math.sin(t * 0.68)) * 1.07
        world.update(t)
        if (id === 'supper') {
          camera.position.set(0.257 - 0.048 * dt, 0.648 - 0.024 * dt, 0.887 - 0.057 * dt)
          camera.lookAt(0, 0.09, -0.025)
        } else if (id === 'wheels') {
          camera.position.set(-0.89 + 0.119 * dt, 0.22 - 0.055 * dt, 2.61 - 0.15 * dt)
          camera.lookAt(0, 0.018, 0)
        } else if (id === 'moon') {
          camera.position.set(0.032 * dt, 0.0, 3.02)
          camera.lookAt(0, 0, 0)
        } else {
          camera.position.set(0.286 - 0.051 * dt, -0.79, 1.28 - 0.054 * dt)
          camera.lookAt(0.008, 0, 0)
        }

        scene.background = new T.Color(id === 'moon' ? 0x05152c : 0x826655)
        scene.environmentIntensity = 0.23
        key.intensity = 0.38
        fill.intensity = 0.42
        hemi.intensity = 0.55
        rim.intensity = 0.21
      } else {
        portrait()
        scene.background = null
        scene.environmentIntensity = 0.39
        key.intensity = 2.02
        fill.intensity = 0.56
        hemi.intensity = 0.95
        rim.intensity = 2.75
        rim.color.set(story.accent)
        act(t, 0.021, line, clock, listen)
      }
      renderer.render(scene, camera)
    }
    draw(performance.now())
  } catch (e) {
    dispose()
    throw e
  }
}
