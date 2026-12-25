/**
 * What the device test draws. Plain data and arithmetic: the page and its build (vite.bench.config.ts) both read it.
 */
import { AvatarOptions } from '../../../../packages/core/src/components/scene/avatar/AvatarOptions'
import { ORB_AVATAR_OPTIONS } from '../../../../packages/core/src/components/scene/avatar/orb/orbCatalog'

export interface BenchAvatar {
  kind: string
  name: string
  source: string
}

/** One avatar of each kind. The app's default comes first, because it is on screen when the page opens. */
export const BENCH_AVATARS: readonly BenchAvatar[] = [
  { kind: 'Default', name: 'Greg', source: AvatarOptions.Greg },
  { kind: 'Microsoft', name: 'Female 04', source: AvatarOptions['Rocketbox Female 04'] },
  { kind: 'Cartoon', name: 'Sport Boy', source: AvatarOptions['Sport Boy'] },
  { kind: 'Drawn in code', name: 'Hologram', source: ORB_AVATAR_OPTIONS.Hologram }
]

/** What changes from one measurement to the next. Everything else is what the app chooses for the device. */
export interface Setting {
  /** Pixels drawn per point of the page. */
  ratio: number
  shadows: boolean
}

/** Browsers on phones refuse a larger canvas, and with its four samples per pixel it takes 600 MB. */
const MOST_PIXELS = 4096 * 4096

/**
 * The settings to try: pixel ratio 1.5, 2 and the screen's own, each without and with shadows. The easiest comes first, so that
 * a phone that closes the page for its memory has told the most by then. Finer than the screen is only worth trying while the
 * canvas stays within reason.
 */
export const settingsFor = (own: number, width: number, height: number): Setting[] =>
  [1.5, 2]
    .filter((ratio) => Math.abs(ratio - own) > 0.01 && (ratio < own || width * height * ratio ** 2 <= MOST_PIXELS))
    .concat(own)
    .sort((a, b) => a - b)
    .flatMap((ratio) => [false, true].map((shadows) => ({ ratio, shadows })))

/** "2×", "1.25×" */
export const ratioName = (ratio: number): string => `${Number(ratio.toFixed(2))}×`

export const settingName = ({ ratio, shadows }: Setting): string =>
  `${ratioName(ratio)} ${shadows ? 'with' : 'without'} shadows`
