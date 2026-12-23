import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState, type ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'

import { resolveTTSConfig, writeTTSLocalOverrides } from '../../config/appConfigService'
import { CAST } from '../../services/characters'
import { defaultTTSConfig, type TTSConfig, type TTSConfigOverrides } from '../../services/tts/ttsConfig'
import { VoicePicker } from './VoicePicker'

const june = CAST.find(({ id }) => id === 'june')
const device = (name: string, lang: string, localService = true) =>
  ({ name, lang, voiceURI: 'voice:' + name, localService }) as SpeechSynthesisVoice

/** The picker with the settings it changes, as the settings panel has them. */
function open(settings: Partial<TTSConfig>, props: Partial<ComponentProps<typeof VoicePicker>> = {}) {
  const onChange = vi.fn<(patch: TTSConfigOverrides) => void>()
  function Panel() {
    const [now, set] = useState<TTSConfig>({ ...defaultTTSConfig, ...settings })
    return (
      <VoicePicker
        settings={now}
        onChange={(patch) => {
          onChange(patch)
          set({ ...now, ...patch, pocketTts: { ...now.pocketTts!, ...patch.pocketTts } })
        }}
        character={june}
        deviceVoices={[device('Anna', 'de-DE'), device('Daniel', 'en_GB'), device('Samantha', 'en-US')]}
        piperVoices={['de_DE-thorsten-high', 'en_GB-cori-medium', 'en_US-hfc_male-medium']}
        hear={async () => true}
        {...props}
      />
    )
  }
  render(<Panel />)
  return onChange
}

const voices = () => screen.getByRole<HTMLSelectElement>('combobox', { name: 'Voice' })
const names = (list: ParentNode = voices()) => [...list.querySelectorAll('option')].map(({ text }) => text)

describe('the list of voices', () => {
  it.each(['browser', 'local', 'headtts', 'pocket'] as const)(
    'starts with the character’s own voice (%s)',
    (mode) => {
      open({ mode })
      expect(names()[0]).toBe('Automatic: June’s voice')
      expect(voices().value).toBe('')
    }
  )

  it('leaves the voice of an avatar outside the cast to the engine', () => {
    open({ mode: 'browser' }, { character: undefined })
    expect(names()[0]).toBe('Automatic: this device’s usual voice')
  })

  it('has the voices of the device, English first, by name and language', () => {
    open({ mode: 'browser' })
    const [english, others] = voices().querySelectorAll('optgroup')
    expect(english.label).toBe('English')
    expect(names(english)).toEqual(['Daniel, British English', 'Samantha, American English'])
    expect(names(others)).toEqual(['Anna, German (Germany)'])
  })

  it('marks the voices a browser has from a server, and says what that means', () => {
    const google = device('Google UK English Female', 'en-GB', false)
    open({ mode: 'browser' }, { deviceVoices: [device('Samantha', 'en-US'), google] })
    expect(names()).toContain('Google UK English Female, British English, online')
    expect(screen.getByRole('combobox', { name: 'Kind of voice' })).toHaveAccessibleDescription(
      /Those marked “online” send the words to a server\./
    )
  })

  it('has the voices to download by name, and says when their quality is not the usual one', () => {
    open({ mode: 'local' })
    expect(names()).toEqual([
      'Automatic: June’s voice',
      'Cori, British English',
      'Hfc male, American English',
      'Thorsten, German (Germany), high quality'
    ])
  })

  it('has Kokoro’s voices by name, accent and gender, and saves the one that is chosen', async () => {
    const onChange = open({ mode: 'headtts' })
    await userEvent.selectOptions(voices(), 'George (British man)')
    expect(onChange).toHaveBeenLastCalledWith({ mode: 'headtts', voice: 'bm_george' })
    await userEvent.selectOptions(voices(), 'Automatic: June’s voice')
    expect(onChange).toHaveBeenLastCalledWith({ voice: '' })
  })

  it('stays with the voice of the device that was chosen, whatever a server is set up for later', async () => {
    localStorage.clear()
    const onChange = open({ mode: 'browser' })
    onChange.mockImplementation(writeTTSLocalOverrides)
    await userEvent.selectOptions(voices(), 'Daniel, British English')
    expect(resolveTTSConfig({ tts: { mode: 'headtts' } })).toMatchObject({ mode: 'browser', voice: 'voice:Daniel' })

    await userEvent.selectOptions(voices(), 'Automatic: June’s voice')
    expect(resolveTTSConfig().voice).toBe('')
    localStorage.clear()
  })

  it('saves a voice of Pocket TTS where that server’s settings are, and says where it is looked for', async () => {
    const onChange = open({ mode: 'pocket', pocketTts: { serverUrl: 'http://localhost:8000', voice: '' } })
    expect(screen.getByRole('combobox', { name: 'Kind of voice' })).toHaveAccessibleDescription(
      /http:\/\/localhost:8000/
    )
    await userEvent.selectOptions(voices(), 'Cosette (woman)')
    expect(onChange).toHaveBeenLastCalledWith({ pocketTts: { voice: 'cosette' } })
  })

  it('keeps a saved voice that it does not know', () => {
    open({ mode: 'headtts', voice: 'af_sky' })
    expect(voices().value).toBe('af_sky')
    expect(names()).toContain('af_sky')
  })

  it('says so when the device has the chosen voice no longer, once its voices are known', async () => {
    open({ mode: 'browser', voice: 'voice:Serena' })
    expect(voices().value).toBe('voice:Serena')
    expect(screen.getByText(/^This device does not have that voice/)).toBeInTheDocument()
    await userEvent.selectOptions(voices(), 'Daniel, British English')
    expect(screen.queryByText(/^This device does not have that voice/)).toBeNull()

    cleanup()
    open({ mode: 'browser', voice: 'voice:Serena' }, { deviceVoices: [] })
    expect(screen.queryByText(/^This device does not have that voice/)).toBeNull()
  })

  it('takes any name for a speech server, and suggests the usual ones', async () => {
    const onChange = open({ mode: 'remote' })
    const name = screen.getByRole<HTMLInputElement>('combobox', { name: 'Voice' })
    expect(name.placeholder).toBe('Automatic: the server’s own voice')
    expect([...name.list!.options].map(({ value }) => value)).toContain('coral')
    await userEvent.type(name, 'my-voice')
    expect(onChange).toHaveBeenLastCalledWith({ mode: 'remote', voice: 'my-voice' })
  })
})

