import { useEffect } from 'react'

/**
 * Keeps the screen on while `active`. Somebody who is talking does not touch the screen, so a phone would lock itself in the
 * middle of a conversation, and that stops the microphone and the voice.
 *
 * Browsers and the web views of the native shells share this request. The system ends it when the page is hidden, so it is
 * made again when the page comes back. Where it is missing or refused, the screen keeps its own timer.
 */
export const useScreenAwake = (active: boolean) => {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let over = false

    const hold = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const granted = await navigator.wakeLock.request('screen')
        if (over) return void granted.release()
        // The page can come back before the system has ended the request before this one. Only the last is let go of below.
        void lock?.release()
        lock = granted
      } catch {
        // Refused, when the battery is low for one.
      }
    }

    void hold()
    document.addEventListener('visibilitychange', hold)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', hold)
      void lock?.release()
    }
  }, [active])
}
