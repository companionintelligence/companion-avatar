import { readFileSync } from 'node:fs'

import * as THREE from 'three'
import type { GLTF } from 'three/examples/jsm/Addons.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { COMPANION_LOGO } from './companionLogo'
import { printShirt } from './shirtPrint'

const [WIDTH, HEIGHT] = [1024, 2048]
/** The rows of the shirt's picture that show the old name. */
const OLD_NAME = { top: 361, bottom: 415 }

/** What the code asks of a canvas. */
const context = {
  scale: vi.fn(),
  translate: vi.fn(),
  drawImage: vi.fn(),
  transform: vi.fn(),
  fill: vi.fn(),
  ...Object.fromEntries(['save', 'restore', 'beginPath', 'lineTo', 'clip'].map((name) => [name, () => {}]))
}
const canvas = { width: 0, height: 0, getContext: () => context }
const bitmap = { width: 1, height: 1 }
const createImageBitmap = vi.fn(async (_: unknown) => bitmap)

/** A flat shirt that shows 1000 pixels of its picture per metre, on somebody who looks along -Z. */
const makeAvatar = ({ title = 'ubiq sport boy\t', width = WIDTH } = {}) => {
  const geometry = new THREE.PlaneGeometry(1, 1, 16, 64)
  const { uv, position } = geometry.attributes
  for (let i = 0; i < uv.count; i++) {
    uv.setY(i, 1 - uv.getY(i)) // glTF counts from the top
    position.setXYZ(i, (512 - uv.getX(i) * WIDTH) / 1000, 1.52 + (384 - uv.getY(i) * HEIGHT) / 1000, 0)
  }
  const map = new THREE.Texture({ width, height: HEIGHT } as HTMLImageElement)
  const material = new THREE.MeshBasicMaterial({ map, name: 'N00_004_01_Tops_01_CLOTH (Instance)' })
  const shirt = new THREE.SkinnedMesh(geometry, material)
  const vrm = { scene: new THREE.Group().add(shirt), materials: [material] }
  const gltf = { userData: { vrm }, parser: { json: { extensions: { VRM: { meta: { title } } } } } }
  return { gltf: gltf as unknown as GLTF, vrm, shirt, count: geometry.index!.count }
}

/** The rows of the picture that the triangles of a mesh show, read from the heights of their corners. */
const rowsOf = ({ geometry: { index, attributes } }: THREE.Mesh) =>
  Array.from({ length: index!.count / 3 }, (_, i) => {
    const rows = [0, 1, 2].map((n) => 384 + (1.52 - attributes.position.getY(index!.getX(3 * i + n))) * 1000)
    return { top: Math.min(...rows), bottom: Math.max(...rows) }
  })
const showsOldName = ({ top, bottom }: { top: number; bottom: number }) => bottom > OLD_NAME.top && top < OLD_NAME.bottom

