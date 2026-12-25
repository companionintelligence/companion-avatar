import * as THREE from 'three'

export type AnimationCategory = 'idle' | 'gesture' | 'movement' | 'expression' | 'action' | 'communication'

export type BlendCurve = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'bounce' | 'elastic'

export interface AnimationClip {
  name: string
  path: string
  duration: number // populated by the actual animation file
  weight: number
  blendTime: number
  category: AnimationCategory
  priority: number
  speed: number
  // Loop configuration
  loopCount: number // Infinity = infinite loops, 1 = once, 2+ = specific count (defaults to Infinity for idle, 1 for others)

  // The animation to take from `path` when the file holds several (the Rocketbox clip sets). Absent: every animation in the file.
  fileAnimation?: string

  // Blending configuration
  blendCurve?: BlendCurve // Advisory easing hint (native crossFadeTo ramps linearly; reserved for future additive layering)

  // Blend mode. 'normal' replaces the base pose; 'additive' layers on top of the current base clip.
  // Additive requires the action to be created with THREE.AdditiveAnimationBlendMode and an
  // additive clip (see makeAdditiveClip); defaults to 'normal'.
  blendMode?: 'normal' | 'additive'
}

/** The clips of the active avatar that are still on their way. It is shown as soon as it can stand; see clipQueue.ts. */
export interface ComingClips {
  /** Whether the clip of that name is still to come. One that failed to load, or that is another avatar's, is not. */
  awaits: (name: string) => boolean
  /** Loads it before all others. */
  hurry: (name: string) => void
}

export interface QueuedClip {
  clip: AnimationClip
  blendTime: number
  /** It was to play at once but had not arrived. It interrupts what plays when it does. */
  immediate?: boolean
  /** When to give up on a clip that has not arrived, set once it is its turn. */
  until?: number
}

export interface AnimationState {
  enabled: boolean
  // Active animation clips
  currentClip: AnimationClip | null
  nextClip: AnimationClip | null

  // Transition info
  transitionProgress: number
  transitionDuration: number
  isTransitioning: boolean

  // Timing
  lastChangeTime: number
  currentPersonality: string

  // Cycling control


  // Personality & sequence control
  cyclingState: {
    nextCycleTime: number
    isActive: boolean
    cycleInterval: number
    randomizeInterval: boolean
    cyclingEnabled: boolean
    lastCategory?: AnimationCategory

  }

  // Cache for personality-specific clips
  cachedClips: AnimationClip[]

  // Pending animations queue
  queue?: QueuedClip[]

  // Core Three.js integration
  mixer?: THREE.AnimationMixer
  // Only the clips that have arrived. It grows while the others load.
  actions?: Record<string, THREE.AnimationAction>
  avatar?: THREE.Object3D

  // The active avatar's clip catalog (VRMA_CLIPS or GLB_CLIPS), for category-based selection.
  catalog?: Record<string, AnimationClip>
  // Those of its clips that are still loading. Absent: `actions` has all there will be.
  coming?: ComingClips

  // Name of the action currently fading out during a native crossfade, so its
  // 'finished' event is ignored and it can be stopped once the fade completes.
  previousClipName?: string

  // Bound mixer 'finished' listener, retained so it can be detached on reset/re-setup.
  mixerFinishedListener?: THREE.EventListener<THREE.AnimationMixerEventMap['finished'], 'finished', THREE.AnimationMixer>
}

export interface PersonalityConfiguration {
  defaultCycleInterval: number
  blendTime: number
  randomizeOrder: boolean
  categories: AnimationCategory[]
  weights: {
    idle: number
    gesture: number
    movement: number
    expression: number
    action: number
    communication: number
  }
}

export interface AnimationPerformanceData {
  personality?: string
  // Either an explicit clip, or a category to pick a loaded clip from (skeleton-agnostic —
  // resolves against whichever catalog the active avatar loaded).
  clip?: AnimationClip
  category?: AnimationCategory
  immediate?: boolean
  /** An immediate one drops those that are still being waited for. With this they stay in line, and interrupt it on arrival. */
  givesWay?: boolean
  loopCount?: number
  blendTime?: number
  speed?: number
}
