import { createSimpleStore } from '@hexafield/simple-store'

import type { RenderQuality } from './RendererConfig'

export const PICTURE_STORAGE_KEY = 'ci_avatar_picture'

/** How finely the picture is drawn. */
export interface PictureLevel {
  /** Drawn pixels per CSS pixel, along a side. */
  pixelRatio: number
  shadows: boolean
}

/** What worked on this device the last time. */
export interface RememberedPicture extends PictureLevel {
  /** Whether the next level was too much then. */
  full: boolean
}

/** What the picture is drawn at now. Null where nothing adapts it, and the quality of the device's kind holds. */
export const PictureState = createSimpleStore<PictureLevel | null>(null)

const RATIOS = [1, 1.5, 2, 2.5]
/**
 * The screen of a phone has 3. That takes two thirds more graphics time than 2 and 80 MB more memory, which a phone that
 * stays cool and an iPhone's limit for a page need more, and on a phone held in the hand it hardly shows.
 */
const FINEST = 2
/**
 * As many pixels as a 4K laptop has. The picture takes about 60 bytes of graphics memory for each one, 550 MB at this size,
 * and on a 5K or 6K screen more of them do not show from where people sit.
 */
const MOST_PIXELS = 3840 * 2400

/**
 * The levels a picture of this size (in CSS pixels) can be drawn at, from the lightest to the best.
 *
 * `quality` is what this kind of device starts with. If it has shadows, they stay on from its own pixel ratio upwards and are
 * the first thing to go below it. If it has none, they come last, on top of the sharpest picture, and only where the avatar
 * may shade itself. A small screen shows edges and eyes before it shows a soft shadow, and shadows need new shaders for
 * everything, while another pixel ratio takes effect from one frame to the next.
 */
export const pictureLevels = (
  quality: Pick<RenderQuality, 'pixelRatio' | 'useShadows' | 'avatarSelfShadows'>,
  screenRatio: number,
  width: number,
  height: number
): PictureLevel[] => {
  const finest = Math.min(screenRatio, FINEST, Math.sqrt(MOST_PIXELS / Math.max(1, width * height)))
  const coarser = RATIOS.filter((ratio) => ratio < 0.9 * finest)
  const ratios = [...(coarser.length ? coarser : [0.75 * finest]), finest]
  const own = ratios.find((ratio) => quality.useShadows && ratio >= quality.pixelRatio) ?? finest
  const lit = quality.useShadows || quality.avatarSelfShadows ? own : Infinity
  return ratios.flatMap((pixelRatio) => [
    ...(pixelRatio <= lit ? [{ pixelRatio, shadows: false }] : []),
    ...(pixelRatio >= lit ? [{ pixelRatio, shadows: true }] : [])
  ])
}

/** Where a level belongs among others: at the best one that is in no way more than it. */
export const placeOf = (level: PictureLevel, levels: readonly PictureLevel[]): number =>
  Math.max(0, levels.filter((other) => other.pixelRatio <= level.pixelRatio + 0.01 && (level.shadows || !other.shadows)).length - 1)

/**
 * About how much there is to draw at a level, in millions of pixels. What does not depend on the pixels, the points of the
 * avatar above all, takes as long as half a million of them, and shadows a fifth on top.
 */
export const workOf = ({ pixelRatio, shadows }: PictureLevel, width: number, height: number): number =>
  ((width * height * pixelRatio * pixelRatio) / 1e6 + 0.5) * (shadows ? 1.2 : 1)

export const rememberedPicture = (): RememberedPicture | null => {
  try {
    const { pixelRatio, shadows, full } = JSON.parse(localStorage.getItem(PICTURE_STORAGE_KEY) ?? '{}')
    return pixelRatio > 0 ? { pixelRatio, shadows: shadows === true, full: full === true } : null
  } catch {
    return null
  }
}

export const rememberPicture = (picture: RememberedPicture): void => {
  try {
    localStorage.setItem(PICTURE_STORAGE_KEY, JSON.stringify(picture))
  } catch {
    // Without storage the next visit finds its level again.
  }
}
