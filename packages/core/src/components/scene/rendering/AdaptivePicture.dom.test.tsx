import { render } from '@testing-library/react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AdaptivePicture } from './AdaptivePicture'
import { PictureState, rememberedPicture, rememberPicture } from './pictureLevels'
import type { RenderQuality } from './RendererConfig'

const canvas = vi.hoisted(() => ({ state: {} as Record<string, unknown>, frame: null as ((now: number) => void) | null }))

vi.mock('@react-three/fiber', () => ({
  useStore: () => ({ getState: () => canvas.state }),
  addEffect: (frame: (now: number) => void) => {
    canvas.frame = frame
    return () => (canvas.frame = null)
  }
}))

const PHONE = { pixelRatio: 1.5, useShadows: false, avatarSelfShadows: true } as RenderQuality

const SMOOTH = () => 1000 / 60

/** The scene on a phone, with an avatar in it. `run` lets it draw for a while, with a frame every `gap` ms. */
const scene = (quality = PHONE) => {
  const lamp = new THREE.DirectionalLight()
  const avatar = new THREE.Group().add(new THREE.Object3D())
  const world = new THREE.Scene().add(lamp, avatar)
  const mixer = new THREE.AnimationMixer(avatar)
  const programs = [{ isReady: () => true }]
  const context = { lost: false, isContextLost: () => context.lost }
  const gl = {
    xr: { isPresenting: false },
    getContext: () => context,
    into: null as THREE.WebGLRenderTarget | null,
    getRenderTarget: () => gl.into,
    setRenderTarget: (target: THREE.WebGLRenderTarget | null) => void (gl.into = target),
    info: { memory: { textures: 4, geometries: 7 }, programs },
    shadowMap: { enabled: false },
    compile: vi.fn(() => ({ enabled: gl.shadowMap.enabled, lit: lamp.castShadow, forScreen: !gl.into }))
  }
  const internal = { priority: 0 }
  const setDpr = vi.fn()
  const size = { width: 390, height: 844, top: 0, left: 0 }
  canvas.state = { gl, scene: world, camera: null, internal, size, setDpr, setSize: vi.fn() }
  PictureState.set({ pixelRatio: quality.pixelRatio, shadows: quality.useShadows })
  const { unmount } = render(<AdaptivePicture quality={quality} avatar={{ current: avatar }} animation={{ mixer }} />)
  let now = performance.now()
  const run = (seconds: number, gap = SMOOTH) => {
    for (const end = now + seconds * 1000; now < end; now += gap()) canvas.frame!(now)
  }
  return { run, gl, context, internal, lamp, avatar, mixer, programs, setDpr, unmount }
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.stubGlobal('devicePixelRatio', 3)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  PictureState.set(null)
})

describe('a picture that follows the device', () => {
  it('gets sharper step by step, gets shadows last, and is remembered', () => {
    const { run, setDpr } = scene()
    run(30)
    expect(setDpr.mock.calls.map(([ratio]) => ratio)).toEqual([2, 2])
    expect(PictureState.get()).toEqual({ pixelRatio: 2, shadows: true })
    expect(rememberedPicture()).toEqual({ pixelRatio: 2, shadows: true, full: false })
  })

  it('gets coarser on a device that is too slow, and remembers that more was too much', () => {
    const { run, setDpr } = scene()
    run(10, () => (PictureState.get()!.pixelRatio > 1 ? 25 : 1000 / 60))
    // It tries once more, in case something else had slowed it down.
    expect(setDpr.mock.calls).toEqual([[1], [1.5], [1]])
    expect(PictureState.get()).toEqual({ pixelRatio: 1, shadows: false })
    expect(rememberedPicture()).toEqual({ pixelRatio: 1, shadows: false, full: true })
  })

  it('goes back to what it was where a coarser one does not help, and remembers nothing', () => {
    const { run, setDpr } = scene()
    run(10, () => 1000 / 30)
    expect(setDpr.mock.calls).toEqual([[1], [1.5]])
    expect(PictureState.get()).toEqual({ pixelRatio: 1.5, shadows: false })
    expect(rememberedPicture()).toBeNull()
  })

  it('leaves a level that was too much on the last visit for a minute', () => {
    rememberPicture({ pixelRatio: 1.5, shadows: false, full: true })
    const { run, setDpr } = scene()
    run(55)
    expect(setDpr).not.toHaveBeenCalled()
    run(10)
    expect(setDpr).toHaveBeenCalled()
  })

  it('has its shaders ready before the shadows come on', () => {
    const { run, gl, lamp, programs } = scene({ ...PHONE, pixelRatio: 2 })
    let ready = false
    gl.compile.mockImplementationOnce(() => {
      programs.push({ isReady: () => ready })
      return { enabled: gl.shadowMap.enabled, lit: lamp.castShadow, forScreen: !gl.into }
    })
    run(6)
    expect(gl.compile.mock.results.map(({ value }) => value)).toEqual([{ enabled: true, lit: true, forScreen: true }])
    expect(gl.shadowMap.enabled || lamp.castShadow || PictureState.get()!.shadows).toBe(false)
    ready = true
    run(0.1)
    expect(PictureState.get()).toEqual({ pixelRatio: 2, shadows: true })
  })

  it('has the shaders for a buffer ready where effects draw the scene into one', () => {
    const { run, gl, internal } = scene({ ...PHONE, pixelRatio: 3 })
    internal.priority = 1
    run(6)
    expect(gl.compile.mock.results.map(({ value }) => value)).toEqual([{ enabled: true, lit: true, forScreen: false }])
    expect(gl.into).toBeNull()
  })

  it.each<[string, (now: ReturnType<typeof scene>) => void]>([
    ['in VR', ({ gl }) => (gl.xr.isPresenting = true)],
    ['before there is an avatar', ({ avatar }) => avatar.clear()],
    ['while the avatar is not shown yet', ({ avatar }) => (avatar.children[0].visible = false)],
    ['while the scene is hidden, because another avatar loads', ({ avatar }) => (avatar.parent!.visible = false)],
    ['while things are loaded', ({ gl }) => gl.info.memory.textures++],
    ['while clips are fitted to the avatar', ({ mixer }) => mixer.clipAction(new THREE.AnimationClip())],
    ['while the graphics context is lost', ({ context }) => (context.lost = true)]
  ])('stays as it is %s, however fast or slow the frames are', (_label, given) => {
    const now = scene()
    for (const gap of [1000 / 60, 50]) {
      now.run(10, () => {
        given(now)
        return gap
      })
    }
    expect(now.setDpr).not.toHaveBeenCalled()
    expect(rememberedPicture()).toBeNull()
  })

  it('takes the best level of a window that has changed, if it had the best', () => {
    const { run, setDpr } = scene({ ...PHONE, avatarSelfShadows: false })
    run(30)
    setDpr.mockClear()
    vi.stubGlobal('devicePixelRatio', 1.75)
    run(0.1)
    expect(setDpr.mock.calls).toEqual([[1.75]])
    expect(PictureState.get()).toEqual({ pixelRatio: 1.75, shadows: false })
  })

  it('stops when it is taken away', () => {
    scene().unmount()
    expect(canvas.frame).toBeNull()
  })
})
