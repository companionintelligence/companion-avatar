import type { VRM } from '@pixiv/three-vrm'
import { useCallback, useMemo, useRef, useState } from 'react'

import { defaultVisemeConfig, type VisemeConfig } from './config/visemeConfig'
import { visemePerformanceMonitor } from './debug/visemePerformance'
import {
  initializeVisemeState,
  resetVisemeState,
  setupVisemeStateForMorphTargets,
  setupVisemeStateForVRM,
  visemesSequence,
  visemesToRig,
  visemesUpdate
} from './visemesService'
import type { VisemeState, WhisperData } from './visemeTypes'

export const useVisemeService = (initialConfig?: Partial<VisemeConfig>) => {
  const visemeStateRef = useRef<VisemeState>(initializeVisemeState(false)) // Default to GLB mode
  const [config, setConfig] = useState<VisemeConfig>({
    ...defaultVisemeConfig,
    ...initialConfig
  })

  const generateSequence = useCallback(
    (whisperData: WhisperData | null) => {
      // A timed voice can supply exact shapes without words. Clear the old
      // word-derived sequence so it never competes with the audio-clock track.
      const sequence = whisperData?.words?.length
        ? visemesSequence(visemeStateRef.current, whisperData, config)
        : []
      visemeStateRef.current.sequence = sequence
      return sequence
    },
    [config]
  )

  const update = useCallback(
    (delta: number) => {
      visemesUpdate(visemeStateRef.current, delta, config)
    },
    [config]
  )

  const applyToRig = useCallback((delta: number, amplify: number = 1.0) => {
    visemesToRig(visemeStateRef.current, delta, amplify)
  }, [])

  const setupForVRM = useCallback((vrm: VRM) => {
    setupVisemeStateForVRM(visemeStateRef.current, vrm)
  }, [])

  const setupForMorphTargets = useCallback(
    (morphs: { morphTargetInfluences: number[] }[], dictionary: Record<string, number[]>) => {
      setupVisemeStateForMorphTargets(visemeStateRef.current, morphs, dictionary)
    },
    []
  )

  const reset = useCallback(() => {
    // Clear the sequence AND zero the live rig while keeping avatar bindings, so a
    // barge-in actually closes the mouth instead of leaving it mouthing the rest of
    // the sentence (H5). Replacing the state object dropped the vrm/morph bindings
    // and never zeroed the rig.
    resetVisemeState(visemeStateRef.current)
  }, [])

  const updateConfig = useCallback((newConfig: Partial<VisemeConfig>) => {
    setConfig((prev) => ({ ...prev, ...newConfig }))
  }, [])


  const getPerformanceMetrics = useCallback(() => {
    return {
      average: visemePerformanceMonitor.getAverageMetrics(),
      latest: visemePerformanceMonitor.getLatestMetrics()
    }
  }, [])

  const resetPerformance = useCallback(() => {
    visemePerformanceMonitor.reset()
  }, [])

  // Viseme service actions and getters (for this service, not emote)
  const actions = useMemo(
    () => ({
      update,
      reset,
      generateSequence,
      setupForVRM,
      setupForMorphTargets,
      applyToRig,
      updateConfig  
    }),
    [generateSequence, update, applyToRig, setupForVRM, setupForMorphTargets, reset, updateConfig]
  )

  const state = useMemo(() => ({
    viseme: visemeStateRef.current,
    config: config    
  }), [visemeStateRef.current, config])



  const debug = useMemo(() => ({
    getPerformanceMetrics,
    resetPerformance
  }),[getPerformanceMetrics, resetPerformance])

  return useMemo(
    () => ({
      actions,
      state,
      debug
    }),
    [actions, state, debug]
  )
}
