/**
 * Avatars drawn in code rather than loaded from a model file.
 *
 * Each is an orb: a floating ball of light that answers the conversation with its glow instead of a face. An orb is
 * chosen like any other avatar, by name. Its source is an `orb:` token rather than a URL, and the token is what
 * `AvatarState.selectedModel` holds, so everything that keys on the selected model (AvatarModel's remount, the label in
 * Settings) works unchanged.
 *
 * The orb catalog is kept apart from AvatarOptions on purpose. scripts/pack-assets.mjs gates every AvatarOptions entry
 * against a file on disk, and the e2e render matrices load every one of them as a model.
 */

/** The four tones an orb is drawn with, as sRGB hex. */
export interface OrbPalette {
  /** The darkest tone: the body of the ball and the outside of its halo. */
  readonly deep: string
  /** The body. */
  readonly mid: string
  /** The filaments, the rings, the motes and the middle of the halo. */
  readonly bright: string
  /** The white-hot centre, strongest while it speaks. */
  readonly hot: string
}

/** CI phthalo (#0a6358, the canon `--primary`) rising to a pale mint centre. */
export const GREEN_ORB_PALETTE: OrbPalette = Object.freeze({
  deep: '#0a6358',
  mid: '#12a37a',
  bright: '#3df2a6',
  hot: '#dcfff0'
})

export const ORB_SOURCE_PREFIX = 'orb:'

/** Each climbs from a dark tone to a nearly white one, as the green does: that is what makes it glow. */
const ORB_PALETTES: Readonly<Record<string, OrbPalette>> = Object.freeze({
  green: GREEN_ORB_PALETTE,
  blue: { deep: '#123f86', mid: '#2872d8', bright: '#62bcff', hot: '#e2f4ff' },
  violet: { deep: '#40237f', mid: '#7d4bd2', bright: '#c597ff', hot: '#f4ebff' },
  coral: { deep: '#7f2430', mid: '#dc5350', bright: '#ff9d86', hot: '#ffeae2' },
  amber: { deep: '#7a4206', mid: '#d08414', bright: '#ffc850', hot: '#fff5d9' },
  pearl: { deep: '#4a5761', mid: '#8fa3ad', bright: '#dbe8ed', hot: '#ffffff' }
})

/** The drawn avatars, keyed by the name the pickers show. */
export const ORB_AVATAR_OPTIONS: Readonly<Record<string, string>> = Object.freeze({
  'Green Orb': `${ORB_SOURCE_PREFIX}green`,
  'Blue Orb': `${ORB_SOURCE_PREFIX}blue`,
  'Violet Orb': `${ORB_SOURCE_PREFIX}violet`,
  'Coral Orb': `${ORB_SOURCE_PREFIX}coral`,
  'Amber Orb': `${ORB_SOURCE_PREFIX}amber`,
  'Pearl Orb': `${ORB_SOURCE_PREFIX}pearl`
})

/** True when an avatar source names a drawn orb rather than a model file. */
export function isOrbAvatarSource(source: string | null | undefined): source is string {
  return typeof source === 'string' && source.startsWith(ORB_SOURCE_PREFIX)
}

/** The palette an `orb:` source names. An unknown colour draws the green orb rather than nothing. */
export function orbPaletteFor(source: string): OrbPalette {
  const name = isOrbAvatarSource(source) ? source.slice(ORB_SOURCE_PREFIX.length) : ''
  return ORB_PALETTES[name] ?? GREEN_ORB_PALETTE
}
