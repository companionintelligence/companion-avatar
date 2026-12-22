import type { TTSConfig } from '../tts/ttsConfig'
import { DEFAULT_VITS_VOICE } from '../tts/vitsVoice'
import type { Character } from './characters'

/** Voices like the cast's, in the engines that have others. Pocket TTS does not say where its men come from. */
const PIPER = {
  female: { 'en-US': 'en_US-kristin-medium', 'en-GB': 'en_GB-cori-medium' },
  male: { 'en-US': DEFAULT_VITS_VOICE, 'en-GB': 'en_GB-alan-medium' }
}
const POCKET = {
  female: { 'en-US': 'cosette', 'en-GB': 'fantine' },
  male: { 'en-US': 'marius', 'en-GB': 'marius' }
}

/**
 * The voice settings a character speaks with. A voice the person chose always wins, then comes the character's own,
 * then the engine's default. A speech server of another kind chooses for itself: it may know none of these names.
 *
 * `scripted` is whether every word is written in advance. Only then do recordings play: a character whose set phrases
 * were recorded and whose live replies came from the device would speak in two voices.
 */
export function castVoice(
  settings: TTSConfig,
  character: Character | undefined,
  scripted: boolean
): TTSConfig {
  const { mode, pocketTts } = settings
  if (!character || (mode === 'pocket' ? pocketTts?.voice : settings.voice)) return settings
  const { kokoro, gender, accent } = character.voice
  if (mode === 'browser')
    return { ...settings, voice: gender, accent, recordings: scripted ? character.id : undefined }
  if (mode === 'headtts') return { ...settings, kokoro }
  if (mode === 'local') return { ...settings, voice: PIPER[gender][accent] }
  if (mode === 'pocket' && pocketTts)
    return { ...settings, pocketTts: { ...pocketTts, voice: POCKET[gender][accent] } }
  return settings
}
