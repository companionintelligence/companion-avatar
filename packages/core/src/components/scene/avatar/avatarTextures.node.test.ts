import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { fitTextures } from './avatarTextures'

class Picture {
  close = vi.fn()
  constructor(public width: number, public height = width) {}
}

const PHONE = 1400
const LARGE_SCREEN = 2300

/** A square of `metres` that shows all of the picture. */
const square = (metres: number, texture: THREE.Texture) =>
  new THREE.Mesh(new THREE.PlaneGeometry(metres, metres, 4, 4), new THREE.MeshStandardMaterial({ map: texture }))

const avatarOf = (...meshes: THREE.Object3D[]) => new THREE.Group().add(...meshes)
const sizeOf = ({ image }: THREE.Texture) => (image as Picture).width

describe('fitTextures', () => {
  const createImageBitmap = vi.fn(async (_: Picture, { resizeWidth, resizeHeight }: ImageBitmapOptions) =>
    new Picture(resizeWidth!, resizeHeight!)
  )
  beforeEach(() => {
    vi.stubGlobal('ImageBitmap', Picture)
    vi.stubGlobal('createImageBitmap', createImageBitmap)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    createImageBitmap.mockClear()
  })

  // About the pixels per metre of the Rocketbox faces, clothes and hair.
  it.each([
    ['a face', 0.55, 1024, 2048],
    ['clothes', 1.8, 2048, 2048],
    ['hair', 0.3, 512, 1024]
  ])('gives %s the pixels that the screen can show, and no more', async (_label, metres, onPhone, onLargeScreen) => {
    for (const [detail, size] of [[PHONE, onPhone], [LARGE_SCREEN, onLargeScreen]] as const) {
      const [original, texture] = [new Picture(2048), new THREE.Texture()]
      texture.image = original
      await fitTextures(avatarOf(square(metres, texture)), detail)
      expect(sizeOf(texture)).toBe(size)
      expect(original.close).toHaveBeenCalledTimes(size === 2048 ? 0 : 1)
    }
  })

  it('measures a skinned mesh as its bones pose it, whatever scale it is stored at', async () => {
    const texture = new THREE.Texture(new Picture(2048) as unknown as ImageBitmap)
    const { geometry, material } = square(0.55 * 1000, texture)
    const corners = geometry.attributes.position.count
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(corners * 4), 4))
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Array.from({ length: corners }, () => [1, 0, 0, 0]).flat(), 4))
    const mesh = new THREE.SkinnedMesh(geometry, material)
    const bone = new THREE.Bone()
    mesh.add(bone)
    mesh.bind(new THREE.Skeleton([bone], [new THREE.Matrix4().makeScale(0.001, 0.001, 0.001)]), new THREE.Matrix4())
    await fitTextures(avatarOf(mesh), PHONE)
    expect(sizeOf(texture)).toBe(1024)
  })

  it('keeps a picture as fine as the largest mesh on it needs', async () => {
    const texture = new THREE.Texture(new Picture(2048) as unknown as ImageBitmap)
    await fitTextures(avatarOf(square(0.3, texture), square(1.8, texture.clone())), PHONE)
    expect(sizeOf(texture)).toBe(2048)
  })

  it('finds the pictures of a toon material, and shrinks one that two textures share once', async () => {
    const texture = new THREE.Texture(new Picture(2048) as unknown as ImageBitmap)
    const mesh = square(0.55, texture)
    const toon = new THREE.ShaderMaterial({ uniforms: { map: { value: texture }, shade: { value: texture.clone() }, none: { value: null } } })
    await fitTextures(avatarOf(new THREE.Mesh(mesh.geometry, [toon, toon])), PHONE)
    expect(sizeOf(texture)).toBe(1024)
    expect(createImageBitmap).toHaveBeenCalledOnce()
  })

  it('halves a picture above 2048 pixels on every screen, in its own proportions', async () => {
    const texture = new THREE.Texture(new Picture(4096, 1024) as unknown as ImageBitmap)
    await fitTextures(avatarOf(square(10, texture)), LARGE_SCREEN)
    expect(texture.image).toMatchObject({ width: 2048, height: 512 })
  })

  it('shrinks with the colours and see-through edges that three.js decoded', async () => {
    await fitTextures(avatarOf(square(0.55, new THREE.Texture(new Picture(2048) as unknown as ImageBitmap))), PHONE)
    expect(createImageBitmap.mock.calls[0][1]).toMatchObject({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  })

  it('leaves small pictures, other kinds of picture and meshes without area as they are', async () => {
    const small = new THREE.Texture(new Picture(256) as unknown as ImageBitmap)
    const element = new THREE.Texture({ width: 2048, height: 2048 } as HTMLImageElement)
    const flat = new THREE.Texture(new Picture(2048) as unknown as ImageBitmap)
    await fitTextures(avatarOf(square(0.05, small), square(0.3, element), square(0, flat)), PHONE)
    expect(createImageBitmap).not.toHaveBeenCalled()
  })

  it('keeps a picture that the browser cannot shrink', async () => {
    createImageBitmap.mockRejectedValueOnce(new Error('no memory'))
    const original = new Picture(2048)
    const texture = new THREE.Texture(original as unknown as ImageBitmap)
    await fitTextures(avatarOf(square(0.55, texture)), PHONE)
    expect(texture.image).toBe(original)
    expect(original.close).not.toHaveBeenCalled()
  })

  it('works once per avatar', () => {
    const avatar = avatarOf()
    expect(fitTextures(avatar, PHONE)).toBe(fitTextures(avatar, PHONE))
  })
})
