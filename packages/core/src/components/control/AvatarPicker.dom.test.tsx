import { useState } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { CAST, ROSTER } from '../../services/characters'
import { AvatarOptions } from '../scene/avatar/AvatarOptions'
import { AvatarPicker } from './AvatarPicker'

const person = (id: string) => CAST.find((character) => character.id === id)!
const maya = person('maya')

/** The settings, which put a choice on screen at once. */
function show(first: string, host?: string) {
  const onChoose = vi.fn()
  function Settings() {
    const [current, setCurrent] = useState(first)
    onChoose.mockImplementation(setCurrent)
    return <AvatarPicker current={current} host={host} onChoose={onChoose} />
  }
  render(<Settings />)
  return onChoose
}

const group = (name: string) => within(screen.getByRole('radiogroup', { name }))
const section = (name: string) => screen.getByRole('radiogroup', { name }).closest('details')!
const chosen = () =>
  screen.getAllByRole('radio', { checked: true }).map((radio) => radio.closest('label')?.textContent)

describe('AvatarPicker', () => {
  it('offers every avatar, with its picture, its name and its note', () => {
    show(maya.source)
    for (const { title, avatars } of ROSTER) {
      const cards = group(title).getAllByRole('radio')
      expect(cards).toHaveLength(avatars.length)
      avatars.forEach(({ name, note = '' }, index) => {
        expect(cards[index]).toHaveAccessibleName(`${name} ${note}`.trim())
        expect(cards[index].closest('label')!.querySelector('img, svg'), name).toBeTruthy()
      })
    }
  })

  it('has the sign of a person where a picture cannot be loaded, and pictures for everybody else', async () => {
    show(maya.source)
    const card = (name: RegExp) => screen.getByRole('radio', { name }).closest('label')!
    const now = document.querySelector('.avatar-now')!
    for (const place of [now, card(/^Maya/)]) {
      fireEvent.error(place.querySelector('img')!)
      expect(place.querySelector('.avatar-portrait svg')).toBeTruthy()
    }
    await userEvent.click(screen.getByRole('radio', { name: /^June/ }))
    expect(now.querySelector('.avatar-portrait img')).toBeTruthy()
  })

  it('shows who is on screen, and puts somebody else there', async () => {
    const onChoose = show(person('ruby').source)
    expect(
      screen.getByText('A travel photographer who packs light and talks to everyone she meets.')
    ).toBeVisible()
    expect(chosen()).toEqual(['Ruby Travel photographer'])

    await userEvent.click(screen.getByRole('radio', { name: /^Violet Orb/ }))
    expect(onChoose).toHaveBeenCalledWith('orb:violet')
    expect(chosen()).toEqual(['Violet Orb '])
    expect(screen.queryByText(/^A travel photographer/)).toBeNull()
  })

  it('opens the section of the one on screen, and no choice opens or shuts a section', async () => {
    show('orb:green')
    const shut = () => ROSTER.map(({ title }) => title).filter((title) => !section(title).open)
    expect(shut()).toEqual(['People', 'More people', 'Illustrated'])

    await userEvent.click(screen.getByText('Illustrated'))
    await userEvent.click(screen.getByRole('radio', { name: /^Kenji/ }))
    expect(shut()).toEqual(['People', 'More people'])
  })

  it('lets somebody change clothes, and they stay who they are', async () => {
    const onChoose = show(maya.source)
    await userEvent.click(group('Clothes').getByRole('radio', { name: 'Green shirt' }))
    expect(onChoose).toHaveBeenLastCalledWith(AvatarOptions['Rocketbox Female 01 Green'])
    expect(chosen()).toEqual(['Green shirt ', 'Maya Kitchen companion'])

    await userEvent.click(screen.getByRole('radio', { name: /^June/ }))
    expect(screen.queryByRole('radiogroup', { name: 'Clothes' })).toBeNull()
  })

  it('is a set of radio buttons to the keyboard, one for each section', async () => {
    const onChoose = show(maya.source)
    group('People').getByRole('radio', { name: /^Maya/ }).focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(onChoose).toHaveBeenLastCalledWith(person('iris').source)

    // Nobody in the next section is chosen. If the sections were one set, Tab would pass it by.
    await userEvent.tab()
    expect(group('Companion and orbs').getAllByRole('radio')).toContain(document.activeElement)
  })

  it('says whose scene it is, where it is somebody’s', () => {
    show(person('june').source, 'June')
    expect(screen.getByText(/^June is at home in this scene/)).toBeVisible()
  })

  it('shows a model from an address as your own, and nobody else as chosen', () => {
    show('https://example.com/me.vrm')
    expect(screen.getByText('Your own model')).toBeVisible()
    expect(screen.getByText('https://example.com/me.vrm')).toBeVisible()
    expect(screen.queryAllByRole('radio', { checked: true })).toEqual([])
    expect(section('People').open).toBe(true)
  })
})
