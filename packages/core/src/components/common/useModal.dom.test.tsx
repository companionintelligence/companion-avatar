import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState, type ReactNode } from 'react'

import { useModal, usePressBeside } from './useModal'

function Card({ name, onClose, children }: { name: string; onClose: () => void; children?: ReactNode }) {
  const card = useRef<HTMLDivElement>(null)
  useModal(card, onClose)
  return (
    <div data-testid={`beside ${name}`} {...usePressBeside(onClose)}>
      <div ref={card} role="dialog" aria-label={name} tabIndex={-1}>
        <input aria-label={`${name} text`} />
        <button onClick={onClose}>Close {name}</button>
        {children}
      </div>
    </div>
  )
}

/** A page with a card, and a second card that opens over the first. */
function Page() {
  const [first, setFirst] = useState(false)
  const [second, setSecond] = useState(false)
  return (
    <>
      <button onClick={() => setFirst(true)}>Open</button>
      <input aria-label="Behind" />
      {first && (
        <Card name="first" onClose={() => setFirst(false)}>
          <button onClick={() => setSecond(true)}>More</button>
        </Card>
      )}
      {second && <Card name="second" onClose={() => setSecond(false)} />}
    </>
  )
}

/** A reply with a button that opens a card, in which the reply can be put away, button and all. */
function Log() {
  const [open, setOpen] = useState(false)
  const [hidden, setHidden] = useState(false)
  return (
    <>
      <div role="region" aria-label="Log" tabIndex={0}>
        <p>{!hidden && <button onClick={() => setOpen(true)}>Report</button>}</p>
      </div>
      {open && (
        <Card name="report" onClose={() => setOpen(false)}>
          <button onClick={() => setHidden(true)}>Hide</button>
        </Card>
      )}
    </>
  )
}

const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const card = (name: string) => screen.queryByRole('dialog', { name })

describe('a card over the page', () => {
  const heard = vi.fn()
  afterEach(() => {
    window.removeEventListener('keydown', heard)
    heard.mockClear()
  })

  it('takes the focus, keeps it, and gives it back to the button that opened it', async () => {
    render(<Page />)
    await press('Open')
    expect(card('first')).toHaveFocus()

    // From the last one Tab goes to the browser's own buttons, which the body stands for here.
    for (let i = 0; i < 8; i++) {
      await userEvent.tab()
      if (document.activeElement !== document.body)
        expect(card('first')).toContainElement(document.activeElement as HTMLElement)
    }
    screen.getByLabelText('Behind').focus()
    expect(card('first')).toHaveFocus()

    await press('Close first')
    expect(screen.getByRole('button', { name: 'Open' })).toHaveFocus()
  })

  it('gives the focus to what stood around that button, once the button is gone', async () => {
    render(<Log />)
    await press('Report')
    await press('Hide')
    await press('Close report')
    expect(screen.getByRole('region', { name: 'Log' })).toHaveFocus()
  })

  it('closes the one on top at Escape, and the focus goes back to the one below', async () => {
    render(<Page />)
    await press('Open')
    await press('More')
    expect(card('second')).toHaveFocus()

    await userEvent.keyboard('{Escape}')
    expect(card('second')).toBeNull()
    expect(screen.getByRole('button', { name: 'More' })).toHaveFocus()

    await userEvent.keyboard('{Escape}')
    expect(card('first')).toBeNull()
  })

  it('lets no key through to the page, where the arrows would walk the avatar', async () => {
    window.addEventListener('keydown', heard)
    render(<Page />)
    await press('Open')
    await userEvent.keyboard('{ArrowUp}{Escape}')
    expect(heard).not.toHaveBeenCalled()

    await userEvent.keyboard('{ArrowUp}')
    expect(heard).toHaveBeenCalledTimes(1)
  })

  it('closes by a press beside it, and not by a selection that ends there', async () => {
    render(<Page />)
    await press('Open')
    const beside = screen.getByTestId('beside first')
    await userEvent.pointer([
      { keys: '[MouseLeft>]', target: screen.getByLabelText('first text') },
      { target: beside },
      { keys: '[/MouseLeft]', target: beside }
    ])
    expect(card('first')).not.toBeNull()

    await userEvent.click(beside)
    expect(card('first')).toBeNull()
  })
})
