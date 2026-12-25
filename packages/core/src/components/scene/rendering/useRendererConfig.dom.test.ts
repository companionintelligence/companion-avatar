import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { PictureState, rememberPicture } from './pictureLevels'
import { useRendererConfig } from './useRendererConfig'

const RENDERER_NAME = 0x9246

/** A WebGL2 context of a graphics card with this name. */
const card = (name: string) => ({
  MAX_TEXTURE_SIZE: 0x0d33,
  getParameter: (what: number) => (what === RENDERER_NAME ? name : 16384),
  getExtension: () => ({ UNMASKED_RENDERER_WEBGL: RENDERER_NAME, UNMASKED_VENDOR_WEBGL: 0x9245 })
})

const start = () => renderHook(useRendererConfig).result

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(card('A graphics card') as never)
  vi.stubGlobal('devicePixelRatio', 2)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  history.replaceState(null, '', '/')
  delete window.__CI_CAPTURE_MODE__
  PictureState.set(null)
})

describe('the quality of the picture', () => {
  it('is there on the first render, so the scene never shows a stand-in for its canvas', () => {
    const renders: ReturnType<typeof useRendererConfig>[] = []
    renderHook(() => renders.push(useRendererConfig()))
    expect(renders[0].capabilities).toMatchObject({ hasWebGL2: true, maxTextureSize: 16384 })
    expect(renders[0].quality).toMatchObject({ pixelRatio: 2, useShadows: true })
  })

  it('is missing when the device cannot be read, and the scene shows its fallback', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(() => {
      throw new Error('no graphics')
    })
    expect(start().current).toEqual({ capabilities: null, quality: null, startQuality: null })
  })

  it('starts with that of this kind of device, and follows the picture from there', () => {
    const result = start()
    expect(result.current.quality).toMatchObject({ pixelRatio: 2, useShadows: true, shadowMapSize: 2048 })
    expect(result.current.startQuality).toMatchObject({ pixelRatio: 2, useShadows: true })

    act(() => PictureState.set({ pixelRatio: 1.5, shadows: false }))
    expect(result.current.quality).toMatchObject({ pixelRatio: 1.5, useShadows: false, shadowMapSize: 2048 })
    expect(result.current.startQuality).toMatchObject({ pixelRatio: 2, useShadows: true })
  })

  it('starts with the level that worked the last time', () => {
    rememberPicture({ pixelRatio: 1.5, shadows: false, full: true })
    const result = start()
    expect(result.current.quality).toMatchObject({ pixelRatio: 1.5, useShadows: false })
    expect(result.current.startQuality).toMatchObject({ pixelRatio: 2, useShadows: true })
  })

  it('starts with no less than usual, if nothing was too much', () => {
    rememberPicture({ pixelRatio: 1, shadows: true, full: false })
    const result = start()
    expect(result.current.quality).toMatchObject({ pixelRatio: 2, useShadows: true })
  })

  it.each([
    ['the address names a quality', () => history.replaceState(null, '', '/?quality=high'), { pixelRatio: 2, useShadows: true }],
    ['the picture is filmed', () => (window.__CI_CAPTURE_MODE__ = true), { pixelRatio: 2, useShadows: true }],
    [
      'the processor draws it',
      () => vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(card('SwiftShader Device') as never),
      { pixelRatio: 1.5, useShadows: false }
    ]
  ])('stays as it is, whatever worked the last time, when %s', (_label, given, quality) => {
    rememberPicture({ pixelRatio: 1, shadows: false, full: true })
    given()
    const result = start()
    expect(result.current.quality).toMatchObject(quality)
    expect(result.current.startQuality).toBeNull()
  })

  it('takes no other word in the address for a quality', () => {
    history.replaceState(null, '', '/?quality=best')
    const result = start()
    expect(result.current.startQuality).not.toBeNull()
  })
})
