import { DataTexture, Vector3 } from 'three'
import { expect, test, vi } from 'vitest'
import { shadow } from './court'
import { Panel } from './panel'

test('the XR panel and contact shadow own independent RGBA pixel buffers', () => {
  let value = 0
  const noop = () => {}
  const ctx = {
    createRadialGradient: () => ({ addColorStop: noop }),
    clearRect: noop,
    fillRect: noop,
    beginPath: noop,
    roundRect: noop,
    fill: noop,
    fillText: noop,
    getImageData: (_x: number, _y: number, w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4).fill(++value)
    })
  }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx }) })
  try {
    const contact = shadow().material.map!
    const panel = new Panel()
    const texture = panel.mesh.material.map!
    const render = (message: string) =>
      panel.update(new Vector3(0, 1.6, 0), Math.PI, message, ['Stay', 'Exit'], 'Stay')
    render('Ready')
    if (!(contact instanceof DataTexture) || !(texture instanceof DataTexture)) {
      throw Error('Expected explicit RGBA textures')
    }
    expect(texture.flipY).toBe(true)
    const pixels = texture.image.data as Uint8Array
    const shade = contact.image.data as Uint8Array
    expect(pixels.length).toBe(1296 * 228 * 4)
    expect(shade.length).toBe(128 * 128 * 4)
    expect(pixels[0]).toBe(2)
    expect(pixels.at(-1)).toBe(2)
    render('Ready')
    expect(value).toBe(2)
    render('Arrived')
    expect(pixels[0]).toBe(3)
    expect(pixels.at(-1)).toBe(3)
    expect(shade[0]).toBe(1)
    expect(shade.at(-1)).toBe(1)
  } finally {
    vi.unstubAllGlobals()
  }
})