describe('another kind of voice', () => {
  it('starts with its automatic voice, because no two kinds share a name', async () => {
    const onChange = open({ mode: 'browser', voice: 'voice:Daniel' })
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: 'Kind of voice' }),
      'Voices to download'
    )
    expect(onChange).toHaveBeenCalledWith({ mode: 'local', voice: '' })
    expect(voices().value).toBe('')
    expect(screen.getByText(/downloaded the first time it speaks, about 60 MB/)).toBeInTheDocument()
  })
})

describe('Hear it', () => {
  const hearIt = () => userEvent.click(screen.getByRole('button', { name: 'Hear it' }))

  it('has nothing to add when the voice is heard', async () => {
    const hear = vi.fn(async () => true)
    open({ mode: 'browser' }, { hear })
    await hearIt()
    expect(hear).toHaveBeenCalledTimes(1)
    expect(document.querySelector('[aria-live]')).toBeEmptyDOMElement()
  })

  it('asks for a moment, and says why nothing was heard until something changes', async () => {
    let answer = (_heard: boolean) => {}
    open({ mode: 'headtts' }, { hear: () => new Promise((resolve) => (answer = resolve)) })
    await hearIt()
    expect(screen.getByText('One moment…')).toBeInTheDocument()

    await act(async () => answer(false))
    expect(screen.getByText('The HeadTTS server did not answer.')).toBeInTheDocument()
    await userEvent.selectOptions(voices(), 'Emma (British woman)')
    expect(document.querySelector('[aria-live]')).toBeEmptyDOMElement()
  })

  it('says nothing of a try that is no longer the last', async () => {
    const answers: ((heard: boolean) => void)[] = []
    open({ mode: 'headtts' }, { hear: () => new Promise((resolve) => answers.push(resolve)) })
    await hearIt()
    await hearIt()
    await act(async () => answers[0](false))
    expect(screen.getByText('One moment…')).toBeInTheDocument()
    await act(async () => answers[1](true))
    expect(document.querySelector('[aria-live]')).toBeEmptyDOMElement()
  })
})

describe('the speed', () => {
  it('goes from slow to fast in words, and is normal to start with', () => {
    const onChange = open({ mode: 'browser' })
    const speed = screen.getByRole('slider', { name: 'Speed' })
    expect(speed).toHaveAttribute('aria-valuetext', 'Normal')
    fireEvent.change(speed, { target: { value: '120' } })
    expect(onChange).toHaveBeenCalledWith({ speed: 1.2 })
    expect(speed).toHaveAttribute('aria-valuetext', '120% of normal')
  })
})

describe('when a list is empty', () => {
  it('says so', () => {
    open({ mode: 'browser' }, { deviceVoices: [] })
    expect(names()).toEqual(['Automatic: June’s voice'])
    expect(within(document.body).getByText('This browser lists no voices of the device.')).toBeInTheDocument()
  })
})
