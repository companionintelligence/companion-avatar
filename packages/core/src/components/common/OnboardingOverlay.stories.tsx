import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'

import { OnboardingOverlay } from './OnboardingOverlay'

const meta = {
  title: 'Common/OnboardingOverlay',
  component: OnboardingOverlay,
  parameters: { layout: 'fullscreen' },
  args: { isOpen: true, onContinue: fn() }
} satisfies Meta<typeof OnboardingOverlay>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}

/** The card ends with one neutral button, which only closes it. */
export const ContinueCloses: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole('button', { name: 'Continue' }))
    await expect(args.onContinue).toHaveBeenCalledTimes(1)
    await expect(canvas.queryByRole('button', { name: 'Enable Mic' })).toBeNull()
    await expect(canvas.queryByRole('button', { name: 'Skip' })).toBeNull()
  }
}

/** In demo mode the card says what the demo is, and offers no check. */
export const Demo: Story = {
  args: { llmProvider: 'script' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByText(/This is demo mode/)).toBeInTheDocument()
    await expect(canvas.queryByRole('button', { name: 'Check connection' })).toBeNull()
  }
}
