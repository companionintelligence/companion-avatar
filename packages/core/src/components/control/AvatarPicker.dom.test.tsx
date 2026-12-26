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
const section = (name: string) => screen.getByText(name, { selector: 'summary' }).closest('details')!
const chosen = () =>
  screen.getAllByRole('radio', { checked: true }).map((radio) => radio.closest('label')?.textContent)

describe('AvatarPicker', () => {
  it('offers every avatar, with its picture, its name and its note', async () => {
    show(maya.source)
    for (const { title, avatars, lazy } of ROSTER) {
      if (lazy) {
        expect(screen.queryByRole('radiogroup', { name: title })).toBeNull()
        fireEvent.click(screen.getByText(title, { selector: 'summary' }))
        await screen.findByRole('radiogroup', { name: title })
      }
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

  it('finds the four neural portraits by format and selects the bundled rendering', async () => {
    const choose = show(AvatarOptions.Greg)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'neural splat' } })
    const options = group('Matching avatars')
    expect(options.getAllByRole('radio')).toHaveLength(4)
    await userEvent.click(options.getByRole('radio', { name: /^Sasha / }))
    expect(choose).toHaveBeenLastCalledWith('orb:sasha')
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
    const opened = () => ROSTER.map(({ title }) => title).filter((title) => section(title).open)
    expect(opened()).toEqual(['Companion and shapes'])

    await userEvent.click(screen.getByText('Illustrated'))
    await userEvent.click(screen.getByRole('radio', { name: /^Lena/ }))
    expect(opened()).toEqual(['Companion and shapes', 'Illustrated'])
  })

  it('lets somebody change clothes, and they stay who they are', async () => {
    const onChoose = show(maya.source)
    await userEvent.click(group('Clothes').getByRole('radio', { name: 'Rust shirt' }))
    expect(onChoose).toHaveBeenLastCalledWith(AvatarOptions['Rocketbox Female 01 Rust'])
    expect(chosen()).toEqual(['Rust shirt ', 'Maya Kitchen companion'])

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
    expect(group('Neural heads').getAllByRole('radio')).toContain(document.activeElement)
    await userEvent.tab()
    expect(group('Companion and shapes').getAllByRole('radio')).toContain(document.activeElement)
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

describe('finding an avatar by model, role or display name', () => {
  it('offers the exact Rocketbox variant and keeps it selected when the search is cleared', () => {
    const onChoose = show(maya.source)
    const filter = screen.getByRole('searchbox', { name: 'Search avatars' })
    fireEvent.change(filter, { target: { value: 'Rocketbox Pilot_Male_01' } })
    const result = group('Matching avatars').getByRole('radio', {
      name: 'Dennis Pilot'
    })
    fireEvent.click(result)
    expect(onChoose).toHaveBeenCalledWith(AvatarOptions['Rocketbox Pilot Male 01'])
    fireEvent.change(filter, { target: { value: 'deNNis' } })
    expect(chosen()).toEqual(['Dennis Pilot'])
    fireEvent.change(filter, { target: { value: '' } })
    expect(chosen()).toEqual(['Dennis Pilot'])
  })

  it('keeps male and female matches separate and reports an empty result', () => {
    show(maya.source)
    const filter = screen.getByRole('searchbox', { name: 'Search avatars' })
    fireEvent.change(filter, { target: { value: 'firefighter male' } })
    expect(group('Matching avatars').getAllByRole('radio')).toHaveLength(7)
    fireEvent.change(filter, { target: { value: 'firefighter female' } })
    expect(group('Matching avatars').getAllByRole('radio')).toHaveLength(3)
    fireEvent.change(filter, { target: { value: 'no-such-model' } })
    expect(screen.getByText('No matching avatars.')).toBeVisible()
  })
})
