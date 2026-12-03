import { afterEach, describe, expect, it, vi } from 'vitest'

import { detectCapabilities, getRenderQuality } from './RendererConfig'

// iPadOS 13+ sends a Mac user agent in Safari and in WKWebView by default.
const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const ANDROID_TABLET_UA =
  'Mozilla/5.0 (Linux; Android 15; SM-X900) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

/** A WebGL2 context that reports a real GPU, so the tier is decided by the device class alone. */
const gpuContext = {
  MAX_TEXTURE_SIZE: 0x0d33,
  getParameter: () => 16384,
  getExtension: () => null
}

/** The globals detectCapabilities reads, as one device would report them. */
const asDevice = (userAgent: string, maxTouchPoints: number | undefined, innerWidth: number) => {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints })
  vi.stubGlobal('window', { innerWidth, devicePixelRatio: 2 })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => gpuContext }) })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('device tier', () => {
  it.each([
    ['11-inch iPad, landscape', 1194],
    ['iPad mini, portrait, narrower than the tablet width test', 744],
    ['iPad in a narrow Split View', 375]
  ])('classes an iPad that reports a Mac as a tablet: %s', async (_label, width) => {
    asDevice(MAC_UA, 5, width)
    const capabilities = await detectCapabilities()
    expect(capabilities).toMatchObject({ isTablet: true, isDesktop: false })

    const quality = getRenderQuality(capabilities)
    expect(quality.shadowMapSize).toBe(1024)
    expect(quality.useSSAO).toBe(false)
  })

  it.each([
    ['a Mac with no touch screen', 0],
    ['a Mac with a single touch point', 1],
    ['a browser that does not report touch points', undefined]
  ])('keeps %s a desktop at high quality', async (_label, touchPoints) => {
    asDevice(MAC_UA, touchPoints, 1440)
    const capabilities = await detectCapabilities()
    expect(capabilities).toMatchObject({ isMobile: false, isTablet: false, isDesktop: true })
    expect(getRenderQuality(capabilities).shadowMapSize).toBe(2048)
  })

  it('keeps an iPhone on the low tier', async () => {
    asDevice(IPHONE_UA, 5, 393)
    const capabilities = await detectCapabilities()
    expect(capabilities).toMatchObject({ isMobile: true, isTablet: false, isDesktop: false })
    expect(getRenderQuality(capabilities).shadowMapSize).toBe(512)
  })

  it('keeps an Android tablet on the tablet tier', async () => {
    asDevice(ANDROID_TABLET_UA, 5, 1280)
    const capabilities = await detectCapabilities()
    expect(capabilities).toMatchObject({ isTablet: true, isDesktop: false })
    expect(getRenderQuality(capabilities).shadowMapSize).toBe(1024)
  })
})
