import type { Character } from '../../services/characters'
import { sentencesOf } from '../../services/stage'
import { CUT_OFF, deviceVoice } from '../../services/tts/deviceVoice'
import { recordingOf } from '../../services/tts/recordings'

/** The recordings of a line in a character's own voice, or nothing unless every sentence of it has one. */
export function recordingsOf(speaker: string, line: string): string[] | undefined {
  const urls = sentencesOf(line).map((sentence) => recordingOf(speaker, sentence)?.url)
  return urls.every((url) => url !== undefined) ? urls : undefined
}

/**
 * Plays a character's line without showing them: their recordings where there are some, and a voice of this device
 * like theirs otherwise. `onEnd` is called once, when it is over or could not be played. Returns the way to stop it.
 */
export function playVoice({ id, voice }: Character, line: string, onEnd: () => void): () => void {
  let over = false
  const end = () => {
    if (over) return
    over = true
    onEnd()
  }
  const urls = recordingsOf(id, line)
  if (urls) {
    // One element for all of them: a phone lets a page go on playing only what a tap has started.
    const audio = new Audio()
    const next = () => {
      const url = urls.shift()
      if (!url || over) return end()
      audio.src = url
      audio.play().catch(end)
    }
    audio.onended = next
    audio.onerror = end
    next()
    return () => {
      audio.pause()
      end()
    }
  }
  if (!('speechSynthesis' in window)) {
    end()
    return end
  }
  const spoken = new SpeechSynthesisUtterance(line)
  spoken.lang = voice.accent
  spoken.voice = deviceVoice(speechSynthesis.getVoices(), voice.gender, voice.accent) ?? null
  spoken.onend = spoken.onerror = end
  // The voice before this one may have been cut off just now.
  const start = setTimeout(() => speechSynthesis.speak(spoken), CUT_OFF)
  return () => {
    // Later on, the avatar may be speaking with the same voices.
    if (over) return
    clearTimeout(start)
    speechSynthesis.cancel()
    end()
  }
}
