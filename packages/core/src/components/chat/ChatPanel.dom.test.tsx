import { afterEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ChatPanel } from './ChatPanel'
import type { ConversationMessage } from '../../services/conversation/conversationType'

const originalWidth = window.innerWidth

function setViewportWidth(width: number): void {
  Object.defineProperty(window, 'innerWidth', { value: width, configurable: true, writable: true })
}

afterEach(() => setViewportWidth(originalWidth))

const message = (id: string, text: string, isUser: boolean): ConversationMessage =>
  ({ id, text, isUser, timestamp: 0 }) as ConversationMessage

describe('ChatPanel', () => {
  it('is a right-hand rail on desktop', () => {
    setViewportWidth(1440)
    const { container } = render(<ChatPanel messages={[]} />)
    const panel = container.firstElementChild as HTMLElement
    expect(panel.style.right).toBe('0px')
    expect(panel.style.width).toBe('17.5rem')
  })

  /**
   * Regression: the 200 px right-hand rail was ported to phones unchanged. It
   * cut the avatar's face down the middle along a hard vertical seam, it slid
   * under the centred logo so the "Chat Log" header read out from behind it,
   * and every bubble wrapped to three or four words. Below the tablet
   * breakpoint it is a full-width sheet docked under the logo instead.
   */
  it('becomes a full-width sheet docked below the logo on a phone', () => {
    setViewportWidth(360)
    const { container } = render(<ChatPanel messages={[]} />)
    const panel = container.firstElementChild as HTMLElement
    expect(panel.style.left).toBe('0px')
    expect(panel.style.right).toBe('0px')
    // Clear of the logo overlay, which is centred at the top of the surface, and of the
    // status bar and Dynamic Island above it on an iPhone.
    expect(panel.style.top).toBe('calc(5rem + env(safe-area-inset-top))')
    // The safe inset and header share the upper 34% of the frame with the
    // sheet. Short phones retain a scrollable minimum for the second turn.
    expect(panel.style.height).toBe('auto')
    expect(panel.style.maxHeight).toBe('max(8.75rem, calc(34% - 5rem - env(safe-area-inset-top)))')
    expect(panel.style.display).toBe('flex')
    expect(panel.style.flexDirection).toBe('column')
  })

  it('keeps the Bay 07 transcript below June and above the composer on compact surfaces', async () => {
    setViewportWidth(393)
    const { container } = render(
      <ChatPanel messages={[message('1', 'Tape drives', true)]} startCollapsed dockAboveInput />
    )
    await userEvent.click(screen.getByRole('button', { name: 'Show Chat' }))
    const panel = container.firstElementChild as HTMLElement
    expect(panel.style.top).toBe('')
    expect(panel.style.boxSizing).toBe('border-box')
    expect(panel.style.bottom).toContain('--bay-composer-bottom')
    expect(panel.style.maxHeight).toContain('47%')
    expect(panel.style.maxHeight).toContain('--bay-composer-bottom')
    await userEvent.click(screen.getByRole('button', { name: 'Hide Chat' }))
    expect(panel.style.maxHeight).toBe('0px')
  })

  // Seen in the store screenshots: on an iPad the rail's collapse button covered its header.
  it('starts the desktop rail below the status bar', () => {
    setViewportWidth(1440)
    const { container } = render(<ChatPanel messages={[]} />)
    const panel = container.firstElementChild as HTMLElement
    expect(panel.style.top).toBe('calc(1rem + env(safe-area-inset-top))')
  })

  // Collapsed to nothing, the phone sheet's border still drew a line across the screen.
  it('draws no edge while collapsed', async () => {
    setViewportWidth(360)
    const { container } = render(<ChatPanel messages={[]} />)
    const panel = container.firstElementChild as HTMLElement
    expect(panel.style.border).toContain('solid')

    await userEvent.click(screen.getByRole('button', { name: /^Hide / }))

    // jsdom reads a border of none back as its default width, so the style is what is checked.
    expect(panel.style.border).not.toContain('solid')
    expect(panel.style.boxShadow).toBe('none')
  })

  // The history's percentage max-height did not resolve against the auto-height sheet, so new
  // messages were cut off below its edge and could not be scrolled to.
  it('lets the phone sheet\'s history shrink and scroll inside the sheet', () => {
    setViewportWidth(360)
    const { container } = render(<ChatPanel messages={[message('1', 'Hello', true)]} />)
    const panel = container.firstElementChild as HTMLElement
    expect(panel.style.display).toBe('flex')
    expect(panel.style.flexDirection).toBe('column')
    const history = screen.getByRole('region', { name: 'Chat log' })
    expect(history.style.minHeight).toBe('0px')
    expect(history.style.overflowY).toBe('auto')
  })

  // An empty glass panel labelled "Chat Log" reads as a failed load, not as a
  // conversation that has not started.
  it('says something in the empty state', () => {
    setViewportWidth(1440)
    render(<ChatPanel messages={[]} activationState="chat-only" />)
    expect(screen.getByText(/Nothing here yet/i)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Session: Chat-only')
  })

  // Scripted replies must not pass for a model's, and App Review reads "demo" as a beta build (2.2).
  it('says the replies are scripted before the first turn, without calling it a demo', () => {
    setViewportWidth(1440)
    const { container } = render(<ChatPanel messages={[]} activationState="demo-only" />)
    expect(screen.getByText(/^Replies are scripted, with no AI model or server\./)).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Session: Scripted')
    expect(container.textContent).not.toMatch(/demo/i)
  })

  // The browser's speech recognition sends audio to the browser vendor, so the panel cannot promise otherwise.
  it('does not claim that the conversation stays on this machine', () => {
    setViewportWidth(1440)
    render(<ChatPanel messages={[]} />)
    expect(screen.queryByText(/stays on this machine/i)).toBeNull()
  })

  it('drops the empty state as soon as there is a turn to show', () => {
    setViewportWidth(1440)
    render(<ChatPanel messages={[message('1', 'Where do my messages go?', true)]} />)
    expect(screen.queryByText(/Nothing here yet/i)).toBeNull()
  })

  it('marks who said each line, which is how the e2e suite reads a conversation', () => {
    setViewportWidth(1440)
    const { container } = render(
      <ChatPanel messages={[message('1', 'Hello', true), message('2', 'Hi! How can I help?', false)]} />
    )
    const bubbles = [...container.querySelectorAll<HTMLElement>('[data-chat-message]')]
    expect(bubbles.map((b) => b.dataset.chatMessage)).toEqual(['user', 'assistant'])
    expect(bubbles[1].querySelector('[data-chat-text]')).toHaveTextContent('Hi! How can I help?')
  })
})
