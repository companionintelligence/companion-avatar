import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'

import { MicrophoneNotice } from './MicrophoneNotice'

const meta = {
  title: 'Common/MicrophoneNotice',
  component: MicrophoneNotice,
  parameters: { layout: 'fullscreen' },
  args: { problem: 'denied', onDismiss: fn() }
} satisfies Meta<typeof MicrophoneNotice>

export default meta
type Story = StoryObj<typeof meta>

/** Refused: it says where to allow it, and that typing still works. */
export const Denied: Story = {
  play: async ({ canvasElement }) => {
    const notice = within(canvasElement).getByRole('alert')
    await expect(notice).toHaveTextContent('The microphone is blocked')
    await expect(notice).toHaveTextContent('type instead')
  }
}

export const SpeechRecognitionDenied: Story = {
  args: { problem: 'speech-denied' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('alert')).toHaveTextContent('Speech recognition isn’t allowed')
  }
}

/** The browser has a recognizer, and the service behind it does not answer. */
export const SpeechRecognitionDown: Story = {
  args: { problem: 'speech-down' },
  play: async ({ canvasElement }) => {
    const notice = within(canvasElement).getByRole('alert')
    await expect(notice).toHaveTextContent('can’t reach its speech recognition service')
    await expect(notice).toHaveTextContent('type instead')
  }
}

export const DismissFires: Story = {
  args: { problem: 'failed' },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'OK' }))
    await expect(args.onDismiss).toHaveBeenCalledTimes(1)
  }
}
