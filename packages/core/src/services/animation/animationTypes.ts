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
  // Active animation clip
  currentClip: AnimationClip | null

  // Transition info
  transitionProgress: number
  transitionDuration: number
  isTransitioning: boolean

  // Pending animations queue
  queue?: QueuedClip[]

  // Core Three.js integration
  mixer?: THREE.AnimationMixer
  // Only the clips that have arrived. It grows while the others load.
  actions?: Record<string, THREE.AnimationAction>

  // What the active avatar rests in, and goes back to after a clip that ends.
  idle?: AnimationClip
  // Those of its clips that are still loading. Absent: `actions` has all there will be.
  coming?: ComingClips

  // Name of the action currently fading out during a native crossfade, so its
  // 'finished' event is ignored and it can be stopped once the fade completes.
  previousClipName?: string

  // Bound mixer 'finished' listener, retained so it can be detached on reset/re-setup.
  mixerFinishedListener?: THREE.EventListener<THREE.AnimationMixerEventMap['finished'], 'finished', THREE.AnimationMixer>
}

export interface AnimationPerformanceData {
  clip: AnimationClip
  immediate?: boolean
  /** An immediate one drops those that are still being waited for. With this they stay in line, and interrupt it on arrival. */
  givesWay?: boolean
  loopCount?: number
  blendTime?: number
  speed?: number
}
