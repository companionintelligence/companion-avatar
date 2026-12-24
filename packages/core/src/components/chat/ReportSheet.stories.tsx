import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'

import { ReportSheet } from './ReportSheet'

const meta = {
  title: 'Chat/ReportSheet',
  component: ReportSheet,
  parameters: { layout: 'fullscreen' },
  args: {
    reply: 'Here is the full rundown: your standup is confirmed and the design review moved to the afternoon.',
    destination: { url: 'https://box.example/api/report', host: 'box.example' },
    onHide: fn(),
    onClose: fn(),
    send: fn(async () => {})
  }
} satisfies Meta<typeof ReportSheet>

export default meta
type Story = StoryObj<typeof meta>

export const WithServer: Story = {}

/** With no server the sheet says so before the person confirms, and still links the developer. */
export const WithoutServer: Story = {
  args: { destination: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('dialog')).toHaveTextContent('No server is set up')
    await expect(canvas.getByRole('link', { name: 'ci.computer/support' })).toHaveAttribute(
      'href',
      'https://ci.computer/support'
    )
  }
}

/**
 * An Android phone held sideways leaves 166 rows beside the keyboard for the note. The title and the buttons alone take
 * those, so all of the card scrolls: the note can be read as it is written, and the buttons can be pressed.
 */
export const KeyboardUpLandscape: Story = {
  parameters: {
    viewport: { options: { low: { name: '667px x 166px', styles: { width: '667px', height: '166px' } } } }
  },
  globals: { viewport: { value: 'low' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    // `scrollIntoView` would also move a card that no finger can.
    await expect(getComputedStyle(canvasElement.querySelector('.sheet')!).overflowY).toBe('auto')
    const buttons = ['Cancel', 'Send report'].map((name) => canvas.getByRole('button', { name }))
    for (const part of [canvas.getByRole('textbox'), ...buttons]) {
      part.scrollIntoView({ block: 'center' })
      const { left, top, width, height } = part.getBoundingClientRect()
      await expect(document.elementFromPoint(left + width / 2, top + height / 2)).toBe(part)
    }
  }
}

export const Sends: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('radio', { name: 'Harmful or dangerous' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Send report' }))
    await expect(args.onHide).toHaveBeenCalledTimes(1)
    await expect(await canvas.findByRole('status')).toHaveTextContent('Report sent to box.example')
  }
}
