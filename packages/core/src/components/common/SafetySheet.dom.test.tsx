import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { openSafety } from '../../services/safety/aiNotice'
import { SafetySheet } from './SafetySheet'

const open = (scripted: boolean) => {
  render(<SafetySheet characterName="Maya" scripted={scripted} />)
  expect(screen.queryByRole('dialog')).toBeNull()
  act(openSafety)
  return screen.getByRole('dialog', { name: 'Maya is not a person' })
}

describe('SafetySheet', () => {
  it.each([
    [false, /an AI model writes its replies/, /written in advance/],
    [true, /written in advance/, /an AI model writes its replies/]
  ])('says who writes the replies (scripted: %s)', async (scripted, said, other) => {
    const card = open(scripted)
    expect(card).toHaveTextContent(said)
    expect(card).not.toHaveTextContent(other)
    expect(card).toHaveTextContent('AI companions may not be suitable for some people under 18.')
    expect(card).toHaveTextContent(
      'It understands English, and for suicide and self-harm Spanish too, and it misses many. It cannot call anybody'
    )
    expect(screen.getByRole('link', { name: 'Text 988' })).toHaveAttribute('href', 'sms:988')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('closes with a press beside it or Escape', async () => {
    await userEvent.click(open(false).parentElement as HTMLElement)
    expect(screen.queryByRole('dialog')).toBeNull()
    act(openSafety)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
