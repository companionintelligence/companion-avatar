import { afterEach, describe, expect, it, vi } from 'vitest'
import { canUseDesktopGPU, desktopRenderer, findsAdapter, requestsWebGPU } from './guideRenderer'

vi.mock('three/webgpu', () => ({
  WebGPURenderer: class {
    backend = { isWebGPUBackend: true }
    init = async () => {}
  }
}))

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('desktop guide renderer', () => {
  it('requires a deliberate request', () => {
    expect(requestsWebGPU()).toBe(false)
    vi.stubGlobal('location', { search: '?env=retrofutura&renderer=webgpu' })
    expect(requestsWebGPU()).toBe(true)
  })

  // The canvas renders several times before the first of them is ready.
  it('gives a canvas one renderer, however often it is asked for one', async () => {
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => ({}) } })
    const [canvas, another] = [{ dataset: {} }, { dataset: {} }] as unknown as HTMLCanvasElement[]
    const [first, second] = await Promise.all([desktopRenderer({})({ canvas }), desktopRenderer({})({ canvas })])
    expect(second).toBe(first)
    expect(await desktopRenderer({})({ canvas: another })).not.toBe(first)
    expect(canvas.dataset.renderer).toBe('webgpu')
  })

  it('needs an adapter', async () => {
    vi.stubGlobal('navigator', {})
    expect(await findsAdapter()).toBe(false)
    for (const [answer, found] of [[{}, true], [null, false]] as const) {
      vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => answer } })
      expect(await findsAdapter()).toBe(found)
    }
    vi.stubGlobal('navigator', { gpu: { requestAdapter: async () => { throw new Error('Blocked') } } })
    expect(await findsAdapter()).toBe(false)
  })

  it('keeps WebGL available if the optional WebGPU probe never resolves', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('navigator', { gpu: { requestAdapter: () => new Promise(() => {}) } })
    const found = findsAdapter()
    await vi.advanceTimersByTimeAsync(1500)
    expect(await found).toBe(false)
  })

  it('can use WebGPU when there is no immersive session option', async () => {
    expect(await canUseDesktopGPU()).toBe(true)
    expect(await canUseDesktopGPU({ isSessionSupported: async () => false })).toBe(true)
  })

  it('retains the WebGL XR path for AR, VR and unknown headsets', async () => {
    for (const available of ['immersive-ar', 'immersive-vr']) {
      expect(await canUseDesktopGPU({ isSessionSupported: async (mode) => mode === available })).toBe(false)
    }
    expect(await canUseDesktopGPU({ isSessionSupported: async () => { throw new Error('Unsupported') } })).toBe(false)
  })
})
