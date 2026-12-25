import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, within } from 'storybook/test'

import { SafetyState } from '../../services/safety/aiNotice'
import { SafetySheet } from './SafetySheet'

const meta = {
  title: 'Common/SafetySheet',
  component: SafetySheet,
  parameters: {
    layout: 'fullscreen',
    viewport: { options: { phone: { name: 'phone', styles: { width: '320px', height: '568px' } } } }
  },
  args: { characterName: 'Maya', scripted: false },
  beforeEach: () => {
    SafetyState.set({ open: true })
    return () => SafetyState.set({ open: false })
  },
  play: async ({ canvasElement }) => {
    const card = await within(canvasElement).findByRole('dialog', { name: 'Maya is not a person' })
    await expect(card.scrollWidth).toBe(card.clientWidth)
    await expect(card.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight)
  }
} satisfies Meta<typeof SafetySheet>

export default meta
type Story = StoryObj<typeof meta>

/** A model is connected. The card stays open, so axe checks it. */
export const Generated: Story = {}

export const Scripted: Story = { args: { scripted: true } }

export const OnAPhone: Story = { globals: { viewport: { value: 'phone' } } }
