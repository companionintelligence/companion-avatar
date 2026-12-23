import type { EmoteConfig } from '../configs/emoteConfig'
import type { EmoteState } from '../emoteTypes'

export const updateBlinking = (state: EmoteState, _delta: number , config: EmoteConfig): void => {
  const currentTime = performance.now()
  const { blinkState } = state
  // Time to start a new blink
  if (currentTime >= blinkState.nextBlinkTime && !blinkState.isBlinking) {
    blinkState.isBlinking = true
    blinkState.blinkStartTime = currentTime
    blinkState.nextBlinkTime =
      currentTime + Math.random() * (config.blink.maxInterval - config.blink.minInterval) + config.blink.minInterval
  }

  // Handle active blink
  let closed = 0
  if (blinkState.isBlinking) {
    const blinkDuration = currentTime - blinkState.blinkStartTime

    if (blinkDuration < config.blink.cycleDuration) {
      // Blink animation using sine wave
      closed = Math.max(0, Math.min(1, Math.sin((blinkDuration / config.blink.cycleDuration) * Math.PI)))
    } else {
      // End blink
      blinkState.isBlinking = false
    }
  }

  // The lids stay as far shut as the look has them: a blink must not open the eyes of a sleeper (M13).
  for (const lid of ['eyeBlinkLeft', 'eyeBlinkRight']) {
    state.targets[lid] = Math.max(state.emotionTargets[lid] ?? 0, closed)
  }
}
