/** The app's scene, as something to measure: it changes the avatar and the settings, and times the frames. */
import { AvatarState } from '@ci-avatar/core'
import { _roots, addAfterEffect, addEffect, type RootState } from '@react-three/fiber'
import * as THREE from 'three'
import { setAvatarShadows } from '../../../../packages/core/src/components/scene/avatar/avatarShadows'
import { mean, median, paceOf, screenRate, timeOfOne, type Pace } from './frames'
import type { Setting } from './plan'
import { SettingState } from './settings'

/** Given to the scene after each change, before anything is measured: new buffers, and the queue of the setting before. */
const SETTLE_MS = 150
/** How long the chip draws without a pause, at least, to find the time of one drawing. */
const DRAWING_MS = 60
/** Longer than a slow connection needs for an avatar. */
const LOAD_MS = 120_000

interface TimerQuery {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

export interface Load {
  /** From the choice to the picture. For the first avatar, from opening the page. */
  ms: number
  /** The part of it until the last file was there. */
  files: number
  bytes: number
}

export interface Drawing {
  ms: number
  calls: number
  triangles: number
  points: number
}

export interface Watched extends Pace {
  /** Milliseconds of JavaScript in a frame. */
  script: number
  /** Milliseconds the graphics chip took for the picture, where the browser tells. At an easy load the chip slows its clock. */
  gpu?: number
  /** Milliseconds until the chip had finished what it was given. It grows where a browser lets the chip fall behind. */
  behind: number
}

const nextFrame = () => new Promise(requestAnimationFrame)

/** Set when the browser takes the graphics away from the page. It may give them back, but then the app has to start over. */
let lost = false

/** Ends the test once the graphics are gone. From then on a drawing takes no time, and every setting would seem to keep up. */
export const needGraphics = (): void => {
  if (lost) throw new Error('The browser took the graphics away, probably for want of memory.')
}

/** The times between the browser's frames, for so many milliseconds. */
const frameTimes = (ms: number): Promise<number[]> =>
  new Promise((resolve) => {
    const times: number[] = []
    let first = 0
    let last = 0
    const next = (now: number) => {
      if (last) times.push(now - last)
      else first = now
      last = now
      if (times.length && now - first >= ms) resolve(times)
      else requestAnimationFrame(next)
    }
    requestAnimationFrame(next)
  })

/** Looks once per frame. A page that is not in view waits for as long as that takes. */
const until = async (ready: () => unknown): Promise<void> => {
  let waited = 0
  while (!ready()) {
    const start = performance.now()
    await nextFrame()
    needGraphics()
    waited += Math.min(1000, performance.now() - start)
    if (waited > LOAD_MS) throw new Error('took too long')
  }
}

/** The avatar once it can be seen: a model that has begun to move, or a drawn one whose body has loaded. */
const findAvatar = (scene: THREE.Scene): THREE.Object3D | null => {
  const drawn = scene.getObjectByName('orb-avatar')
  let found: THREE.Object3D | null = null
  ;(drawn ?? scene).traverse((part) => {
    if (found) return
    if (drawn) {
      if (((part as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms?.uFlow) found = drawn
    } else if ((part as THREE.SkinnedMesh).isSkinnedMesh) {
      let root = part
      while (root.parent && !('__r3f' in root)) root = root.parent
      if (root.visible) found = root
    }
  })
  return found
}

const castsShadow = (scene: THREE.Scene): boolean => {
  let found = false
  scene.traverse((part) => {
    if ((part as THREE.Light).isLight && part.castShadow) found = true
  })
  return found
}

const loadSince = (start: number): Load => {
  const files = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter(
    ({ name, startTime }) => startTime >= start && /\/assets\/(avatars|animations|environments)\//.test(name)
  )
  return {
    ms: Math.round(performance.now() - start),
    files: Math.round(Math.max(0, ...files.map((file) => file.responseEnd - start))),
    bytes: files.reduce((total, file) => total + (file.encodedBodySize || 0), 0)
  }
}

export class Stage {
  /** How many times each frame draws the scene besides the picture the page shows. */
  extra = 0
  readonly context: WebGL2RenderingContext
  private readonly scene: RootState
  private readonly timer: TimerQuery | null
  private readonly asides: THREE.WebGLRenderTarget[]
  private queries: WebGLQuery[] = []
  private script: number[] = []
  private gpu: number[] = []
  private timesHidden = 0

  /** The scene once the app has made it, with its first avatar in view. */
  static async open(): Promise<{ stage: Stage; load: Load }> {
    let state: RootState | undefined
    // Caught on its way down, because this event does not rise from the canvas. There is no canvas yet.
    document.addEventListener('webglcontextlost', () => (lost = true), true)
    await until(() => (state = [..._roots.values()][0]?.store.getState()) && findAvatar(state.scene))
    await nextFrame()
    return { stage: new Stage(state!), load: loadSince(0) }
  }

  private constructor(scene: RootState) {
    this.scene = scene
    const gl = (this.context = scene.gl.getContext() as WebGL2RenderingContext)
    this.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerQuery | null
    // Drawn like the page's own picture: as many samples, and as an XR picture three.js uses the same shaders for it.
    // Phone chips skip what a later drawing covers in the same picture. Resolving the samples after each drawing keeps them
    // from that, and without samples, so does changing between two pictures.
    const samples = gl.getParameter(gl.SAMPLES) as number
    this.asides = (samples ? [0] : [0, 1]).map(() =>
      Object.assign(
        new THREE.WebGLRenderTarget(1, 1, {
          samples,
          colorSpace: THREE.SRGBColorSpace,
          internalFormat: 'RGBA8',
          resolveDepthBuffer: false
        }),
        { isXRRenderTarget: true }
      )
    )

    let start = 0
    let query: WebGLQuery | null = null
    document.addEventListener('visibilitychange', () => this.timesHidden++)
    addEffect(() => {
      start = performance.now()
      this.drawAside(this.extra)
      query = this.timer && gl.createQuery()
      if (this.timer && query) gl.beginQuery(this.timer.TIME_ELAPSED_EXT, query)
    })
    addAfterEffect(() => {
      if (this.timer && query) {
        gl.endQuery(this.timer.TIME_ELAPSED_EXT)
        this.queries.push(query)
      }
      this.script.push(performance.now() - start)
      this.readTimer()
    })
  }

  get size(): [width: number, height: number] {
    return [this.context.drawingBufferWidth, this.context.drawingBufferHeight]
  }

  /** The screen's rate, found while the scene is not drawn. */
  async idleRate(): Promise<number> {
    const { gl } = this.scene
    const draw = gl.render
    gl.render = () => {}
    await frameTimes(200)
    const idle = await frameTimes(1000)
    gl.render = draw
    return screenRate(idle)
  }

  /** Changes the avatar and waits until the new one is in the picture. */
  async show(source: string): Promise<Load> {
    const before = findAvatar(this.scene.scene)
    const asked = performance.now()
    AvatarState.set((state) => ({ ...state, selectedModel: source, failedModel: null }))
    await until(() => {
      if (AvatarState.get().failedModel) throw new Error('could not be loaded')
      const now = findAvatar(this.scene.scene)
      return now && now !== before
    })
    await nextFrame()
    return loadSince(asked)
  }

  async use({ ratio, shadows }: Setting): Promise<void> {
    const { gl, scene } = this.scene
    SettingState.set((state) => ({ ...state, asked: { ratio, shadows } }))
    // The canvas changes a little before the lamp in the scene does.
    await until(() => gl.getPixelRatio() === ratio && gl.shadowMap.enabled === shadows && castsShadow(scene) === shadows)
    // The app marks an avatar for shadows as it loads, and only on a device where it draws them.
    const avatar = findAvatar(scene)
    const { own } = SettingState.get()
    if (shadows && own && avatar && avatar.name !== 'orb-avatar') setAvatarShadows(avatar, own.avatarSelfShadows)
  }

  /** Follows the frames for so long. Starts over if the page was hidden or changed its size meanwhile. */
  async watch(ms: number, rate: number, settle = SETTLE_MS): Promise<Watched> {
    for (;;) {
      if (settle) await frameTimes(settle)
      const before = [this.timesHidden, ...this.size].join()
      this.script = []
      this.gpu = []
      this.queries.forEach((query) => this.context.deleteQuery(query))
      this.queries = []
      const times = await frameTimes(ms)
      const [script, gpu] = [this.script, this.gpu]
      const behind = await this.finishing()
      needGraphics()
      if (before !== [this.timesHidden, ...this.size].join()) continue
      return {
        ...paceOf(times, rate),
        script: Number(mean(script).toFixed(2)),
        gpu: gpu.length ? Number(median(gpu).toFixed(3)) : undefined,
        behind
      }
    }
  }

  /**
   * The time of one drawing when the chip does nothing else: many in a row, then one pixel read back, which waits for them
   * all. The screen's rate has no part in it, so it also tells how far below the limit a setting is.
   */
  drawing(): Drawing {
    const { gl } = this.scene
    const pixel = new Uint8Array(4)
    const run = (drawings: number) => {
      const start = performance.now()
      this.drawAside(drawings)
      gl.readRenderTargetPixels(this.asides[0], 0, 0, 1, 1, pixel)
      return performance.now() - start
    }
    // The first one builds what the setting needs, which can take seconds.
    run(1)
    const ms = timeOfOne(run, DRAWING_MS)

    gl.info.autoReset = false
    gl.info.reset()
    this.drawAside(1)
    const { calls, triangles, points } = gl.info.render
    gl.info.autoReset = true
    this.putAsideAway()
    return { ms: Number(ms.toFixed(3)), calls, triangles: Math.round(triangles), points }
  }

  /** Frees the memory of the drawings that nobody sees. On a phone it is a tenth of what a page may take. */
  putAsideAway(): void {
    this.extra = 0
    this.asides.forEach((aside) => aside.dispose())
  }

  private drawAside(times: number): void {
    if (times < 1) return
    const { gl, scene, camera } = this.scene
    for (let i = 0; i < times; i++) {
      const aside = this.asides[i % this.asides.length]
      aside.setSize(...this.size)
      gl.setRenderTarget(aside)
      gl.render(scene, camera)
    }
    gl.setRenderTarget(null)
  }

  private async finishing(): Promise<number> {
    const gl = this.context
    const start = performance.now()
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    while (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED && performance.now() - start < 500) await nextFrame()
    gl.deleteSync(fence)
    return Math.round(performance.now() - start)
  }

  private readTimer(): void {
    const gl = this.context
    while (this.timer && this.queries.length > 0 && gl.getQueryParameter(this.queries[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = this.queries.shift()!
      if (!gl.getParameter(this.timer.GPU_DISJOINT_EXT)) this.gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6)
      gl.deleteQuery(query)
    }
  }
}
