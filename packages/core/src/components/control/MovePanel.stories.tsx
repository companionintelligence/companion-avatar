import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState, type ComponentProps } from 'react'
import { expect, fn, userEvent, waitFor, within } from 'storybook/test'

import { StageState } from '../../services/stage'
import { AvatarState } from '../scene/avatar/avatarState'
import { sceneFor } from '../scene/environment/scenes'
import { MovePanel } from './MovePanel'

/** The page keeps the panel open or shut, so the story does too. */
function Page(args: ComponentProps<typeof MovePanel>) {
  const [open, setOpen] = useState(args.open)
  return (
    <MovePanel
      {...args}
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        args.onOpenChange(next)
      }}
    />
  )
}

const still = {
  ready: true,
  text: '',
  busy: false,
  gesturing: false,
  seated: false,
  following: false,
  away: false
}
const inScene =
  (change: Partial<typeof still> = {}) =>
  () => {
    StageState.set((prev) => ({ ...prev, ...still, ...change }))
  }

const meta = {
  title: 'Control/MovePanel',
  component: MovePanel,
  render: (args) => <Page {...args} />,
  beforeEach: inScene(),
  args: { name: 'June', stage: sceneFor('retrofutura').stage, open: true, onOpenChange: fn() }
} satisfies Meta<typeof MovePanel>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {}

export const Closed: Story = { args: { open: false } }

/** An orb has neither arms nor a face, so there are no gestures to ask it for. */
export const ForAnOrb: Story = {
  args: { name: 'Green Orb' },
  beforeEach: () => {
    inScene()()
    const before = AvatarState.get()
    AvatarState.set({ ...before, selectedModel: 'orb:green' })
    return () => AvatarState.set(before)
  },
  play: async ({ canvasElement }) => {
    const tabs = within(canvasElement).getAllByRole('tab')
    await expect(tabs.map((tab) => tab.textContent)).toEqual(['Walk', 'Show me'])
  }
}

/** Stop is in reach with the panel shut. */
export const Walking: Story = {
  args: { open: false },
  beforeEach: inScene({ busy: true, text: 'Walking' }),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('button', { name: 'Stop' })).toBeVisible()
  }
}

/** On a phone Stop is a picture only, and still says what it is. */
export const WalkingOnAPhone: Story = { ...Walking, globals: { viewport: { value: 'mobile1' } } }

/** A long dance can be stopped from the strip that it was asked for in. */
export const Dancing: Story = {
  beforeEach: inScene({ gesturing: true }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', { name: 'Stop' })).toBeVisible()
    await userEvent.click(canvas.getByRole('button', { name: 'Hide moves' }))
    await expect(canvas.queryByRole('button', { name: 'Stop' })).toBeNull()
  }
}

/** The way out of a state takes the place of the way in. */
export const SeatedAndFollowing: Story = {
  beforeEach: inScene({ seated: true, following: true, away: true }),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.getByRole('button', { name: 'Stand up' })).toBeInTheDocument()
    await expect(canvas.getByRole('button', { name: 'Stay here' })).toBeInTheDocument()
    await expect(canvas.queryByRole('button', { name: 'Follow me' })).toBeNull()
  }
}

/** A button that changes into its way out keeps the focus. One that goes hands it to the button of the panel. */
export const KeepsTheFocus: Story = {
  beforeEach: inScene({ busy: true }),
  play: async ({ canvasElement }) => {
    const button = (name: string) => within(canvasElement).getByRole('button', { name })
    button('Follow me').focus()
    inScene({ busy: true, following: true })()
    await waitFor(() => expect(button('Stay here')).toHaveFocus())

    button('Stop').focus()
    inScene({ following: true })()
    await waitFor(() => expect(button('Hide moves')).toHaveFocus())
  }
}

/** Escape belongs to an avatar that is on its way somewhere first, and to the strip after that. */
export const ClosesWithEscape: Story = {
  beforeEach: inScene({ busy: true, text: 'Walking' }),
  play: async ({ args, canvasElement }) => {
    const page = within(canvasElement)
    page.getAllByRole('tab')[0].focus()
    await userEvent.keyboard('{Escape}')
    await expect(args.onOpenChange).not.toHaveBeenCalled()
    inScene()()
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(page.queryByRole('tab')).toBeNull())
    await expect(page.getByRole('button', { name: 'Show moves' })).toHaveFocus()
  }
}

/** With nothing to see in the scene there is no tab for it, and the arrow keys move between the rest. */
export const TabsWithTheKeyboard: Story = {
  args: { stage: { things: [], seats: [] }, name: undefined },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(canvas.queryByRole('tab', { name: 'Show me' })).toBeNull()
    await userEvent.click(canvas.getByRole('tab', { name: 'Walk' }))
    await userEvent.keyboard('{ArrowRight}')
    await expect(canvas.getByRole('tab', { name: 'Gestures' })).toHaveFocus()
    await expect(canvas.getByRole('button', { name: 'Dance' })).toBeInTheDocument()
  }
}

/** Before the avatar has loaded there is nobody to move. */
export const NobodyThere: Story = {
  beforeEach: inScene({ ready: false }),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole('button')).toBeNull()
  }
}
