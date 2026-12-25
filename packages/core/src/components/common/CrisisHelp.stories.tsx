import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, within } from 'storybook/test'

import { closeCrisisHelp, offerCrisisHelp } from '../../services/crisis/crisisHelp'
import { CrisisHelp } from './CrisisHelp'

const meta = {
  title: 'Common/CrisisHelp',
  component: CrisisHelp,
  parameters: { layout: 'fullscreen' },
  // Each story starts just after the person has said it, and leaves no card behind.
  beforeEach: () => {
    offerCrisisHelp('I want to kill myself')
    return closeCrisisHelp
  }
} satisfies Meta<typeof CrisisHelp>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}

export const Closes: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('alert')).toHaveTextContent('you can talk to someone now')
    await userEvent.click(canvas.getByRole('button', { name: 'Close' }))
    await expect(canvas.queryByRole('alert')).toBeNull()
  }
}
