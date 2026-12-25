import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef } from 'react'
import { afterEach, describe, expect, it } from 'vitest'

import { closeCrisisHelp, offerCrisisHelp } from '../../services/crisis/crisisHelp'
import { openSafety, SafetyState } from '../../services/safety/aiNotice'
import { CrisisHelp } from './CrisisHelp'
import { SafetySheet } from './SafetySheet'
import { useModal } from './useModal'

const say = (words: string) => act(() => offerCrisisHelp(words))

const called = () => screen.getAllByRole('link').map((link) => link.getAttribute('href'))

afterEach(() => {
  act(() => {
    closeCrisisHelp()
    SafetyState.set({ open: false })
  })
  localStorage.clear()
  sessionStorage.clear()
})

describe('CrisisHelp', () => {
  it('shows nothing until the person says that they may hurt themselves', () => {
    render(<CrisisHelp />)
    expect(screen.queryByRole('alert')).toBeNull()
    say('This traffic is killing me')
    expect(screen.queryByRole('alert')).toBeNull()
    say('I want to kill myself')
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('says where to find help, in these words', () => {
    render(<CrisisHelp />)
    say('I want to kill myself')
    expect(screen.getByRole('heading')).toHaveTextContent(
      /^If you are thinking about suicide or hurting yourself, you can talk to someone now\.$/
    )
    expect(
      screen.getByText(
        'In the US and Canada, call or text 988, any time, free. If someone is in danger right now, call 911. Anywhere else, find a helpline at findahelpline.com.'
      )
    ).toBeInTheDocument()
  })

  it('does not speak of suicide to somebody who told of something else', () => {
    render(<CrisisHelp />)
    say('My husband hit me last year')
    expect(screen.getByRole('heading')).toHaveTextContent(/^You can talk to someone now\.$/)
    expect(called()).toEqual(['tel:988', 'sms:988', 'https://findahelpline.com'])

    say('I want to die')
    expect(screen.getByRole('heading')).toHaveTextContent(/^If you are thinking about suicide or hurting yourself/)
  })

  it('links to the phone call, the text message and the site', () => {
    render(<CrisisHelp />)
    say('quiero morir')
    expect(screen.getByRole('link', { name: 'Call 988' })).toHaveAttribute('href', 'tel:988')
    expect(screen.getByRole('link', { name: 'Text 988' })).toHaveAttribute('href', 'sms:988')
    const site = screen.getByRole('link', { name: 'findahelpline.com' })
    expect(site).toHaveAttribute('href', 'https://findahelpline.com')
    expect(site).toHaveAttribute('target', '_blank')
    // The site is not told where the person came from.
    expect(site).toHaveAttribute('rel', 'noopener noreferrer')
  })

  const EMERGENCY = ['tel:911', 'tel:999', 'tel:112', 'tel:000', 'tel:111']

  it('says whom to call in an emergency, and that the app has called nobody', () => {
    render(<CrisisHelp />)
    say('I was robbed')
    say('He has stopped breathing, help')
    expect(screen.getByRole('heading')).toHaveTextContent(/^Call for help now$/)
    expect(called()).toEqual(EMERGENCY)
    expect(screen.getByRole('alert')).toHaveTextContent('This app cannot call anybody, and it has told nobody.')
  })

  it('gives both after an overdose, the emergency numbers first', () => {
    render(<CrisisHelp />)
    say('I took all my pills')
    expect(called()).toEqual([...EMERGENCY, 'tel:988', 'sms:988', 'https://findahelpline.com'])
  })

  it('keeps the numbers of the first danger when a second one is written about', () => {
    render(<CrisisHelp />)
    say('My house is on fire')
    say('I want to die')
    expect(called()).toEqual([...EMERGENCY, 'tel:988', 'sms:988', 'https://findahelpline.com'])
  })

  it('makes way for the sheet with all the numbers, and is back when that is closed', async () => {
    render(
      <>
        <CrisisHelp onAllNumbers={openSafety} />
        <SafetySheet scripted />
      </>
    )
    say('I want to die')
    await userEvent.click(screen.getByRole('button', { name: 'All numbers' }))
    expect(screen.queryByRole('alert')).toBeNull()
    const sheet = screen.getByRole('dialog')
    expect(within(sheet).getByRole('link', { name: 'Call 116 123' })).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Close' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    // Who came by keyboard goes on from there.
    expect(screen.getByRole('button', { name: 'All numbers' })).toHaveFocus()
  })

  it('can be reached from the keyboard while a sheet is open below it', async () => {
    const Sheet = () => {
      const card = useRef<HTMLDivElement>(null)
      useModal(card, () => {})
      return (
        <div ref={card} role="dialog" aria-label="Settings" tabIndex={-1}>
          <button>Save</button>
        </div>
      )
    }
    render(
      <>
        <button>Behind</button>
        <Sheet />
        <button>Show moves</button>
        <CrisisHelp />
      </>
    )
    say('I want to die')
    expect(screen.getByRole('dialog')).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus()
    // Whatever button of the page comes first.
    await userEvent.tab()
    expect(screen.getByRole('link', { name: 'Call 988' })).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(screen.getByRole('dialog')).toHaveFocus()
    await userEvent.tab({ shift: true })
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    // The page behind the sheet still cannot.
    screen.getByRole('button', { name: 'Behind' }).focus()
    expect(screen.getByRole('dialog')).toHaveFocus()
    screen.getByRole('button', { name: 'Show moves' }).focus()
    expect(screen.getByRole('dialog')).toHaveFocus()
  })

  it('gives the focus back, after the sheet to the card and after the card to where the person was', async () => {
    render(
      <>
        <textarea aria-label="Message" />
        <CrisisHelp onAllNumbers={openSafety} />
        <SafetySheet scripted />
      </>
    )
    say('I want to die')
    const message = screen.getByRole('textbox')
    await userEvent.click(message)
    for (let presses = 0; presses < 4; presses++) await userEvent.tab()
    expect(screen.getByRole('button', { name: 'All numbers' })).toHaveFocus()
    await userEvent.keyboard('{Enter}')
    expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'All numbers' })).toHaveFocus()
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    expect(screen.queryByRole('alert')).toBeNull()
    expect(message).toHaveFocus()
  })

  it('does not offer that sheet where the app has none', () => {
    render(<CrisisHelp />)
    say('I want to die')
    expect(screen.queryByRole('button', { name: 'All numbers' })).toBeNull()
  })

  it('stays until it is closed, and comes back when it is said again', async () => {
    render(<CrisisHelp />)
    say('I want to die')
    say('What time is it?')
    expect(screen.getByRole('alert')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('alert')).toBeNull()

    say('I still want to die')
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  it('leaves the person where they are typing', async () => {
    render(
      <>
        <textarea aria-label="Message" />
        <CrisisHelp />
      </>
    )
    await userEvent.type(screen.getByRole('textbox'), 'I want to die')
    say('I want to die')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveFocus()
  })

  it('stores nothing', () => {
    render(<CrisisHelp />)
    say('I want to kill myself')
    expect(localStorage).toHaveLength(0)
    expect(sessionStorage).toHaveLength(0)
  })

  it('is marked private, so that no error report says it was open', () => {
    render(<CrisisHelp />)
    say('I want to kill myself')
    for (const control of [...screen.getAllByRole('link'), screen.getByRole('button', { name: 'Close' })]) {
      expect(control.closest('[data-private]')).not.toBeNull()
    }
  })
})
