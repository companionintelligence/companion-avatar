import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'

import { ChatInput } from './ChatInput'

/**
 * ChatInput is a controlled component (its text lives in the parent). The
 * stories host it in a tiny stateful wrapper so typing behaves like it does in
 * the app, while still exercising the real `onSubmit` callback via `fn()`.
 */
const meta = {
  title: 'Chat/ChatInput',
  component: ChatInput,
  parameters: { layout: 'fullscreen' },
  args: {
    message: '',
    onMessageChange: fn(),
    onSubmit: fn(),
    onKeyPress: fn(),
    isRecording: false
  }
} satisfies Meta<typeof ChatInput>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {}

export const WithText: Story = {
  args: { message: 'What is on my calendar tomorrow?' }
}

/** Three lines of a long message are in view, not one. */
export const LongMessage: Story = {
  args: { message: 'What is for supper, is there enough for two more, and are the herbs good for it? '.repeat(3) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('textbox').clientHeight).toBe(96)
  }
}

/** As the app shows it, with the line that says who answers. */
export const WithNotice: Story = {
  args: { notice: 'You are talking to an AI, not a person. It can be wrong.' }
}

export const Recording: Story = {
  args: { isRecording: true, vadDetecting: true }
}

export const SttListening: Story = {
  args: { isRecording: true, sttListening: true, sttTranscript: 'remind me to' }
}

/**
 * Type into the field and press the send button; assert `onSubmit` fired with
 * the typed text. A stateful wrapper feeds `message` back so the controlled
 * textarea updates as the user types.
 */
const StatefulChatInput = (args: React.ComponentProps<typeof ChatInput>) => {
  const [message, setMessage] = useState(args.message)
  return (
    <ChatInput
      {...args}
      message={message}
      onMessageChange={(value) => {
        args.onMessageChange(value)
        setMessage(value)
      }}
    />
  )
}

/**
 * During an utterance, the field shows the live transcript and is read-only. Typing changes
 * neither the text nor the parent's message.
 */
export const IgnoresTypingWhileRecording: Story = {
  args: { isRecording: true, sttListening: true, sttTranscript: 'remind me to' },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    const textarea = canvas.getByRole('textbox')
    await userEvent.type(textarea, 'hello')
    await expect(textarea).toHaveValue('remind me to')
    await expect(args.onMessageChange).not.toHaveBeenCalled()
  }
}

export const ReadyBetweenUtterances: Story = {
  args: { isRecording: true, vadListening: true },
  render: (args) => <StatefulChatInput {...args} />,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.type(canvas.getByPlaceholderText('Mic on · Speak or type'), 'Tape drives')
    await userEvent.click(canvas.getByRole('button', { name: 'Send message' }))
    await expect(args.onSubmit).toHaveBeenCalledWith('Tape drives')
  }
}

export const TypeAndSubmit: Story = {
  // Rendered via a real component rather than calling useState inside `render`,
  // which is not a component and so may not call hooks.
  render: (args) => <StatefulChatInput {...args} />,
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    const textarea = canvas.getByPlaceholderText('Type your message here...')
    await userEvent.type(textarea, 'hello there')
    await userEvent.click(canvas.getByRole('button', { name: 'Send message' }))
    await expect(args.onSubmit).toHaveBeenCalledWith('hello there')
  }
}
