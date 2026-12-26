import * as THREE from 'three'

import type { SpeechTimings } from '../../../../services/tts/ttsService'
import type { AudioLipSyncState } from '../../../../services/visemes/audioLipSync'
import type { OrbPalette } from './orbCatalog'
import { ORB_MAX_RINGS } from './orbMotion'
import { ORB_SPECTRUM_BANDS, ORB_WAVE_SAMPLES } from './orbVoice'

/** Frame-local playback signal for the CPU pose driver. */
export interface PortraitSignal {
  audio: AudioLipSyncState | null
  text: string
  startTime: number
  elapsed: number
  duration: number
  timings: SpeechTimings | null
  reducedMotion: boolean
}

/**
 * What the shaders of a drawn avatar can read. OrbAvatar writes every value before each frame is drawn, so a body only
 * has to hand this object to its materials. A shader declares the ones it wants, and three ignores the rest.
 *
 * Animate on uFlow and uOrbit, not on a clock: they run faster or slower with the mood, and never jump.
 */
export interface OrbUniforms {
  [name: string]: THREE.IUniform
  /** Phase of whatever flows. About 0.45 per second at rest and 1.9 while thinking. */
  uFlow: { value: number }
  /** Phase of whatever orbits, radians. */
  uOrbit: { value: number }
  /** Strength of the inner movement, 0.1 to 1.7. */
  uChurn: { value: number }
  /** Brightness, 0.3 to 2. About 0.8 at rest. */
  uGlow: { value: number }
  /** Size: breathing, and the swell of the voice. 1 at rest, up to 1.2. */
  uScale: { value: number }
  /** How loud the voice is, 0..1: up at once with a syllable, down over about a tenth of a second. */
  uVoice: { value: number }
  portrait: { value: PortraitSignal | null }
  /** How much hiss the voice has (s, f, t), 0..1. */
  uSparkle: { value: number }
  /** How far the conversation is in each state, 0..1. They cross-fade, and all are 0 at rest. */
  uListen: { value: number }
  uThink: { value: number }
  uSpeak: { value: number }
  /** 1 when the visitor touches the avatar, then back to 0 in about half a second. */
  uPoke: { value: number }
  /** Fades the avatar in when it is chosen, 0..1. */
  uOpacity: { value: number }
  /** Half the height of the picture being drawn, in pixels. orbPointSize (orbShaders.ts) sizes points with it. */
  uHalfHeight: { value: number }
  /** Speech rings: x is the age, 0..1, and y the strength, 0 for an empty place. */
  uRings: { value: THREE.Vector2[] }
  /** The voice's spectrum, low to high, one row in the red channel. */
  uSpectrum: { value: THREE.DataTexture }
  /** The voice's waveform, one row in the red channel. 0.5 is silence. */
  uWave: { value: THREE.DataTexture }
  uDeep: { value: THREE.Color }
  uMid: { value: THREE.Color }
  uBright: { value: THREE.Color }
  uHot: { value: THREE.Color }
}

const row = (width: number, value: number): THREE.DataTexture => {
  const texture = new THREE.DataTexture(new Uint8Array(width).fill(value), width, 1, THREE.RedFormat)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  return texture
}

export const createOrbUniforms = (palette: OrbPalette): OrbUniforms => ({
  uFlow: { value: 0 },
  uOrbit: { value: 0 },
  uChurn: { value: 0 },
  uGlow: { value: 0 },
  uScale: { value: 1 },
  uVoice: { value: 0 },
  portrait: { value: null },
  uSparkle: { value: 0 },
  uListen: { value: 0 },
  uThink: { value: 0 },
  uSpeak: { value: 0 },
  uPoke: { value: 0 },
  uOpacity: { value: 0 },
  uHalfHeight: { value: 400 },
  uRings: {
    value: Array.from({ length: ORB_MAX_RINGS }, () => new THREE.Vector2())
  },
  uSpectrum: { value: row(ORB_SPECTRUM_BANDS, 0) },
  uWave: { value: row(ORB_WAVE_SAMPLES, 128) },
  uDeep: { value: new THREE.Color(palette.deep) },
  uMid: { value: new THREE.Color(palette.mid) },
  uBright: { value: new THREE.Color(palette.bright) },
  uHot: { value: new THREE.Color(palette.hot) }
})

/** What OrbAvatar hands to the body it draws. */
export interface OrbBodyProps {
  /** Attached to the animated head bone, which owns all rigid motion. */
  mounted?: boolean
  source?: string
  uniforms: OrbUniforms
  /** How much this device can draw: 1 on a desktop, about 0.35 on a phone, 0.15 without a GPU. */
  detail: number
}

/** Premultiplied "over": light adds to a dark backdrop, and the body still shows on a light one. */
export const ORB_BLENDING = {
  transparent: true,
  depthWrite: false,
  // The shaders choose their own colours. Tone mapping turned the brightest parts brown.
  toneMapped: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor
} as const
