import { WebGLRenderer } from 'three'

/** Select WebGPU explicitly for the desktop guide. Keep immersive sessions on the XR-compatible GL path. */
export function requestsWebGPU() {
  return typeof location !== 'undefined' && new URLSearchParams(location.search).get('renderer') === 'webgpu'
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

export function desktopRenderer(config: WebGLContextAttributes) {
  return async ({ canvas }: { canvas: EventTarget }) => {
    const element = canvas as HTMLCanvasElement
    if (await canUseDesktopGPU(navigator.xr)) {
      try {
        const { WebGPURenderer } = await import('three/webgpu')
        const renderer = new WebGPURenderer({
          canvas: element,
          antialias: config.antialias,
          alpha: config.alpha
        })
        await renderer.init()
        // Three may have selected its WebGL backend internally after an adapter failure.
        element.dataset.renderer = 'isWebGPUBackend' in renderer.backend ? 'webgpu' : 'webgl2'
        return renderer
      } catch (error) {
        console.warn('[scene] WebGPU initialization failed, using WebGL2', error)
      }
    }
    return new WebGLRenderer({ ...config, canvas: element })
  }
}
