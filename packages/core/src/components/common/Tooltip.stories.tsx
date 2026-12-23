import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, waitFor, within } from 'storybook/test'

import { Tooltip } from './Tooltip'

const meta = {
  title: 'Common/Tooltip',
  component: Tooltip,
  args: {
    content: 'Connection settings',
    children: <button style={{ padding: '0.5rem 1rem' }}>Point at me</button>
  }
} satisfies Meta<typeof Tooltip>

export default meta
type Story = StoryObj<typeof meta>

export const Top: Story = { args: { position: 'top' } }
export const Right: Story = { args: { position: 'right' } }

/**
 * The keyboard brings up the tip, and moving on puts it away. The story ends with the tip shown, so axe checks that
 * too. A mouse does the same through `:hover`, which a script cannot bring about.
 */
export const ShowsForTheKeyboard: Story = {
  args: { position: 'top' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const trigger = canvas.getByRole('button', { name: 'Point at me' })
    const tip = canvas.getByText('Connection settings')
    await expect(tip).not.toBeVisible()

    trigger.focus()
    await waitFor(() => expect(tip).toBeVisible())
    trigger.blur()
    await waitFor(() => expect(tip).not.toBeVisible())
    trigger.focus()
    await waitFor(() => expect(tip).toBeVisible())
  }
}
