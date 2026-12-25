import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'

import { closeCrisisHelp, offerCrisisHelp } from '../../services/crisis/crisisHelp'
import { CrisisHelp } from './CrisisHelp'

const say = (words: string) => act(() => offerCrisisHelp(words))

afterEach(() => {
  act(() => closeCrisisHelp())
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

  // An error report lists the last elements that were clicked by tag, id, class and these attributes
  // (apps/web/src/lib/telemetry.ts). With none of them, a click in here is a click on "div > div > a".
  it('has no names that an error report would carry', () => {
    render(<CrisisHelp />)
    say('I want to kill myself')
    const card = screen.getByRole('alert')
    const inside = [card.parentElement!, card, ...card.querySelectorAll('*')]
    for (const element of inside) {
      const named = ['id', 'class', 'aria-label', 'name', 'title', 'alt'].filter((name) => element.hasAttribute(name))
      expect(named, element.outerHTML.slice(0, 80)).toEqual([])
      expect(Object.keys((element as HTMLElement).dataset)).toEqual([])
    }
  })
})
