import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import type { ConversationMessage } from '../../services/conversation/conversationType'
import { ReplyAnnouncer } from './ReplyAnnouncer'

const said = (id: string, text: string, more: Partial<ConversationMessage> = {}): ConversationMessage => ({
  id,
  text,
  isUser: false,
  timestamp: 0,
  ...more
})
const talk = (messages: ConversationMessage[], openResponseId = '') => ({
  messages: messages.map(({ id }) => id),
  messageMap: Object.fromEntries(messages.map((message) => [message.id, message])),
  openResponseId
})

it('reads a reply out once, when all of it is there', () => {
  const { rerender } = render(<ReplyAnnouncer characterName="June" conversation={talk([])} />)
  const region = screen.getByRole('status')
  expect(region).toBeEmptyDOMElement()

  const asked = said('1', 'Who are you?', { isUser: true })
  rerender(<ReplyAnnouncer characterName="June" conversation={talk([asked])} />)
  expect(region).toBeEmptyDOMElement()

  rerender(<ReplyAnnouncer characterName="June" conversation={talk([asked, said('2', 'I’m June....')], '2')} />)
  expect(region).toBeEmptyDOMElement()

  rerender(<ReplyAnnouncer characterName="June" conversation={talk([asked, said('2', 'I’m June. Hello.')])} />)
  expect(region).toHaveTextContent('June: I’m June. Hello.')
})

it('does not read out what has been reported', () => {
  render(<ReplyAnnouncer conversation={talk([said('1', 'Something bad', { reported: true })])} />)
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
})
