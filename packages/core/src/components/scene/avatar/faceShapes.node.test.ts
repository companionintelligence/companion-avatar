import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'

import { packFaceShapes, rowLength } from './faceShapes'

/** A WebGL context that agrees to everything, and notes what it has to store. Its constants are their own names. */
const newContext = (stored: unknown[]) => {
  const limits: Record<string, unknown> = {
    MAX_TEXTURE_SIZE: 16384,
    MAX_TEXTURE_IMAGE_UNITS: 16,
    VERSION: 'WebGL 2.0',
    SCISSOR_BOX: [0, 0, 1, 1],
    VIEWPORT: [0, 0, 1, 1]
  }
  const answers: Record<string, (...asked: never[]) => unknown> = {
    getExtension: () => null,
    getParameter: (name: string) => limits[name] ?? 0,
    getShaderPrecisionFormat: () => ({ precision: 23 }),
    getProgramParameter: (_: object, name: string) => (name === 'ACTIVE_ATTRIBUTES' ? 0 : 1),
    getActiveUniform: () => ({ name: 'morphTargetsTexture', type: 0x8dc1, size: 1 }),
    getProgramInfoLog: () => '',
    getShaderInfoLog: () => '',
    texStorage3D: (_: string, __: number, format: string, width: number, height: number, shapes: number) =>
      stored.push({ width, height, shapes, format })
  }
  return new Proxy({} as WebGL2RenderingContext, {
    get: (_, name: string) => (/^[A-Z]/.test(name) ? name : (answers[name] ?? (() => ({}))))
  })
}

/** The renderer of three.js itself, so that a new three.js that stores face shapes in another way is noticed here. */
const newRenderer = () => {
  const stored: unknown[] = []
  const canvas = { width: 1, height: 1, style: {}, addEventListener: () => {} } as unknown as HTMLCanvasElement
  return { stored, renderer: new THREE.WebGLRenderer({ canvas, context: newContext(stored) }) }
}

/** An avatar whose head has as many points as Greg's, and three shapes. */
const newAvatar = () => {
  const numbers = () => new THREE.BufferAttribute(new Float32Array(8416 * 3).fill(0.01), 3)
  const head = new THREE.BufferGeometry().setAttribute('position', numbers())
  head.morphAttributes = { position: [numbers(), numbers(), numbers()], normal: [numbers(), numbers(), numbers()] }
  return new THREE.Scene().add(new THREE.Mesh(head, new THREE.MeshBasicMaterial()))
}

const camera = new THREE.PerspectiveCamera()
camera.position.z = 3

describe('rowLength', () => {
  it('makes a picture that is nearly square and has few empty tiles', () => {
    expect([890, 14416, 16832, 19588].map(rowLength)).toEqual([64, 128, 192, 128])
  })

  it('stays within the 2048 rows that every WebGL 2 card can store, also for a very large head', () => {
    const rows = (entries: number) => Math.ceil(entries / rowLength(entries))
    expect(Math.max(...[120_000, 266_242, 600_000, 1_160_656].map(rows))).toBeLessThanOrEqual(2048)
  })
})

describe('packFaceShapes', () => {
  it('stores them in 16 bits and a compact form, before three.js does it in its own way', () => {
    const [before, after] = [newRenderer(), newRenderer()]
    before.renderer.render(newAvatar(), camera)
    expect(before.stored).toEqual([{ width: 16384, height: 2, shapes: 3, format: 'RGBA32F' }])

    const avatar = newAvatar()
    packFaceShapes(after.renderer, avatar)
    after.renderer.render(avatar, camera)
    expect(after.stored).toEqual([{ width: 192, height: 88, shapes: 3, format: 'RGBA16F' }])
  })

  it('frees the copy in the page', () => {
    const { renderer } = newRenderer()
    const get = vi.spyOn(renderer.properties, 'get')
    packFaceShapes(renderer, newAvatar())
    const things = get.mock.calls.map(([thing]) => thing as THREE.DataArrayTexture)
    const shapes = things.filter((thing) => thing.isDataArrayTexture)
    expect(shapes).not.toHaveLength(0)
    expect(shapes.every(({ image }) => image.data === null)).toBe(true)
  })

  it('leaves the renderer as it was, also when drawing fails', () => {
    const { renderer } = newRenderer()
    const { get } = renderer.properties
    const target = new THREE.WebGLRenderTarget(1, 1)
    renderer.setRenderTarget(target)
    renderer.xr.enabled = true
    const asBefore = () => {
      expect(renderer.capabilities.maxTextureSize).toBe(16384)
      expect(renderer.properties.get).toBe(get)
      expect(renderer.getRenderTarget()).toBe(target)
      expect(renderer.xr.enabled).toBe(true)
    }
    packFaceShapes(renderer, newAvatar())
    asBefore()
    vi.spyOn(renderer, 'render').mockImplementation(() => {
      renderer.capabilities.maxTextureSize = 64
      throw new Error('lost')
    })
    expect(() => packFaceShapes(renderer, newAvatar())).toThrow('lost')
    asBefore()
  })

  it('draws nothing for an avatar without a face', () => {
    const { renderer } = newRenderer()
    const render = vi.spyOn(renderer, 'render')
    packFaceShapes(renderer, new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry())))
    expect(render).not.toHaveBeenCalled()
  })
})
