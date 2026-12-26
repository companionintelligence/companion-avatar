import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ChatPanel } from './ChatPanel'
import type { ConversationMessage } from '../../services/conversation/conversationType'

const message = (id: string, text: string, isUser: boolean): ConversationMessage =>
  ({ id, text, isUser, timestamp: 0 }) as ConversationMessage

describe('ChatPanel', () => {
  it('says whether it is open, from the start on', async () => {
    const onVisibilityChange = vi.fn()
    render(<ChatPanel messages={[]} onVisibilityChange={onVisibilityChange} />)
    expect(onVisibilityChange).toHaveBeenLastCalledWith(true)

    await userEvent.click(screen.getByRole('button', { name: 'Hide Chat' }))
    expect(onVisibilityChange).toHaveBeenLastCalledWith(false)
  })

  it('makes room until a press opens it there, and comes back as the visitor left it', async () => {
    const { rerender } = render(<ChatPanel messages={[]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Hide Chat' }))
    rerender(<ChatPanel messages={[]} makeRoom />)
    await userEvent.click(screen.getByRole('button', { name: 'Show Chat' }))
    rerender(<ChatPanel messages={[]} />)
    await userEvent.click(screen.getByRole('button', { name: 'Show Chat' }))
    expect(screen.getByRole('button', { name: 'Hide Chat' })).toBeInTheDocument()
  })

  // The press takes the focus from the message box, and the keyboard goes.
  it('stays open after the keyboard it was opened beside, and makes room for the next one', async () => {
    const { rerender } = render(<ChatPanel messages={[]} startCollapsed low />)
    await userEvent.click(screen.getByRole('button', { name: 'Show Chat' }))
    expect(screen.getByRole('button', { name: 'Hide Chat' })).toBeInTheDocument()
    rerender(<ChatPanel messages={[]} startCollapsed />)
    expect(screen.getByRole('button', { name: 'Hide Chat' })).toBeInTheDocument()
    rerender(<ChatPanel messages={[]} startCollapsed low />)
    expect(screen.getByRole('button', { name: 'Show Chat' })).toBeInTheDocument()
  })

  it('tabs from the toggle through session details into history', async () => {
    render(<ChatPanel messages={[]} startCollapsed />)
    await userEvent.click(screen.getByRole('button', { name: 'Show Chat' }))
    await userEvent.tab()
    expect(screen.getByRole('button', { name: 'About this session' })).toHaveFocus()
    await userEvent.tab()
    expect(screen.getByRole('region', { name: 'Chat log' })).toHaveFocus()
  })

  // The page listens for them, to walk the avatar.
  it('keeps the arrow keys that scroll the history', () => {
    const walk = vi.fn()
    window.addEventListener('keydown', walk)
    render(<ChatPanel messages={[message('1', 'Hello', true)]} />)
    const log = screen.getByRole('region', { name: 'Chat log' })

    fireEvent.keyDown(log, { key: 'ArrowUp' })
    expect(walk).not.toHaveBeenCalled()
    fireEvent.keyDown(log, { key: 'Escape' })
    expect(walk).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', walk)
  })

  // Every word of a reply renders the panel again, and each time it threw the reader back to the end.
  it('stays where the reader scrolled back to, until they say something', () => {
    const talk = [message('1', 'Hello', true), message('2', 'Hi!', false)]
    const { rerender } = render(<ChatPanel messages={talk} />)
    const log = screen.getByRole('region', { name: 'Chat log' })
    Object.defineProperties(log, { scrollHeight: { value: 900 }, clientHeight: { value: 200 } })

    rerender(<ChatPanel messages={[...talk]} />)
    expect(log.scrollTop).toBe(900)

    log.scrollTop = 100
    fireEvent.scroll(log)
    rerender(<ChatPanel messages={[...talk, message('3', 'One more thing.', false)]} />)
    expect(log.scrollTop).toBe(100)

    rerender(<ChatPanel messages={[...talk, message('4', 'Go on', true)]} />)
    expect(log.scrollTop).toBe(900)
  })

  // An empty panel reads as a failed load, not as a conversation that has not started.
  it('says something in the empty state', () => {
    render(<ChatPanel messages={[]} activationState="chat-only" />)
    expect(screen.getByText(/Nothing here yet/i)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Session: Chat-only')
  })

  // Scripted replies must not pass for a model's, and App Review reads "demo" as a beta build (2.2).
  it('says the replies are scripted before the first turn, without calling it a demo', () => {
    const { container } = render(<ChatPanel messages={[]} activationState="demo-only" />)
    expect(screen.getByText(/^Replies are scripted, with no AI model or server\./)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Session: Scripted')
    expect(container.textContent).not.toMatch(/demo/i)
  })

  // The browser's speech recognition sends audio to the browser vendor, so the panel cannot promise otherwise.
  it('does not claim that the conversation stays on this machine', () => {
    render(<ChatPanel messages={[]} />)
    expect(screen.queryByText(/stays on this machine/i)).toBeNull()
  })

  it('drops the empty state as soon as there is a turn to show', () => {
    render(<ChatPanel messages={[message('1', 'Where do my messages go?', true)]} />)
    expect(screen.queryByText(/Nothing here yet/i)).toBeNull()
  })

  it('marks who said each line, which is how the e2e suite reads a conversation', () => {
    const { container } = render(
      <ChatPanel messages={[message('1', 'Hello', true), message('2', 'Hi! How can I help?', false)]} />
    )
    const bubbles = [...container.querySelectorAll<HTMLElement>('[data-chat-message]')]
    expect(bubbles.map((b) => b.dataset.chatMessage)).toEqual(['user', 'assistant'])
    expect(bubbles[1].querySelector('[data-chat-text]')).toHaveTextContent('Hi! How can I help?')
  })
})
