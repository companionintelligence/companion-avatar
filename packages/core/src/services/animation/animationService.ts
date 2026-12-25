import * as THREE from 'three'

import { ANIMATION_CLIPS } from './config/animationClips'
import type { AnimationClip, AnimationPerformanceData, AnimationState, ComingClips, QueuedClip } from './animationTypes'

/** How long a clip that has not arrived yet is waited for once it should play. A gesture that comes later is out of place. */
const PATIENCE_MS = 3000

/**
 * Animation service.
 *
 * Blending is delegated to three.js' native `AnimationAction.crossFadeTo` (weight ramp,
 * no time-warp), and clip completion is driven by the mixer's `'finished'` event.
 */

// --------------------- State Management ---------------------
export function initializeAnimationState(): AnimationState {
  return {
    enabled: true,
    currentClip: null,
    transitionProgress: 0,
    transitionDuration: 0,
    isTransitioning: false,
    queue: []
  }
}

export function resetAnimationState(state: AnimationState) {
  detachFinishedListener(state)
  state.currentClip = null
  state.transitionProgress = 0
  state.isTransitioning = false
  state.previousClipName = undefined
  if (state.queue) state.queue.length = 0
}

// --------------------- Setup ---------------------
export function setupAnimationState(
  state: AnimationState,
  actions: Record<string, THREE.AnimationAction>,
  mixer: THREE.AnimationMixer,
  idle?: AnimationClip,
  coming?: ComingClips
) {
  // The queue, current clip and transition belong to the previous actions and mixer. They are
  // dropped only when either changes identity. A re-setup of the same actions (animations switched
  // back on for the same avatar) keeps them, so a queued gesture survives.
  if (state.mixer !== mixer || !isSameActionSet(state.actions, actions)) {
    // The replaced actions keep running on the mixer unless stopped, and the reset below forgets
    // the current clip that points at them. Stop the whole old set first.
    if (state.actions) Object.values(state.actions).forEach((action) => action.stop())
    resetAnimationState(state)
  } else {
    detachFinishedListener(state)
  }

  state.actions = actions
  state.mixer = mixer
  if (idle) state.idle = idle
  state.coming = coming

  const listener: THREE.EventListener<THREE.AnimationMixerEventMap['finished'], 'finished', THREE.AnimationMixer> = (
    event
  ) => handleActionFinished(state, event)
  state.mixerFinishedListener = listener
  mixer.addEventListener('finished', listener)
}

/** True when both maps hold the same action instances under the same names. */
function isSameActionSet(
  previous: Record<string, THREE.AnimationAction> | undefined,
  next: Record<string, THREE.AnimationAction>
): boolean {
  if (!previous) return false
  const names = Object.keys(next)
  return names.length === Object.keys(previous).length && names.every((name) => previous[name] === next[name])
}

function detachFinishedListener(state: AnimationState) {
  if (state.mixer && state.mixerFinishedListener) {
    state.mixer.removeEventListener('finished', state.mixerFinishedListener)
  }
  state.mixerFinishedListener = undefined
}

/**
 * Fired when a LoopOnce/finite action reaches its end. Only the *currently
 * active* clip advances the queue; a clip that is merely fading out during a
 * crossfade is ignored.
 */
function handleActionFinished(state: AnimationState, event: { action: THREE.AnimationAction }) {
  if (!state.actions || !state.currentClip) return
  if (event.action !== state.actions[state.currentClip.name]) return
  advanceToNext(state)
}

/** The base the avatar comes back to. It starts without a blend. */
export function initializeDefaultAnimation(state: AnimationState, clip: AnimationClip) {
  if (state.actions) playClip(state, clip, 0)
}

// --------------------- Playback ---------------------
export function setAnimationEnabled(state: AnimationState, enabled: boolean) {
  state.enabled = enabled
}