describe('printShirt', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => canvas })
    vi.stubGlobal('Path2D', class { constructor(public path: string) {} })
    vi.stubGlobal('createImageBitmap', createImageBitmap)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('gives the chest a mesh and a picture of its own, and leaves the rest of the shirt as it is', async () => {
    const { gltf, vrm, shirt, count } = makeAvatar()
    const { map } = shirt.material
    const picture = map!.image
    await printShirt(gltf)
    const [rest, chest] = vrm.scene.children as THREE.SkinnedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]
    expect(rest).toBe(shirt)
    expect(rest.geometry.index!.count + chest.geometry.index!.count).toBe(count)
    expect(rowsOf(chest).some(showsOldName)).toBe(true)
    expect(chest.skeleton).toBe(shirt.skeleton)
    expect(chest.material.map!.image).toBe(bitmap)
    expect(vrm.materials).toContain(chest.material)
    expect(shirt.material.map).toBe(map)
    expect(map!.image).toBe(picture)
  })

  it('never shows the old name: not on the rest of the shirt, and not under the logo', async () => {
    const { gltf, shirt } = makeAvatar()
    await printShirt(gltf)
    const middle = rowsOf(shirt).filter((_, i) => {
      const x = shirt.geometry.attributes.position.getX(shirt.geometry.index!.getX(3 * i))
      return Math.abs(x) < 0.12
    })
    expect(middle.length).toBeGreaterThan(0)
    expect(middle.some(showsOldName)).toBe(false)

    const covered = context.drawImage.mock.calls.filter((call) => call.length === 9)
    for (const [, , row] of covered) expect(showsOldName({ top: row, bottom: row + 1 })).toBe(false)
    for (let row = OLD_NAME.top; row < OLD_NAME.bottom; row++) {
      expect(covered.some(([, , , , , , y, , height]) => y <= row && y + height > row)).toBe(true)
    }
  })

  it('shows each corner of the chest the same place of the picture as before', async () => {
    const { gltf, vrm } = makeAvatar()
    await printShirt(gltf)
    const chest = vrm.scene.children[1] as THREE.Mesh
    const [left, top] = context.translate.mock.calls[0]
    const finer = context.scale.mock.calls[0][0]
    const { index, attributes: { uv, position } } = chest.geometry
    for (const corner of new Set(index!.array)) {
      expect((uv.getX(corner) * canvas.width) / finer - left).toBeCloseTo(512 - position.getX(corner) * 1000, 2)
      expect((uv.getY(corner) * canvas.height) / finer - top).toBeCloseTo(384 + (1.52 - position.getY(corner)) * 1000, 2)
    }
  })

  it('draws the logo upright and readable from the front, 22 cm wide', async () => {
    await printShirt(makeAvatar().gltf)
    const scale = 220 / COMPANION_LOGO.width
    expect(context.transform).toHaveBeenCalled()
    for (const [a, b, c, d, x, y] of context.transform.mock.calls) {
      expect(a).toBeCloseTo(scale, 4)
      expect(b).toBeCloseTo(0, 4)
      expect(c).toBeCloseTo(0, 4)
      expect(d).toBeCloseTo(scale, 4)
      expect(x).toBeCloseTo(512 - 110, 2)
      expect(y).toBeCloseTo(384 - (scale * COMPANION_LOGO.height) / 2, 2)
    }
  })

  it.each([
    ['of anybody else', makeAvatar({ title: 'Casual Man' })],
    ['whose picture is not the one it knows', makeAvatar({ width: 2048 })]
  ])('leaves the shirt %s alone', async (_, { gltf, vrm, shirt, count }) => {
    await printShirt(gltf)
    expect(vrm.scene.children).toEqual([shirt])
    expect(shirt.geometry.index!.count).toBe(count)
    expect(createImageBitmap).not.toHaveBeenCalled()
  })

  it('leaves the shirt as it came when it cannot be painted', async () => {
    createImageBitmap.mockRejectedValueOnce(new Error('no memory'))
    const { gltf, vrm, shirt, count } = makeAvatar()
    await printShirt(gltf)
    expect(vrm.scene.children).toEqual([shirt])
    expect(shirt.geometry.index!.count).toBe(count)
  })
})

describe('COMPANION_LOGO', () => {
  it('has the paths of the logo file, each in its colour', () => {
    const file = readFileSync(new URL('../../../../../../apps/web/public/assets/2024_CI__Logo_Banner_Color.svg', import.meta.url), 'utf8')
    const pathsOf = (colour: number) =>
      [...file.matchAll(new RegExp(`class="cls-${colour}" d="([^"]+)"`, 'g'))].map(([, path]) => path).join('')
    expect(COMPANION_LOGO.petrol).toBe(pathsOf(1))
    expect(COMPANION_LOGO.teal).toBe(pathsOf(2))
    expect(COMPANION_LOGO.aqua + COMPANION_LOGO.words).toBe(pathsOf(3))
    expect(file).toContain(`viewBox="0 0 ${COMPANION_LOGO.width} ${COMPANION_LOGO.height}"`)
  })
})
