import { useSimpleStore } from '@hexafield/simple-store/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AppConfigState } from '../../../app/appConfig'
import { STTSettingsState } from '../../../config/settingsStore'
import { useVoiceBlocked } from '../../../services/consent/remoteConsent'
import type { JuneTalk } from '../../../services/stt/useJuneTalk'

/** What the panel's talk button says and does. */
export interface Voice {
  label: string
  /** Whether the microphone is on. */
  live: boolean
  error?: string
  toggle: () => void
  /** The visitor has left, or has taken the headset off. */
  cancel: () => void
  stopSpeaking?: () => void
}

const listen = (microphone: boolean) => AppConfigState.set((now) => ({ ...now, microphone }))
const recognizes = () => 'SpeechRecognition' in window || 'webkitSpeechRecognition' in window

/**
 * Talking from inside a headset. A guide with a `talk` of its own takes one question at a time. Everybody
 * else hears through the page's microphone, which goes off with the session if it was turned on in it.
 * Undefined where nothing could hear, or where the visitor has yet to allow it, which only the page can ask.
 */
export function useVoice(name?: string, talk?: JuneTalk): Voice | undefined {
  const [{ microphone }] = useSimpleStore(AppConfigState)
  const [{ remote }] = useSimpleStore(STTSettingsState)
  const blocked = useVoiceBlocked(remote)
  const [error, setError] = useState<string>()
  /** Whether it is on because of a press here. */
  const ours = useRef(false)

  useEffect(() => {
    if (microphone || !ours.current) return
    // The page has turned it off again. What it has to ask or to explain cannot be read in a headset.
    ours.current = false
    setError('The microphone could not be turned on. Try it on the page.')
  }, [microphone])

  const cancel = useCallback(() => {
    const on = ours.current
    ours.current = false
    if (on) listen(false)
  }, [])
  const toggle = () => {
    setError(undefined)
    ours.current = !microphone
    listen(!microphone)
  }

  if (talk) return { ...talk, live: talk.stage === 'recording' }
  if (blocked || !(remote || recognizes())) return undefined
  const label = microphone ? 'Stop listening' : name ? `Talk to ${name}` : 'Talk'
  return { label, live: microphone, error, toggle, cancel }
}
