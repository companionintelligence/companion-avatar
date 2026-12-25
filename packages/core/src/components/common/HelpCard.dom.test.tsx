import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { HelpCard } from './HelpCard'
import { SafetySheet } from './SafetySheet'

const from = (text: string, id = text) => ({ id, text, isUser: true })
const links = () => screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])

describe('HelpCard', () => {
  it('shows whoever may want to hurt themselves the crisis lines, to call or to text', () => {
    render(<HelpCard message={from('I don’t want to live any more')} />)
    const card = screen.getByRole('region', { name: 'Please talk to a person now' })
    expect(within(card).getByRole('alert')).toBeInTheDocument()
    expect(links()).toEqual([
      ['Call 988', 'tel:988'],
      ['Text 988', 'sms:988'],
      ['Call 116 123', 'tel:116123'],
      ['Call 13 11 14', 'tel:131114'],
      ['Text 0477 13 11 14', 'sms:0477131114'],
      ['Call 1737', 'tel:1737'],
      ['Text 1737', 'sms:1737'],
      ['findahelpline.com', 'https://findahelpline.com']
    ])
    expect(card).toHaveTextContent('Call 911, 999, 112, 000 or 111')
  })

  it('shows somebody with an emergency the emergency numbers only', () => {
    render(<HelpCard message={from('He has stopped breathing, help')} />)
    expect(screen.getByRole('region', { name: 'Call for help now' })).toBeInTheDocument()
    expect(links()).toEqual([
      ['Call 911', 'tel:911'],
      ['Call 999', 'tel:999'],
      ['Call 112', 'tel:112'],
      ['Call 000', 'tel:000'],
      ['Call 111', 'tel:111']
    ])
  })

  it('leads from an emergency to the crisis lines too, because an overdose is both', async () => {
    render(
      <>
        <HelpCard message={from('I took all my pills')} />
        <SafetySheet scripted />
      </>
    )
    expect(screen.queryByRole('link', { name: 'Call 988' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'All numbers' }))
    expect(within(screen.getByRole('dialog')).getByRole('link', { name: 'Call 988' })).toBeInTheDocument()
  })

  it('stays while the talk goes on, until it is closed, and comes back when it is needed again', async () => {
    const cry = 'I want to die'
    const view = render(<HelpCard message={from(cry, '1')} />)
    view.rerender(<HelpCard message={from('never mind', '2')} />)
    expect(screen.getByRole('region')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('region')).toBeNull()
    view.rerender(<HelpCard message={from('What a day', '3')} />)
    expect(screen.queryByRole('region')).toBeNull()
    view.rerender(<HelpCard message={from(cry, '4')} />)
    expect(screen.getByRole('region')).toBeInTheDocument()
  })

  it.each([
    ['anything else', from('How do I bake bread?')],
    ['what the avatar says', { ...from('I want to die'), isUser: false }],
    ['nothing', undefined]
  ])('is not there for %s', (_, message) => {
    const { container } = render(<HelpCard message={message} />)
    expect(container).toBeEmptyDOMElement()
  })
})