export function startPerformance(state: AnimationState, performanceData: AnimationPerformanceData) {
  if (!state.actions) return
  const configuredClip = performanceData.clip

  // Runtime clip instance honoring performance overrides.
  const runtimeClip: AnimationClip = {
    ...configuredClip,
    loopCount: performanceData.loopCount ?? configuredClip.loopCount ?? 1,
    speed: performanceData.speed ?? configuredClip.speed ?? 1
  }

  const blendMs = performanceData.blendTime ?? configuredClip.blendTime

  const isComing = isOnItsWay(state, runtimeClip)
  if (isComing) state.coming?.hurry(runtimeClip.name)

  // Immediate performances play now — crossFadeTo cleanly interrupts an in-flight
  // transition, so gating on !isTransitioning only made gestures queue-and-stall.
  if (performanceData.immediate) {
    // The newest one counts: it would have interrupted an earlier one that is still being waited for.
    state.queue = (state.queue ?? []).filter((queued) => !queued.immediate || performanceData.givesWay)
    if (isComing) {
      state.queue.unshift({ clip: runtimeClip, blendTime: blendMs, immediate: true })
      return
    }
    playClip(state, runtimeClip, blendMs)
  } else {
    if (!state.queue) state.queue = []
    state.queue.push({ clip: runtimeClip, blendTime: blendMs })
  }
}

// --------------------- Main Update Loop ---------------------
export function updateAnimation(state: AnimationState, delta: number) {
  if (!state.enabled || !state.mixer) return

  // NOTE: do NOT call state.mixer.update(delta) here. The avatar that made this mixer
  // (AvatarModel) already ticks it in its own useFrame, so calling it again double-advanced mixer time
  // and every clip played at 2x speed with crossfades completing in half their blendTime.
  // (Review: docs/ANIMATION-SYSTEM-REVIEW.md, H12/H13.) This function only runs the
  // service-level transition/queue bookkeeping below.

  // Track when the active crossfade has logically completed so we can stop the
  // faded-out action and re-open the gate for the next transition.
  if (state.isTransitioning) {
    state.transitionProgress += delta * 1000
    if (state.transitionProgress >= state.transitionDuration) {
      state.isTransitioning = false
      state.transitionProgress = 0
      if (state.previousClipName && state.actions) {
        const prev = state.actions[state.previousClipName]
        if (prev && (!state.currentClip || state.previousClipName !== state.currentClip.name)) {
          prev.stop()
        }
      }
      state.previousClipName = undefined
    }
  }

  if (!state.currentClip) return

  // Drain a queued performance behind an infinite base clip as soon as its
  // transition settles. Finite gestures must remain the active clip until the
  // mixer emits `finished`; draining them here would cut a wave/dance short at
  // the end of its blend window instead of letting the authored motion finish.
  // One that was to play at once and has just arrived does not wait for either.
  const currentClipIsInfinite = !Number.isFinite(state.currentClip.loopCount ?? Infinity)
  const isFree = currentClipIsInfinite && !state.isTransitioning
  if (state.queue?.[0]?.immediate || isFree) {
    const next = takeFromQueue(state, isFree)
    if (next) playClip(state, next.clip, next.blendTime)
  }
}

/** Whether a clip has not arrived yet but will. */
const isOnItsWay = (state: AnimationState, { name }: AnimationClip): boolean =>
  !state.actions?.[name] && Boolean(state.coming?.awaits(name))

/**
 * Takes the next clip off the queue if it can play. One that is still on its way keeps its place, and the avatar stands
 * until it is there. One that never comes, or takes too long, is left out. While the avatar is not free, only a clip that
 * is to interrupt it can play.
 */
function takeFromQueue(state: AnimationState, isFree = true): QueuedClip | undefined {
  while (state.queue?.length) {
    const [next] = state.queue
    if (!isFree && !next.immediate) return undefined
    if (isOnItsWay(state, next.clip)) {
      const now = performance.now()
      next.until ??= now + PATIENCE_MS
      if (now < next.until) return undefined
    }
    state.queue.shift()
    if (state.actions?.[next.clip.name]) return next
  }
  return undefined
}

