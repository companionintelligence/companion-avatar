import type { TTSConfig } from '../tts/ttsConfig'
import type { Character } from './characters'

/**
 * The voice settings a character speaks with. A voice the person chose always wins, then comes the character's own,
 * then the engine's default.
 *
 * `scripted` is whether every word is written in advance. Only then do recordings play: a character whose set phrases
 * were recorded and whose live replies came from the device would speak in two voices.
 */
export function castVoice(
  settings: TTSConfig,
  character: Character | undefined,
  scripted: boolean
): TTSConfig {
  if (!character || settings.voice || settings.mode !== 'browser') return settings
  return { ...settings, voice: character.voice.gender, recordings: scripted ? character.id : undefined }
}
