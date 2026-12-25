import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import { startShaders } from './startShaders'

/** A renderer that notes what it would draw into when it is asked for shaders. three.js decides by that which ones to make. */
const card = (into: THREE.WebGLRenderTarget | null, compile = () => {}) => {
  const drawnInto: (THREE.WebGLRenderTarget | null)[] = []
  const gl = {
    getRenderTarget: () => into,
    setRenderTarget: (target: THREE.WebGLRenderTarget | null) => void (into = target),
    compile: vi.fn(() => {
      drawnInto.push(into)
      compile()
    })
  }
  return { gl, drawnInto }
}

describe('startShaders', () => {
  const [avatar, camera, scene] = [new THREE.Group(), new THREE.Camera(), new THREE.Scene()]
  const start = ({ gl }: ReturnType<typeof card>, intoBuffer: boolean) =>
    startShaders(gl as unknown as THREE.WebGLRenderer, avatar, camera, scene, intoBuffer)

  it('makes them for the screen', () => {
    const screen = card(null)
    start(screen, false)
    expect(screen.gl.compile.mock.calls).toEqual([[avatar, camera, scene]])
    expect(screen.drawnInto).toEqual([null])
  })

  it('makes them for a buffer where effects draw the scene into one, and goes back to what it drew into', () => {
    const headset = new THREE.WebGLRenderTarget(1, 1)
    for (const before of [null, headset]) {
      const effects = card(before)
      start(effects, true)
      expect(effects.gl.compile.mock.calls).toEqual([[avatar, camera, scene]])
      expect(effects.drawnInto).toEqual([expect.any(THREE.WebGLRenderTarget)])
      expect(effects.drawnInto[0]).not.toBe(headset)
      expect(effects.gl.getRenderTarget()).toBe(before)
    }
  })

  it('goes back also when a shader cannot be made, or nothing would be drawn on the screen any more', () => {
    const broken = card(null, () => {
      throw new Error('no such chunk')
    })
    expect(() => start(broken, true)).toThrow('no such chunk')
    expect(broken.gl.getRenderTarget()).toBeNull()
  })
})
