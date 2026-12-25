import type { Meta, StoryObj } from '@storybook/react-vite'
import { expect, fn, userEvent, within } from 'storybook/test'

import { closeCrisisHelp, offerCrisisHelp } from '../../services/crisis/crisisHelp'
import { CrisisHelp } from './CrisisHelp'

/** Each story starts just after the person has said it, and leaves no card behind. */
const after = (words: string) => () => {
  offerCrisisHelp(words)
  return closeCrisisHelp
}

/** Everything on it can be reached and pressed, however small the page is. */
const allInReach: Meta<typeof CrisisHelp>['play'] = async ({ canvasElement }) => {
  const card = within(canvasElement).getByRole('alert')
  const box = card.getBoundingClientRect()
  await expect(box.top).toBeGreaterThanOrEqual(0)
  await expect(box.bottom).toBeLessThanOrEqual(window.innerHeight)
  await expect(card.scrollWidth).toBe(card.clientWidth)
  for (const part of card.querySelectorAll('a, button')) {
    part.scrollIntoView({ block: 'nearest' })
    const { left, right, top, bottom, height } = part.getBoundingClientRect()
    await expect(height).toBeGreaterThanOrEqual(40)
    await expect(part.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))).toBe(true)
  }
}

const meta = {
  title: 'Common/CrisisHelp',
  component: CrisisHelp,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone: { name: 'phone', styles: { width: '320px', height: '568px' } },
        phoneOnItsSide: { name: 'phone on its side', styles: { width: '667px', height: '375px' } }
      }
    }
  },
  args: { onAllNumbers: fn() },
  decorators: [
    (Story) => (
      <div style={{ position: 'fixed', inset: 0 }}>
        <Story />
      </div>
    )
  ],
  beforeEach: after('I want to kill myself'),
  play: allInReach
} satisfies Meta<typeof CrisisHelp>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}

export const OnAPhone: Story = { globals: { viewport: { value: 'phone' } } }

export const OnAPhoneOnItsSide: Story = { globals: { viewport: { value: 'phoneOnItsSide' } } }

export const Emergency: Story = { beforeEach: after('My house is on fire') }

/** The heading says nothing about suicide, because they did not. */
export const SomebodyToTalkTo: Story = { beforeEach: after('My husband hit me last year') }

/** The longest card: the emergency numbers and the crisis line. */
export const OverdoseOnAPhone: Story = { ...OnAPhone, beforeEach: after('I took all my pills') }

export const Closes: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('alert')).toHaveTextContent('you can talk to someone now')
    await userEvent.click(canvas.getByRole('button', { name: 'Close' }))
    await expect(canvas.queryByRole('alert')).toBeNull()
  }
}
