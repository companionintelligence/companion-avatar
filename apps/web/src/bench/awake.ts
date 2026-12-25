/**
 * Keeps the screen on, and tells whether it does. Safari allows it only after a touch, and every browser takes it back when the
 * page goes out of view, so it is asked for again at every touch and return. Returns a function that lets the screen sleep.
 */
export const keepAwake = (onChange: (awake: boolean) => void): (() => void) => {
  let lock: WakeLockSentinel | null = null
  let asking = false
  let wanted = true
  const ask = async () => {
    if (!wanted || asking || document.hidden || (lock && !lock.released)) return
    asking = true
    try {
      lock = await navigator.wakeLock.request('screen')
      lock.addEventListener('release', () => {
        if (wanted) onChange(false)
      })
      if (wanted) onChange(true)
      else void lock.release()
    } catch {
      // Not before a touch, or not on a page without https
    }
    asking = false
  }
  void ask()
  document.addEventListener('pointerup', ask)
  document.addEventListener('visibilitychange', ask)
  return () => {
    wanted = false
    void lock?.release()
  }
}
