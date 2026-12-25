import type { Meta, StoryObj } from '@storybook/react-vite'
import { useState, type ComponentProps } from 'react'
import { expect, fn, userEvent, within } from 'storybook/test'

import { CAST } from '../../services/characters'
import { CC0_AVATAR_SOURCES } from '../scene/avatar/cc0Avatars'
import { AvatarPicker } from './AvatarPicker'

/** The settings put a choice on screen at once, so the story does too. */
function Settings(args: ComponentProps<typeof AvatarPicker>) {
  const [current, setCurrent] = useState(args.current)
  return (
    <div style={{ width: '21rem', padding: '1rem', background: 'var(--card)' }}>
      <AvatarPicker
        {...args}
        current={current}
        onChoose={(source) => {
          args.onChoose(source)
          setCurrent(source)
        }}
      />
    </div>
  )
}

const person = (id: string) => CAST.find((character) => character.id === id)!.source

const meta = {
  title: 'Control/AvatarPicker',
  component: AvatarPicker,
  render: (args) => <Settings {...args} />,
  args: { current: person('ruby'), onChoose: fn() }
} satisfies Meta<typeof AvatarPicker>

export default meta
type Story = StoryObj<typeof meta>

export const OneOfTheCast: Story = {}

/** Their other clothes are beside them, and the big picture changes with a choice. */
export const OtherClothes: Story = {
  args: { current: person('companion') },
  play: async ({ canvasElement }) => {
    const clothes = within(within(canvasElement).getByRole('radiogroup', { name: 'Clothes' }))
    await userEvent.click(clothes.getByRole('radio', { name: 'Violet hoodie' }))
    await expect(clothes.getByRole('radio', { name: 'Violet hoodie' })).toBeChecked()
    await expect(within(canvasElement).getByRole('radio', { name: /^Companion Everyday/ })).toBeChecked()
  }
}

/** The host of a scene is there each time it opens. */
export const AtHome: Story = { args: { current: person('june'), host: 'June' } }

/** An orb has no job and no clothes. */
export const AnOrb: Story = { args: { current: 'orb:violet' } }

/** There is no picture of an avatar that is fetched when it is chosen. */
export const Online: Story = { args: { current: CC0_AVATAR_SOURCES['osa: Rose'] } }

export const YourOwnModel: Story = { args: { current: 'https://example.com/models/me.vrm' } }

/** Everybody there is, with the arrow keys moving from one to the next. */
export const EverySection: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement)
    for (const title of ['Companion and shapes', 'More people', 'Illustrated'])
      await userEvent.click(canvas.getByText(title))
    canvas.getByRole('radio', { name: /^Ruby/ }).focus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(args.onChoose).toHaveBeenCalledWith(person('harriet'))
    await expect(canvas.getByRole('radio', { name: /^Harriet/ })).toHaveFocus()
  }
}
