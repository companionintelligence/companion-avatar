import { useCallback, useMemo, useRef } from 'react'
import * as THREE from 'three'

import {
  clearAnimationQueue,
  getCurrentAnimationInfo,
  initializeAnimationState,
  initializeDefaultAnimation,
  setAnimationEnabled,
  setupAnimationState,
  startPerformance,
  updateAnimation
} from './animationService'
import type { AnimationClip, AnimationPerformanceData, AnimationState, ComingClips } from './animationTypes'

export const useAnimationService = () => {
  const animationStateRef = useRef<AnimationState>(initializeAnimationState())

  const performAction = useCallback((performanceData: AnimationPerformanceData) => {
    startPerformance(animationStateRef.current, performanceData)
  }, [])

  /** The master gate for the whole animation service. */
  const setEnabled = useCallback((enabled: boolean) => {
    setAnimationEnabled(animationStateRef.current, enabled)
  }, [])

  const setup = useCallback(
    (
      actions: Record<string, THREE.AnimationAction>,
      mixer: THREE.AnimationMixer,
      idle: AnimationClip,
      coming?: ComingClips
    ) => {
      setupAnimationState(animationStateRef.current, actions, mixer, idle, coming)
      initializeDefaultAnimation(animationStateRef.current, idle)
    },
    []
  )

  const update = useCallback((delta: number) => {
    updateAnimation(animationStateRef.current, delta)
  }, [])

  const getCurrentInfo = useCallback(() => {
    return getCurrentAnimationInfo(animationStateRef.current)
  }, [])

  const actions = useMemo(
    () => ({
      performAction,
      clearQueue: () => clearAnimationQueue(animationStateRef.current),
      setEnabled,
      setup,
      update,
      getCurrentInfo
    }),
    [performAction, setEnabled, setup, update, getCurrentInfo]
  )

  const state = animationStateRef.current

  return useMemo(
    () => ({
      actions,
      state
    }),
    [actions, state]
  )
}
