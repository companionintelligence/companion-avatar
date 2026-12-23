import { Volume2 } from 'lucide-react'
import { useRef, useState } from 'react'

import type { Character } from '../../services/characters'
import {
  MOBILE_STORE_BUILD,
  type TTSConfig,
  type TTSConfigOverrides,
  type TTSMode
} from '../../services/tts/ttsConfig'
import {
  deviceVoiceChoice,
  kokoroVoices,
  piperVoice,
  pocketVoices,
  serverVoices,
  type VoiceChoice
} from '../../services/tts/voiceNames'

interface VoicePickerProps {
  settings: TTSConfig
  onChange: (patch: TTSConfigOverrides) => void
  /** Who is on screen, if they are one of the cast. "Automatic" is then their voice. */
  character: Character | undefined
  /** What this device has, and what it can download. Both lists are empty until they are known. */
  deviceVoices: readonly SpeechSynthesisVoice[]
  piperVoices: readonly string[]
  /** Speaks a sentence with the settings as they are. False when there was nothing to hear. */
  hear: () => Promise<boolean>
  isXR?: boolean
}

type Kind = Exclude<TTSMode, 'synthetic'>

/** What each kind of voice is called, what it needs, whose voice is automatic, and why nothing may be heard. */
const kinds: Record<Kind, { label: string; needs: string; usual: string; silent: string }> = {
  browser: {
    label: 'Voices of this device',
    needs: 'They came with the device or its browser, so there is nothing to set up.',
    usual: 'this device’s usual voice',
    silent: 'This device said nothing. It may have no voice installed.'
  },
  local: {
    label: 'Voices to download',
    needs: 'Made on this device. A voice is downloaded the first time it speaks, about 60 MB.',
    usual: 'the usual voice',
    silent: 'The voice did not load. The first time it needs a connection.'
  },
  remote: {
    label: 'A speech server',
    needs: 'Needs a proxy with a speech server behind it.',
    usual: 'the server’s own voice',
    silent: 'The speech server did not answer, or it does not know this voice.'
  },
  headtts: {
    label: 'HeadTTS, with Kokoro’s voices',
    needs: 'Needs a proxy with a HeadTTS server behind it. The lips follow every sound it makes.',
    usual: 'the server’s own voice',
    silent: 'The HeadTTS server did not answer.'
  },
  pocket: {
    label: 'Pocket TTS',
    needs: 'Needs a Pocket TTS server.',
    usual: 'the usual voice',
    silent: 'The Pocket TTS server did not answer.'
  }
}
// A store build has no voices to download: they come with code that a store does not let in later.
const offered = (Object.keys(kinds) as Kind[]).filter((kind) => kind !== 'local' || !MOBILE_STORE_BUILD)

/** The voices of a list. English comes first, because the avatars speak it unless a model is asked for another. */
function Options({ voices }: { voices: readonly VoiceChoice[] }) {
  const option = ({ value, label }: VoiceChoice) => (
    <option key={value} value={value}>
      {label}
    </option>
  )
  const english = voices.filter(({ foreign }) => !foreign)
  const others = voices.filter(({ foreign }) => foreign)
  if (!others.length) return english.map(option)
  return (
    <>
      {english.length > 0 && <optgroup label="English">{english.map(option)}</optgroup>}
      <optgroup label="Other languages">{others.map(option)}</optgroup>
    </>
  )
}

