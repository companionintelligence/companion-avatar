import * as THREE from 'three'

export type AnimationCategory = 'idle' | 'gesture' | 'movement' | 'expression' | 'action' | 'communication'

export interface AnimationClip {
  name: string
  path: string
  duration: number // populated by the actual animation file
  blendTime: number
  category: AnimationCategory
  speed: number
  // Loop configuration
  loopCount: number // Infinity = infinite loops, 1 = once, 2+ = specific count (defaults to Infinity for idle, 1 for others)

  // Played only by name, never by chance: it leaves its spot, or it says something of its own, like a yawn or a salute.
  asked?: true

  // The animation to take from `path` when the file holds several (the Rocketbox clip sets). Absent: every animation in the file.
  fileAnimation?: string
}

export interface AnimationState {
  enabled: boolean
  // Active animation clip
  currentClip: AnimationClip | null

  // Transition info
  transitionProgress: number
  transitionDuration: number
  isTransitioning: boolean

  // Pending animations queue
  queue?: { clip: AnimationClip; blendTime: number }[]

  // Core Three.js integration
  mixer?: THREE.AnimationMixer
  actions?: Record<string, THREE.AnimationAction>

  // What the active avatar rests in, and goes back to after a clip that ends.
  idle?: AnimationClip

  // Name of the action currently fading out during a native crossfade, so its
  // 'finished' event is ignored and it can be stopped once the fade completes.
  previousClipName?: string

  // Bound mixer 'finished' listener, retained so it can be detached on reset/re-setup.
  mixerFinishedListener?: THREE.EventListener<THREE.AnimationMixerEventMap['finished'], 'finished', THREE.AnimationMixer>
}

export interface AnimationPerformanceData {
  clip: AnimationClip
  immediate?: boolean
  loopCount?: number
  blendTime?: number
  speed?: number
}
