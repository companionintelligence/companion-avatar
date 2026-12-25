/**
 * Headset standby can hide an immersive session while the DOM stays visible.
 * Cancel capture and playback together. The permission sheet can briefly blur
 * the view, so only a hidden or ended session interrupts the conversation.
 */
export function watchXRVoiceSession(
  session: EventTarget & { readonly visibilityState: string },
  cancel: () => void,
  stopSpeaking?: () => void
): () => void {
  let finished = false
  const interrupt = () => {
    cancel()
    stopSpeaking?.()
  }
  const onVisibility = () => {
    if (session.visibilityState === 'hidden') interrupt()
  }
  const detach = () => {
    session.removeEventListener('visibilitychange', onVisibility)
    session.removeEventListener('end', onEnd)
  }
  const onEnd = () => {
    finished = true
    detach()
    interrupt()
  }
  session.addEventListener('visibilitychange', onVisibility)
  session.addEventListener('end', onEnd)
  onVisibility()
  return () => {
    detach()
    if (!finished) cancel()
  }
}
