import type { VRM } from '@pixiv/three-vrm'
import { useCallback, useMemo, useRef } from 'react'
import type { Camera, Object3D } from 'three'

import { defaultEmoteConfig } from './configs/emoteConfig'
import {
  handleBargeIn,
  initializeEmoteState,
  resetEmoteState,
  setupEmoteStateForMorphTargets,
  setupEmoteStateForVRM,
  startPerformance,
  emoteUpdate as emoteUpdate
} from './emoteService'
import type { EmoteResult, EmoteState, PerformanceData } from './emoteTypes'

export const useEmoteService = () => {
  const emoteStateRef = useRef<EmoteState>(initializeEmoteState())

  const performAction = useCallback((performanceData: PerformanceData): EmoteResult => {
    return startPerformance(emoteStateRef.current, performanceData)
  }, [])

  const update = useCallback((delta: number, speaking = false, gaze = true) => {
    emoteUpdate(emoteStateRef.current, delta, defaultEmoteConfig, speaking, gaze)
  }, [])

  const reset = useCallback(() => {
    resetEmoteState(emoteStateRef.current)
  }, [])

  const onBargeIn = useCallback(() => {
    handleBargeIn(emoteStateRef.current)
  }, [])

  const setupForVRM = useCallback((vrm: VRM): EmoteResult => {
    return setupEmoteStateForVRM(emoteStateRef.current, vrm)
  }, [])

  const setupForMorphTargets = useCallback(
    (morphs: { morphTargetInfluences: number[] }[], dictionary: Record<string, number[]>): EmoteResult => {
      return setupEmoteStateForMorphTargets(emoteStateRef.current, morphs, dictionary)
    },
    []
  )

  const setAvatarReferences = useCallback(
    (references: { bones?: Record<string, unknown>; node?: Object3D; camera: Camera }): void => {
      const state = emoteStateRef.current
      if (references.bones) state.bones = references.bones as EmoteState['bones']
      if (references.node) state.node = references.node as EmoteState['node']
      if (references.camera) state.camera = references.camera as EmoteState['camera']
    },
    []
  )

  const state = useMemo(() => ({ emote: emoteStateRef.current }), [])

  const actions = useMemo(
    () => ({
      update,
      reset,
      performAction,
      onBargeIn,
      setupForVRM,
      setupForMorphTargets,
      setAvatarReferences
    }),
    [performAction, reset, onBargeIn, update, setupForVRM, setupForMorphTargets, setAvatarReferences]
  )

  return useMemo(
    () => ({
      state,
      actions,
    }),
    [actions, state]
  )
}
