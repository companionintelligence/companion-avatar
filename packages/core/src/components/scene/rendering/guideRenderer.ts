import { PerspectiveCamera, WebGLRenderer } from 'three'
import type { WebGPURenderer } from 'three/webgpu'

/** Select WebGPU explicitly for the desktop guide. Keep immersive sessions on the XR-compatible GL path. */
export function requestsWebGPU() {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('renderer') === 'webgpu'
}

/**
 * Whether there is a graphics card to use through WebGPU. Asked only for a trial, because the browser sets up a second
 * graphics device for it. An answer that never comes must not hold up the scene.
 */
export async function findsAdapter() {
  if (!('gpu' in navigator)) return false
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return Boolean(await Promise.race([
      navigator.gpu.requestAdapter(),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), 1500) })
    ]))
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

export async function canUseDesktopGPU(xr?: Pick<XRSystem, 'isSessionSupported'>) {
  if (!xr) return true
  try {
    const [vr, ar] = await Promise.all([xr.isSessionSupported('immersive-vr'), xr.isSessionSupported('immersive-ar')])
    return !vr && !ar
  } catch {
    // Some runtimes reject instead of returning false. Preserve XR when support is unknown.
    return false
  }
}

async function makeRenderer(canvas: HTMLCanvasElement, config: WebGLContextAttributes) {
  if (await findsAdapter() && await canUseDesktopGPU(navigator.xr)) {
    try {
      const { WebGPURenderer } = await import('three/webgpu')
      const renderer = new WebGPURenderer({ canvas, antialias: config.antialias, alpha: config.alpha })
      await renderer.init()
      // Three may have selected its WebGL backend internally after an adapter failure.
      canvas.dataset.renderer = 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2'
      return renderer
    } catch (error) {
      console.warn('[scene] WebGPU initialization failed, using WebGL2', error)
    }
  }
  return new WebGLRenderer({ ...config, canvas })
}

const renderers = new WeakMap<EventTarget, Promise<WebGLRenderer | WebGPURenderer>>()

/**
 * The `gl` of the canvas in a WebGPU trial. React Three Fiber asks for a renderer each time the canvas renders until it has one,
 * and this one takes a while. It has to be the same one each time: of two on a canvas only the first is told its size, and the
 * last is the one that draws.
 */
export function desktopRenderer(config: WebGLContextAttributes) {
  return ({ canvas }: { canvas: EventTarget }) => {
    const renderer = renderers.get(canvas) ?? makeRenderer(canvas as HTMLCanvasElement, config)
    renderers.set(canvas, renderer)
    return renderer
  }
}

/**
 * The camera of the canvas in a WebGPU trial, made once for the same reason. Given only its settings, a canvas that renders
 * again before the renderer is there makes a second camera, which is never told the shape of the window and shows nothing.
 */
export function desktopCamera() {
  const camera = new PerspectiveCamera(50, 1, 0.1, 1000)
  camera.position.set(0, 1.6, 3)
  return camera
}
