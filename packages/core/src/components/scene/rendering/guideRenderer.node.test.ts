import { afterEach, describe, expect, it, vi } from 'vitest'
import { canUseDesktopGPU, findsAdapter, requestsWebGPU } from './guideRenderer'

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
