import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, within } from 'storybook/test'

import {
  __resetConsentForTests,
  askConsent,
  SYSTEM_SPEECH_ID,
  type ConsentDestination
} from '../../services/consent/remoteConsent'
import { ConsentSheet } from './ConsentSheet'

const meta = {
  title: 'Common/ConsentSheet',
  component: ConsentSheet,
  parameters: { layout: 'fullscreen' },
  // Each story starts with nothing allowed and leaves no question behind.
  beforeEach: () => {
    __resetConsentForTests()
    return () => __resetConsentForTests()
  }
} satisfies Meta<typeof ConsentSheet>

export default meta
type Story = StoryObj<typeof meta>

const server: ConsentDestination = { id: 'https://box.example', name: 'box.example' }

/** Before the first message goes to a server. The sheet stays open, so axe checks it. */
export const Chat: Story = {
  play: async ({ canvasElement }) => {
    void askConsent(server, 'chat')
    const sheet = await within(canvasElement).findByRole('alertdialog', { name: 'Send your chat to box.example?' })
    await expect(sheet).toHaveTextContent('The earlier messages of this conversation')
  }
}

export const AppleSpeech: Story = {
  play: async ({ canvasElement }) => {
    void askConsent({ id: SYSTEM_SPEECH_ID, name: 'Apple' }, 'audio')
    await within(canvasElement).findByRole('alertdialog', { name: 'Send your voice to Apple?' })
  }
}

export const RefusingCloses: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const answered = askConsent(server, 'chat')
    await userEvent.click(await canvas.findByRole('button', { name: 'Don’t send' }))
    await expect(await answered).toBe(false)
    await expect(canvas.queryByRole('alertdialog')).toBeNull()
  }
}
