import { act, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'

import type { ConversationMessage } from '../../services/conversation/conversationType'
import { director } from '../../services/stage'
import { AvatarState } from '../scene/avatar/avatarState'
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
  const region = screen.getByRole('log')
  expect(region).toBeEmptyDOMElement()

  const asked = said('1', 'Who are you?', { isUser: true })
  rerender(<ReplyAnnouncer characterName="June" conversation={talk([asked])} />)
  expect(region).toBeEmptyDOMElement()

  rerender(
    <ReplyAnnouncer characterName="June" conversation={talk([asked, said('2', 'I’m June....')], '2')} />
  )
  expect(region).toBeEmptyDOMElement()

  rerender(
    <ReplyAnnouncer characterName="June" conversation={talk([asked, said('2', 'I’m June. Hello.')])} />
  )
  expect(region).toHaveTextContent('June: I’m June. Hello.')

  // It goes when the visitor speaks again, and what goes is not read.
  const next = said('3', 'Thank you', { isUser: true })
  rerender(
    <ReplyAnnouncer characterName="June" conversation={talk([asked, said('2', 'I’m June. Hello.'), next])} />
  )
  expect(region).toBeEmptyDOMElement()
})

it('says nothing again when another avatar is chosen', () => {
  const conversation = talk([said('1', 'I’m Maya.', { by: 'Maya' })])
  const { rerender } = render(<ReplyAnnouncer characterName="Maya" conversation={conversation} />)
  const read = screen.getByRole('log').innerHTML
  rerender(<ReplyAnnouncer characterName="Ruby" conversation={conversation} />)
  expect(screen.getByRole('log').innerHTML).toBe(read)
  expect(read).toContain('Maya: I’m Maya.')
})

it('reads all of them out when more than one comes at a time', () => {
  const tour = [said('1', 'Come along.'), said('2', 'This is the stove.')]
  const { rerender } = render(<ReplyAnnouncer characterName="Maya" conversation={talk([])} />)
  rerender(<ReplyAnnouncer characterName="Maya" conversation={talk(tour)} />)
  const [first, second] = screen.getByRole('log').children
  expect([first, second].map((each) => each.textContent)).toEqual([
    'Maya: Come along.',
    'Maya: This is the stove.'
  ])

  // Only what is added is read out, so what is there already has to stay as it is.
  rerender(<ReplyAnnouncer characterName="Maya" conversation={talk([...tour, said('3', 'And the sink.')])} />)
  expect([...screen.getByRole('log').children].slice(0, 2)).toEqual([first, second])
})

it('names a gesture and a look, each time, because nothing is said with them', () => {
  const does = (event: Parameters<typeof director.onEvent>[0]) => act(() => director.onEvent(event))
  render(<ReplyAnnouncer characterName="Maya" conversation={talk([said('1', 'Hello.')])} />)
  const region = screen.getByRole('log')
  const reply = region.firstChild
  does({ type: 'perform', move: 'wave' })
  expect(region).toHaveTextContent('Maya: Hello.Maya waves.')
  const wave = region.lastChild
  does({ type: 'perform', move: 'wave' })
  expect(region.lastChild).not.toBe(wave)
  does({ type: 'feel', feeling: 'happy' })
  expect(region.lastChild).toHaveTextContent('Maya looks happy.')
  does({ type: 'met', way: 'five' })
  expect(region.lastChild).toHaveTextContent('Maya gives you a high five.')
  does({ type: 'met', way: 'shake' })
  expect(region.lastChild).toHaveTextContent('Maya shakes your hand.')
  expect(region.firstChild).toBe(reply)

  // An orb has no arms to wave with, and says so itself.
  act(() => AvatarState.set((prev) => ({ ...prev, selectedModel: 'orb:green' })))
  does({ type: 'perform', move: 'wave' })
  expect(region).toHaveTextContent(/^Maya: Hello\.$/)
})

it('does not read out what has been reported', () => {
  render(<ReplyAnnouncer conversation={talk([said('1', 'Something bad', { reported: true })])} />)
  expect(screen.getByRole('log')).toBeEmptyDOMElement()
})
