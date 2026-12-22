import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState, type ComponentProps } from 'react'
import { expect, fn, userEvent, within } from 'storybook/test'

import { CAST } from '../../services/characters'
import { defaultTTSConfig, type TTSConfig } from '../../services/tts/ttsConfig'
import { VoicePicker } from './VoicePicker'

/** The settings hold what is chosen, so the story does too. */
function Settings(args: ComponentProps<typeof VoicePicker>) {
  const [settings, set] = useState(args.settings)
  return (
    <div style={{ width: '26rem', padding: '1rem', background: 'var(--card)' }}>
      <VoicePicker
        {...args}
        settings={settings}
        onChange={(patch) => {
          args.onChange(patch)
          set({ ...settings, ...patch, pocketTts: { ...settings.pocketTts!, ...patch.pocketTts } })
        }}
      />
    </div>
  )
}

const settings = (change: Partial<TTSConfig>): TTSConfig => ({ ...defaultTTSConfig, voice: '', ...change })
const device = (name: string, lang: string, localService = true) =>
  ({ name, lang, voiceURI: name, localService }) as SpeechSynthesisVoice
const cast = (id: string) => CAST.find((character) => character.id === id)

const meta = {
  title: 'Control/VoicePicker',
  component: VoicePicker,
  render: (args) => <Settings {...args} />,
  args: {
    settings: settings({ mode: 'browser' }),
    onChange: fn(),
    character: cast('maya'),
    deviceVoices: [device('Samantha', 'en-US'), device('Daniel', 'en-GB'), device('Amélie', 'fr-CA')],
    piperVoices: ['en_US-kristin-medium', 'en_GB-alan-low', 'nl_NL-mls-medium'],
    hear: fn(async () => true)
  }
} satisfies Meta<typeof VoicePicker>

export default meta
type Story = StoryObj<typeof meta>

/** “Automatic” is the voice of whoever is on screen. */
export const DeviceVoices: Story = {
  play: async ({ canvasElement }) => {
    const voices = within(canvasElement).getByRole('combobox', { name: 'Voice' })
    await expect(voices).toHaveDisplayValue('Automatic: Maya’s voice')
  }
}

/** Some browsers add voices that a server speaks. */
export const OnlineVoices: Story = {
  args: { deviceVoices: [device('Samantha', 'en-US'), device('Google UK English Female', 'en-GB', false)] }
}

export const NoDeviceVoices: Story = { args: { deviceVoices: [], character: undefined } }

export const VoicesToDownload: Story = { args: { settings: settings({ mode: 'local' }) } }

/** Their list comes over the network. */
export const NothingToDownloadYet: Story = {
  args: { settings: settings({ mode: 'local' }), piperVoices: [] }
}

/** Nobody but the server knows its voices, so any name can be typed. */
export const SpeechServer: Story = { args: { settings: settings({ mode: 'remote' }) } }

export const HeadTTS: Story = { args: { settings: settings({ mode: 'headtts' }) } }

export const PocketTTS: Story = { args: { settings: settings({ mode: 'pocket' }), character: cast('june') } }

export const ChosenAndFaster: Story = {
  args: { settings: settings({ mode: 'headtts', voice: 'bm_george', speed: 1.2 }) }
}

/** The answer to “Hear it” when a server is not there. */
export const NothingHeard: Story = {
  args: { settings: settings({ mode: 'headtts' }), hear: fn(async () => false) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Hear it' }))
    await expect(await canvas.findByText('The HeadTTS server did not answer.')).toBeVisible()
  }
}

/** While the first words of a new voice are on their way. */
export const Waiting: Story = {
  args: { settings: settings({ mode: 'local' }), hear: fn(() => new Promise<boolean>(() => {})) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Hear it' }))
    await expect(canvas.getByText('One moment. A new voice is downloaded first.')).toBeVisible()
  }
}

export const InAHeadset: Story = { args: { isXR: true } }
