import { useSimpleStore } from '@hexafield/simple-store/react'
import { useEffect, useMemo, useState } from 'react'

import { isCaptureMode } from '../../../services/capture/captureMode'
import { PictureState, pictureLevels, placeOf, rememberedPicture } from './pictureLevels'
import { detectCapabilities, getRenderQuality, type RenderQuality } from './RendererConfig'

/** The quality in the address, if it names one: ?quality=low, medium or high. It then stays that way. */
const forcedQuality = () => (['low', 'medium', 'high'] as const).find((name) => name === new URLSearchParams(location.search).get('quality'))

/**
 * What the picture starts with: the level that worked on this device the last time, or that of its kind. Less than the latter
 * only if more was too much. It may also have been the best for another screen.
 */
const firstPicture = (quality: RenderQuality) => {
  const levels = pictureLevels(quality, window.devicePixelRatio || 1, window.innerWidth, window.innerHeight)
  const own = placeOf({ pixelRatio: quality.pixelRatio, shadows: quality.useShadows }, levels)
  const last = rememberedPicture()
  const place = last ? placeOf(last, levels) : own
  return levels[last?.full ? place : Math.max(place, own)]
}

/** Null when the device cannot be read. The scene then shows its fallback instead of taking the page down. */
const readDevice = () => {
  try {
    const capabilities = detectCapabilities()
    const forced = forcedQuality()
    const ownQuality = getRenderQuality(capabilities, forced)
    PictureState.set(forced || capabilities.isSoftwareRenderer || isCaptureMode() ? null : firstPicture(ownQuality))
    return { capabilities, ownQuality }
  } catch (error) {
    console.error('Failed to detect capabilities:', error)
    return { capabilities: null, ownQuality: null }
  }
}

/**
 * Hook to detect and configure renderer based on device capabilities. It answers on the first render, so the canvas is part
 * of the first picture and nothing stands in for it.
 *
 * `quality` follows the device while the app runs. `startQuality` is where it began, for AdaptivePicture, and null where the
 * quality is not to change: for a picture that is filmed, without a graphics card, or when the address names a quality.
 */
export const useRendererConfig = () => {
  // This also sets the picture, so it comes before the line that reads it.
  const [{ capabilities, ownQuality }] = useState(readDevice)
  const [picture] = useSimpleStore(PictureState)

  useEffect(() => {
    if (!capabilities) return
    // Log capabilities for debugging
    console.log('Device Capabilities:', {
      // A tablet is also flagged mobile, so ask about the tablet first.
      type: capabilities.isTablet ? 'Tablet' : capabilities.isMobile ? 'Mobile' : 'Desktop',
      webGL2: capabilities.hasWebGL2,
      dpr: capabilities.devicePixelRatio,
      maxTexture: capabilities.maxTextureSize,
      vendor: capabilities.vendorInfo
    })
  }, [capabilities])

  const quality = useMemo(
    () => ownQuality && picture ? { ...ownQuality, pixelRatio: picture.pixelRatio, useShadows: picture.shadows } : ownQuality,
    [ownQuality, picture]
  )

  return { capabilities, quality, startQuality: picture && ownQuality }
}
