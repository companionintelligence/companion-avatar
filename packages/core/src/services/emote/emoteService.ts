import type { VRM } from '@pixiv/three-vrm'
import { Vector3 } from 'three'

import type { EmoteResult, EmoteState, EmotionType, PerformanceData } from './emoteTypes'
import { updateBlinking } from './modules/blinkingService'
import { updateGaze } from './modules/gazeService'
import { ownFaces, updateLook } from './modules/look'
import { moodConfigurations } from './configs/moodConfigurations'
import { safeExecute } from './utils/errorHandling'
import type { EmoteConfig } from './configs/emoteConfig'

/**
 * Initialize a new emote state
 */
export const initializeEmoteState = (): EmoteState => ({
  targets: {},
  emotionTargets: {},
  currentEmotion: 'neutral',
  isPerforming: false,
  performanceStartTime: 0,
  relaxationTime: 0,
  
  blinkState: {
    nextBlinkTime: performance.now() + Math.random() * 4000 + 1000,
    isBlinking: false,
    blinkStartTime: 0,
  },
  gazeState: {
    isGazing: false,
    gazeTime: {
      start: 0,
      end: 0
    },
    isPlayerVisible: false,
    target: new Vector3(0, 0, 1),
    neckOptions: {
      quaternions: {
        current: null,
        default: null
      }
    }
  }
})

/**
 * Reset the emote state to neutral. What is left of a look fades like any other, and a blink runs to its end.
 */
export const resetEmoteState = (state: EmoteState ): void => {
  state.currentEmotion = 'neutral'
  state.isPerforming = false
  state.performanceStartTime = 0
  state.relaxationTime = 0

  // Reset gaze state. The neck rest orientation (quaternions.default) is kept: it describes the
  // rig, and clearing it made updateNeckGaze recapture a turned pose as the new rest (M26).
  state.gazeState.isGazing = false
  state.gazeState.gazeTime.start = 0
  state.gazeState.gazeTime.end = 0
  state.gazeState.isPlayerVisible = false
  state.gazeState.target = new Vector3(0, 0, 1)
}

/**
 * Change the look. It comes on with the updates that follow.
 */
export const applyEmotion = (state: EmoteState, emotion: EmotionType): EmoteResult => {
  return safeExecute(() => {
    if (!emotion?.length) return

    const mood = emotion.toLowerCase() as EmotionType
    // An emotion with no mood configuration must not look applied. Throwing makes
    // applyEmotion report a failure and a warning instead of a silent no-op (L8).
    if (!moodConfigurations[mood]?.baseline) throw new Error(`No mood configuration for emotion: ${emotion}`)
    state.currentEmotion = mood
  }, `Failed to apply emotion: ${emotion}`)
}

/**
 * Main update function with modular approach. A body on a stage turns its own head to what it looks at, and has its
 * eyes aimed after that (`aimEyes`), so there the gaze from here is left out.
 */
export const emoteUpdate = (
  state: EmoteState,
  delta: number,
  config: EmoteConfig,
  speaking = false,
  gaze = true
): void => {
  updateLook(state, delta, speaking)
  updateBlinking(state, delta , config)
  if (gaze) updateGaze(state, delta ,config)
}

/**
 * Start a performance based on performance data
 */
export const startPerformance = (state: EmoteState, performanceData: PerformanceData): EmoteResult => {
  return safeExecute(() => {
    if (!performanceData) return

    // A look that is held starts to relax that much later, and none before it has come on.
    const startTime = performance.now() + Math.max(performanceData.holdTime ?? 0, 300)

    // Apply emotion if specified
    if (performanceData.emotion) {
      const emotionResult = applyEmotion(state, performanceData.emotion)
      if (!emotionResult.success) {
        console.warn('Failed to apply emotion during performance:', emotionResult.error)
      }
    }

    state.isPerforming = true
    state.performanceStartTime = startTime

    // Set relaxation time (when performance should end)
    // Use longer relaxation time for animations to allow gradual emotion transition
    const defaultRelaxTime = performanceData.relaxTime ?? 500
    const animationRelaxTime = 2000 // 2 seconds for smooth emotion transition
    state.relaxationTime = startTime + Math.max(defaultRelaxTime, animationRelaxTime)
  }, 'Failed to start performance')
}

/**
 * Handle barge-in interruption
 */
export const handleBargeIn = (state: EmoteState): void => {
  resetEmoteState(state)
  console.log('Emote system relaxing due to barge-in')
}

// The avatar effect rebuilds its morph array on every run, so compare the bound meshes instead.
const bindsSameMeshes = (
  bound: { morphTargetInfluences: number[] }[] | undefined,
  next: { morphTargetInfluences: number[] }[]
): boolean => !!bound && bound.length === next.length && bound.every((mesh, i) => mesh === next[i])

/**
 * Drop state that belongs to the previous avatar's rig: its neck rest orientation and its
 * look, which may go by names of its own. Only called when the rig actually changes (M26).
 */
const clearPreviousRigState = (state: EmoteState): void => {
  state.targets = {}
  state.emotionTargets = {}
  if (state.gazeState.neckOptions) {
    state.gazeState.neckOptions.quaternions.current = null
    state.gazeState.neckOptions.quaternions.default = null
  }
}

/**
 * Setup emote state for VRM integration
 */
export const setupEmoteStateForVRM = (state: EmoteState, vrm: VRM): EmoteResult => {
  return safeExecute(() => {
    if (!vrm) throw new Error('VRM is required')

    if (state.vrm !== vrm) clearPreviousRigState(state)
    state.vrm = vrm
    state.faces = ownFaces(vrm)
    // Clear GLB morph bindings from a previously-selected GLB avatar (GLB→VRM switch).
    state.morphs = undefined
    state.dictionary = undefined

    // Initialize VRM systems
    if (vrm.lookAt) {
      vrm.lookAt.target?.position.copy(new Vector3(0, 0, 1)) // Look forward by default
    }

    console.log('VRM integration setup complete')
  }, 'VRM setup failed')
}
/**
 * Setup emote state for morph target integration
 */
export const setupEmoteStateForMorphTargets = (
  state: EmoteState,
  morphs: { morphTargetInfluences: number[] }[],
  dictionary: Record<string, number[]>
): EmoteResult => {
  return safeExecute(() => {
    if (!morphs?.length) throw new Error('Morphs array is required')
    if (!dictionary || !Object.keys(dictionary).length) {
      throw new Error('Dictionary is required')
    }

    // Clear any VRM binding from a previously-selected VRM avatar, or the gaze would go on
    // driving the disposed VRM and the look would go by the names of its faces.
    if (state.vrm || !bindsSameMeshes(state.morphs, morphs)) clearPreviousRigState(state)
    state.vrm = undefined
    state.faces = undefined
    state.morphs = morphs
    state.dictionary = dictionary

    console.log('Morph targets integration setup complete')
  }, 'Morph targets setup failed')
}
