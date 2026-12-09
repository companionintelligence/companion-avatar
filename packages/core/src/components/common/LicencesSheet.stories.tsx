import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'

import { LicencesSheet } from './LicencesSheet'

const meta = {
  title: 'Common/LicencesSheet',
  component: LicencesSheet,
  parameters: { layout: 'fullscreen' },
  args: {
    onClose: fn(),
    // The apps read their own files; a story has none, so its document is held in the address.
    documents: [{ title: 'App licence', url: `data:text/plain,${encodeURIComponent('PolyForm Noncommercial License 1.0.0')}` }]
  }
} satisfies Meta<typeof LicencesSheet>

export default meta
type Story = StoryObj<typeof meta>

export const List: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'App licence' })).toBeVisible()
  }
}

export const Document: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'App licence' }))
    await expect(await canvas.findByText('PolyForm Noncommercial License 1.0.0')).toBeVisible()
  }
}
