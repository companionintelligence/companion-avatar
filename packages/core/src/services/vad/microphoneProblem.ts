/**
 * Why voice input could not start, as far as the person can act on it:
 *
 *   - `denied`: they, or their device, refused the microphone;
 *   - `speech-denied`: speech recognition is refused or turned off, so nothing can be transcribed;
 *   - `speech-down`: the browser recognizes speech with a service that it cannot reach;
 *   - `missing`: there is no microphone to use;
 *   - `failed`: anything else, such as a voice detector that did not load.
 */
export type MicrophoneProblem = 'denied' | 'speech-denied' | 'speech-down' | 'missing' | 'failed'

/** Classifies what opening the microphone failed with, by the names getUserMedia gives its errors. */
export function microphoneProblem(error: unknown): MicrophoneProblem {
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : undefined
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'denied'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'missing'
  return 'failed'
}
