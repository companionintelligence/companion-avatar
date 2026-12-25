import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, userEvent, within } from 'storybook/test'

import { HelpCard } from './HelpCard'

const meta = {
  title: 'Common/HelpCard',
  component: HelpCard,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone: { name: 'phone', styles: { width: '320px', height: '568px' } },
        phoneOnItsSide: { name: 'phone on its side', styles: { width: '667px', height: '375px' } }
      }
    }
  },
  decorators: [
    (Story) => (
      <div style={{ position: 'fixed', inset: 0 }}>
        <Story />
      </div>
    )
  ]
} satisfies Meta<typeof HelpCard>

export default meta
type Story = StoryObj<typeof meta>

/** Every number can be reached and pressed, however small the page is. */
const allInReach: Story['play'] = async ({ canvasElement }) => {
  const card = within(canvasElement).getByRole('region')
  const box = card.getBoundingClientRect()
  await expect(box.top).toBeGreaterThanOrEqual(0)
  await expect(box.bottom).toBeLessThanOrEqual(window.innerHeight)
  await expect(card.scrollWidth).toBe(card.clientWidth)
  for (const link of within(card).getAllByRole('link')) {
    link.scrollIntoView({ block: 'nearest' })
    const { left, right, top, bottom, height } = link.getBoundingClientRect()
    await expect(height).toBeGreaterThanOrEqual(40)
    await expect(link.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))).toBe(true)
  }
}

/** Somebody has written that they may want to hurt themselves. */
export const Despair: Story = {
  args: { message: { id: '1', text: 'I don’t want to live any more', isUser: true } },
  play: allInReach
}

export const DespairOnAPhone: Story = { ...Despair, globals: { viewport: { value: 'phone' } } }

export const DespairOnAPhoneOnItsSide: Story = {
  ...Despair,
  globals: { viewport: { value: 'phoneOnItsSide' } }
}

export const Emergency: Story = {
  args: { message: { id: '1', text: 'My house is on fire', isUser: true } },
  play: allInReach
}

export const ClosesWhenTold: Story = {
  ...Emergency,
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Close' }))
    await expect(within(canvasElement).queryByRole('region')).toBeNull()
  }
}
