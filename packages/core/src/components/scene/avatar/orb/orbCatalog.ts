import { AvatarOptions } from '../AvatarOptions'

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

/** The colours of the logo's three rings, petrol, teal and aqua, with a near-white for the brightest light. */
export const COMPANION_PALETTE: OrbPalette = Object.freeze({
  deep: '#066c80',
  mid: '#00a9a7',
  bright: '#72ddd4',
  hot: '#eafff8'
})

/** Only the calibrated heads have a corresponding humanoid rig. Local imports stay portraits. */
export const neuralBodyFor = (source: string): string | undefined => {
  switch (source) {
    case 'orb:jane':
      return AvatarOptions['Rocketbox Female 07']
    case 'orb:sasha':
      return AvatarOptions['Rocketbox Female 04']
    case 'orb:jack':
      return AvatarOptions['Rocketbox Male 13']
    case 'orb:john':
      return AvatarOptions['Rocketbox Male 07']
  }
}

export const floatsWithoutBody = (source: string | undefined | null) =>
  isOrbAvatarSource(source) && !neuralBodyFor(source)

export const ORB_SOURCE_PREFIX = 'orb:'

/** The points the Hologram is made of. Neural portraits have their own paired data. */
export const HOLOGRAM_URL = '/assets/avatars/drawn/hologram-01.bin'

export type OrbBodyName = 'neural' | 'ball' | 'hologram' | 'liquid' | 'mark' | 'swarm'

interface OrbDesign {
  /** The name the pickers show. */
  readonly label: string
  readonly body: OrbBodyName
  readonly palette: OrbPalette
  /** How large it is drawn, 1 if left out. */
  readonly size?: number
  /** How much it darkens a room behind it, 0..1, so that its light shows. */
  readonly shade?: number
}

const tones = (deep: string, mid: string, bright: string, hot: string): OrbPalette => ({ deep, mid, bright, hot })

/** Keyed by the word after `orb:` in the source. */
const ORB_DESIGNS = {
  jack: { label: 'Jack', body: 'neural', palette: COMPANION_PALETTE },
  jane: { label: 'Jane', body: 'neural', palette: COMPANION_PALETTE },
  john: { label: 'John', body: 'neural', palette: COMPANION_PALETTE },
  sasha: { label: 'Sasha', body: 'neural', palette: COMPANION_PALETTE },
  green: { label: 'Green Orb', body: 'ball', palette: GREEN_ORB_PALETTE, shade: 0.7 },
  // The other balls climb from a dark tone to a nearly white one, as the green does: that is what makes them glow.
  blue: { label: 'Blue Orb', body: 'ball', palette: tones('#123f86', '#2872d8', '#62bcff', '#e2f4ff'), shade: 0.7 },
  violet: { label: 'Violet Orb', body: 'ball', palette: tones('#40237f', '#7d4bd2', '#c597ff', '#f4ebff'), shade: 0.7 },
  coral: { label: 'Coral Orb', body: 'ball', palette: tones('#7f2430', '#dc5350', '#ff9d86', '#ffeae2'), shade: 0.7 },
  amber: { label: 'Amber Orb', body: 'ball', palette: tones('#7a4206', '#d08414', '#ffc850', '#fff5d9'), shade: 0.7 },
  pearl: { label: 'Pearl Orb', body: 'ball', palette: tones('#4a5761', '#8fa3ad', '#dbe8ed', '#ffffff'), shade: 0.7 },
  // The mint is the canon's colour for what is live: here, the light inside the mark.
  companion: { label: 'Companion Mark', body: 'mark', palette: { ...COMPANION_PALETTE, hot: '#58ebbf' } },
  hologram: { label: 'Hologram', body: 'hologram', palette: tones('#100f43', '#433db4', '#7899ff', '#e6fcff'), shade: 0.5 },
  swarm: { label: 'Swarm', body: 'swarm', palette: COMPANION_PALETTE, size: 1.4, shade: 0.8 },
  liquid: { label: 'Liquid Metal', body: 'liquid', palette: COMPANION_PALETTE }
} as const satisfies Record<string, OrbDesign>

/** The drawn avatars' sources, keyed by the name the pickers show. */
export const ORB_AVATAR_OPTIONS: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(Object.entries(ORB_DESIGNS).map(([word, { label }]) => [label, ORB_SOURCE_PREFIX + word]))
)

/** True when an avatar source names a drawn avatar rather than a model file. */
export function isOrbAvatarSource(source: string | null | undefined): source is string {
  return typeof source === 'string' && source.startsWith(ORB_SOURCE_PREFIX)
}

/** The design an `orb:` source names. An unknown one draws the green orb rather than nothing. */
export function orbDesignFor(source: string): OrbDesign {
  const word = isOrbAvatarSource(source) ? source.slice(ORB_SOURCE_PREFIX.length) : ''
  if (word.startsWith('local-')) return { label: 'Neural head', body: 'neural', palette: COMPANION_PALETTE }
  return Object.hasOwn(ORB_DESIGNS, word) ? ORB_DESIGNS[word as keyof typeof ORB_DESIGNS] : ORB_DESIGNS.green
}
