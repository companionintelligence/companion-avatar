import { describe, expect, it, vi } from 'vitest'
import { requestsWebGPU } from '../../../utils/useHasWebGPU'
import { canUseDesktopGPU } from './guideRenderer'

describe('desktop guide renderer', () => {
  it('requires a deliberate request', () => {
    expect(requestsWebGPU()).toBe(false)
    vi.stubGlobal('location', { search: '?env=retrofutura&renderer=webgpu' })
    try {
      expect(requestsWebGPU()).toBe(true)
    } finally {
      vi.unstubAllGlobals()
    }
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