/** Which voice the avatar speaks with, how fast, and a button to hear it. */
export function VoicePicker({
  settings,
  onChange,
  character,
  deviceVoices,
  piperVoices,
  hear,
  isXR
}: VoicePickerProps) {
  const [heard, setHeard] = useState<'waiting' | 'silent'>()
  // Only the last sentence asked for has anything to say about how it went.
  const tries = useRef(0)
  const kind = offered.find((each) => each === settings.mode) ?? 'browser'
  const { needs, usual, silent } = kinds[kind]
  const percent = Math.round(settings.speed * 100)
  const voice = (kind === 'pocket' ? settings.pocketTts?.voice : settings.voice) ?? ''
  const automatic = `Automatic: ${character && kind !== 'remote' ? `${character.name}’s voice` : usual}`

  const change = (patch: TTSConfigOverrides) => {
    tries.current++
    setHeard(undefined)
    onChange(patch)
  }
  const choose = (next: string) => {
    if (kind === 'pocket') change({ pocketTts: { voice: next } })
    // Only its own kind of voice knows a name, so the two are saved together, whatever is set up on a server later.
    else change(next ? { mode: kind, voice: next } : { voice: '' })
  }
  const tryVoice = async () => {
    const mine = ++tries.current
    setHeard('waiting')
    const spoken = await hear()
    if (mine === tries.current) setHeard(spoken ? undefined : 'silent')
  }

  const voices = {
    browser: deviceVoices.map(deviceVoiceChoice),
    local: piperVoices.map(piperVoice),
    headtts: kokoroVoices,
    pocket: pocketVoices,
    remote: []
  }[kind]
  const unlisted = voice && !voices.some(({ value }) => value === voice)

  return (
    <div className="voice-picker" style={{ fontSize: isXR ? '1rem' : '0.9rem' }}>
      <label htmlFor="settings-tts-mode">Kind of voice</label>
      <select
        id="settings-tts-mode"
        value={kind}
        aria-describedby="settings-tts-needs"
        onChange={({ target }) => change({ mode: target.value as TTSMode, voice: '' })}
      >
        {offered.map((each) => (
          <option key={each} value={each}>
            {kinds[each].label}
          </option>
        ))}
      </select>
      <p id="settings-tts-needs">
        {needs}
        {kind === 'pocket' && ` This app looks for it at ${settings.pocketTts?.serverUrl}.`}
        {kind === 'browser' &&
          deviceVoices.some(({ localService }) => !localService) &&
          ' Those marked “online” send the words to a server.'}
      </p>

      <label htmlFor="settings-tts-voice">Voice</label>
      {kind === 'remote' ? (
        <>
          <input
            id="settings-tts-voice"
            type="text"
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            placeholder={automatic}
            list="settings-tts-server-voices"
            aria-describedby="settings-tts-names"
            value={voice}
            onChange={({ target }) => choose(target.value)}
          />
          <datalist id="settings-tts-server-voices">
            {serverVoices.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <p id="settings-tts-names">
            Only the server knows its voices, so type a name, such as alloy. Leave it empty for its own voice.
          </p>
        </>
      ) : (
        <select id="settings-tts-voice" value={voice} onChange={({ target }) => choose(target.value)}>
          <option value="">{automatic}</option>
          {unlisted && <option value={voice}>{voice}</option>}
          <Options voices={voices} />
        </select>
      )}
      {kind === 'browser' && !deviceVoices.length && <p>This browser lists no voices of the device.</p>}
      {kind === 'browser' && deviceVoices.length > 0 && unlisted && (
        <p>This device does not have that voice, so another one speaks.</p>
      )}
      {kind === 'local' && !piperVoices.length && <p>The list of voices has not loaded.</p>}

      <label htmlFor="settings-tts-speed">Speed</label>
      <div className="voice-picker-row">
        <span aria-hidden>Slow</span>
        <input
          id="settings-tts-speed"
          type="range"
          min={70}
          max={140}
          step={10}
          value={percent}
          aria-valuetext={percent === 100 ? 'Normal' : `${percent}% of normal`}
          onChange={({ target }) => change({ speed: Number(target.value) / 100 })}
        />
        <span aria-hidden>Fast</span>
      </div>

      <div className="voice-picker-row">
        <button type="button" onClick={() => void tryVoice()}>
          <Volume2 size={16} aria-hidden />
          Hear it
        </button>
        <p aria-live="polite">
          {heard === 'silent' && silent}
          {heard === 'waiting' &&
            (kind === 'local' ? 'One moment. A new voice is downloaded first.' : 'One moment…')}
        </p>
      </div>
    </div>
  )
}
