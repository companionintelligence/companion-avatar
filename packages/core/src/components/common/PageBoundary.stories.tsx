import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'

import { PageStopped } from './PageBoundary'

const meta = {
  title: 'Common/PageStopped',
  component: PageStopped,
  parameters: { layout: 'fullscreen' }
} satisfies Meta<typeof PageStopped>

export default meta
type Story = StoryObj<typeof meta>

/** What is left when an error has taken the page away. */
export const Stopped: Story = {
  play: async ({ canvasElement }) => {
    const card = within(within(canvasElement).getByRole('alert'))
    await expect(card.getByText(/the page has stopped/)).toBeVisible()
    await expect(card.getByRole('button', { name: 'Reload' })).toBeVisible()
  }
}