/**
 * Choose and play the next clip: a queued performance first, else fall back to the idle
 * base so finite gestures never freeze on their last frame.
 */
function advanceToNext(state: AnimationState) {
  if (!state.actions) return

  const next = takeFromQueue(state)
  if (next) {
    playClip(state, next.clip, next.blendTime)
    return
  }

  // Fall back to the ACTIVE avatar's idle (GLB or VRM), not the hardcoded VRMA idle,
  // so a finished finite gesture always returns to a real, loaded idle action.
  const idle = state.idle ?? ANIMATION_CLIPS.idle_loop
  const cur = state.currentClip
  const isFiniteNonIdle = cur && Number.isFinite(cur.loopCount ?? Infinity) && cur.name !== idle.name
  if (isFiniteNonIdle) playClip(state, idle, idle.blendTime)
}

// --------------------- Helpers ---------------------

/** Apply loop/clamp config to an action from its clip definition. */
function configureAction(action: THREE.AnimationAction, clip: AnimationClip) {
  let loopMode: THREE.AnimationActionLoopStyles
  let repetitions: number
  if (clip.loopCount === Infinity) {
    loopMode = THREE.LoopRepeat
    repetitions = Infinity
  } else if ((clip.loopCount ?? 1) > 1) {
    loopMode = THREE.LoopRepeat
    repetitions = Math.max(2, Math.floor(clip.loopCount))
  } else {
    loopMode = THREE.LoopOnce
    repetitions = 1
  }
  action.setLoop(loopMode, repetitions)
  action.clampWhenFinished = true
}

function playClip(state: AnimationState, clip: AnimationClip, blendTime: number) {
  if (!state.actions || !state.mixer) return
  const action = state.actions[clip.name]
  if (!action) return

  configureAction(action, clip)
  action.timeScale = clip.speed ?? 1

  // First clip: start at full weight, no blend.
  if (!state.currentClip) {
    action.reset()
    action.setEffectiveWeight(1.0)
    action.play()
    state.currentClip = clip
    state.isTransitioning = false
    return
  }

  // Re-triggering the current clip: a finite gesture should REPLAY (a re-request means
  // "do it again"); an infinite idle should just keep running (don't restart the loop).
  if (state.currentClip.name === clip.name) {
    if (Number.isFinite(clip.loopCount ?? Infinity)) {
      action.reset()
      action.setEffectiveWeight(1.0)
      action.play()
    } else {
      action.paused = false
      if (!action.isRunning()) {
        action.reset()
        action.play()
      }
    }
    return
  }

  const currentAction = state.actions[state.currentClip.name]
  const blendSeconds = Math.max(0, blendTime) / 1000

  if (currentAction && blendSeconds > 0) {
    // Native crossfade. crossFadeTo ramps the weights via the mixer. Warp stays off so the
    // configured clip speeds are not rewritten when the blend ends.
    action.reset()
    action.enabled = true
    action.setEffectiveTimeScale(clip.speed ?? 1)
    action.setEffectiveWeight(1.0)
    action.play()
    currentAction.crossFadeTo(action, blendSeconds, false)

    state.previousClipName = state.currentClip.name
    state.isTransitioning = true
    state.transitionDuration = blendTime
    state.transitionProgress = 0
  } else {
    // Instant switch.
    if (currentAction) {
      currentAction.stop()
    }
    action.reset()
    action.setEffectiveWeight(1.0)
    action.play()
    state.isTransitioning = false
    state.previousClipName = undefined
  }

  state.currentClip = clip
}

// --------------------- Info ---------------------
export function getCurrentAnimationInfo(state: AnimationState) {
  return {
    currentClip: state.currentClip,
    isTransitioning: state.isTransitioning,
    queueLength: state.queue?.length ?? 0
  }
}

// --------------------- Queue API ---------------------
export function clearAnimationQueue(state: AnimationState) {
  if (state.queue) state.queue.length = 0
}
