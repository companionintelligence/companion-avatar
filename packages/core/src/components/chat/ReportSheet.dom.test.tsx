import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ChatPanel } from './ChatPanel'
import { ReportSheet } from './ReportSheet'

const browser = vi.hoisted(() => ({ open: vi.fn(async (_options: unknown) => {}) }))
vi.mock('@capacitor/browser', () => ({ Browser: browser }))

const destination = { url: 'https://box.example/api/report', host: 'box.example' }

afterEach(() => {
  vi.unstubAllGlobals()
  browser.open.mockClear()
})

describe('reporting from the chat', () => {
  const messages = [
    { id: '1', text: 'Say something.', isUser: true, timestamp: 1 },
    { id: '2', text: 'Something.', isUser: false, timestamp: 2 }
  ]

  it('offers Report on replies only, and hands over the reply', async () => {
    const onReport = vi.fn()
    render(<ChatPanel messages={messages} onReport={onReport} />)

    await userEvent.click(screen.getByRole('button', { name: 'Report this reply' }))

    expect(onReport).toHaveBeenCalledWith(messages[1])
  })

  it("offers no Report on the app's own notices", () => {
    render(<ChatPanel messages={[messages[0], { ...messages[1], notice: true }]} onReport={vi.fn()} />)

    expect(screen.getByText('Something.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Report this reply' })).toBeNull()
  })

  // tests/scenarios/_scenario.ts reads a reply as the element right after the label.
  it('keeps the reply body right after its label', () => {
    render(<ChatPanel characterName="June" messages={messages} onReport={vi.fn()} />)

    expect(screen.getByText('June').nextElementSibling).toHaveAttribute('data-chat-text')
  })

  it('no longer shows the words of a reported reply', () => {
    render(<ChatPanel messages={[messages[0], { ...messages[1], reported: true }]} onReport={vi.fn()} />)

    expect(screen.queryByText('Something.')).toBeNull()
    expect(screen.getByText('You reported this reply, so it is hidden.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Report this reply' })).toBeNull()
  })
})

describe('ReportSheet', () => {
  it('names the server, needs a reason, hides the reply and sends the report', async () => {
    const onHide = vi.fn()
    const send = vi.fn().mockResolvedValue(undefined)
    render(<ReportSheet reply="Something." destination={destination} onHide={onHide} onClose={vi.fn()} send={send} />)

    expect(screen.getByRole('dialog')).toHaveTextContent('are sent to box.example, the server you set up')
    expect(screen.getByRole('button', { name: 'Send report' })).toBeDisabled()

    await userEvent.click(screen.getByRole('radio', { name: 'Hate or harassment' }))
    await userEvent.type(screen.getByLabelText('Note (optional)'), 'Please look.')
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }))
    expect(screen.getByRole('dialog')).toHaveFocus()

    expect(onHide).toHaveBeenCalledTimes(1)
    expect(send).toHaveBeenCalledWith(destination, { reason: 'hate', note: 'Please look.', reply: 'Something.' })
    expect(await screen.findByRole('status')).toHaveTextContent('Report sent to box.example.')
  })

  it('names the report server the build sets up, not one the person set up', () => {
    const named = { url: 'https://reports.example/api/report', host: 'reports.example', description: 'the report server for this app' }
    render(<ReportSheet reply="Something." destination={named} onHide={vi.fn()} onClose={vi.fn()} send={vi.fn()} />)

    expect(screen.getByRole('dialog')).toHaveTextContent('are sent to reports.example, the report server for this app')
    expect(screen.getByRole('dialog')).not.toHaveTextContent('the server you set up')
  })

  it('says plainly that nothing is sent without a server, and only hides the reply', async () => {
    const onHide = vi.fn()
    const send = vi.fn()
    render(<ReportSheet reply="Something." destination={null} onHide={onHide} onClose={vi.fn()} send={send} />)

    expect(screen.getByRole('dialog')).toHaveTextContent(
      'No server is set up, so this report is not sent to anyone. The reply is hidden on this device.'
    )
    await userEvent.click(screen.getByRole('radio', { name: 'Something else' }))
    await userEvent.click(screen.getByRole('button', { name: 'Hide reply' }))

    expect(onHide).toHaveBeenCalledTimes(1)
    expect(send).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toHaveTextContent('The reply is hidden. Nothing was sent.')
  })

  it('says when delivery failed, and can try again', async () => {
    const send = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined)
    render(<ReportSheet reply="Something." destination={destination} onHide={vi.fn()} onClose={vi.fn()} send={send} />)

    await userEvent.click(screen.getByRole('radio', { name: 'Violence' }))
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }))
    expect(await screen.findByRole('status')).toHaveTextContent('could not be delivered to box.example')

    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Report sent to box.example. The reply is hidden.')).toBeInTheDocument()
  })

  it('says a server that takes no reports gets none', () => {
    render(<ReportSheet reply="x" destination={null} serverTakesNoReports onHide={vi.fn()} onClose={vi.fn()} />)
    expect(screen.getByRole('dialog')).toHaveTextContent('The server you set up takes no reports')
  })
})

describe('reaching the developer from the report sheet', () => {
  const contact = () => screen.getByRole('link', { name: 'ci.computer/support' })

  it('links the support page with no server set up, before and after the reply is hidden', async () => {
    render(<ReportSheet reply="Something." destination={null} onHide={vi.fn()} onClose={vi.fn()} />)
    expect(contact()).toHaveAttribute('href', 'https://ci.computer/support')

    await userEvent.click(screen.getByRole('radio', { name: 'Something else' }))
    await userEvent.click(screen.getByRole('button', { name: 'Hide reply' }))

    expect(screen.getByRole('status')).toHaveTextContent('Nothing was sent.')
    expect(contact()).toBeInTheDocument()
  })

  // A server without /api/report answers 404: the sheet says so and still names the developer.
  it('still links it when the server cannot take the report', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('404 Not Found', { status: 404 })))
    render(<ReportSheet reply="Something." destination={destination} onHide={vi.fn()} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('radio', { name: 'Violence' }))
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }))

    expect(await screen.findByRole('status')).toHaveTextContent('could not be delivered to box.example')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(contact()).toBeInTheDocument()
  })

  // Fixed above the buttons, it pushed them off an iPhone held sideways with the keyboard up (the
  // KeyboardUpLandscape story measures that).
  it('scrolls with the rest, and comes first in the form so it is in view as the sheet opens', async () => {
    const send = vi.fn().mockRejectedValue(new Error('offline'))
    render(<ReportSheet reply="Something." destination={destination} onHide={vi.fn()} onClose={vi.fn()} send={send} />)
    const details = screen.getByRole('region', { name: 'Report details' })
    expect(details.firstElementChild).toContainElement(contact())

    await userEvent.click(screen.getByRole('radio', { name: 'Violence' }))
    await userEvent.click(screen.getByRole('button', { name: 'Send report' }))

    expect(await screen.findByRole('status')).toHaveTextContent('could not be delivered')
    expect(details).toContainElement(contact())
  })

  it('opens it in the in-app browser inside the iPhone app', () => {
    vi.stubGlobal('Capacitor', { isNativePlatform: () => true, getPlatform: () => 'ios' })
    render(<ReportSheet reply="Something." destination={null} onHide={vi.fn()} onClose={vi.fn()} />)

    const followed = fireEvent.click(contact())

    expect(followed).toBe(false)
    expect(browser.open).toHaveBeenCalledWith({ url: 'https://ci.computer/support', presentationStyle: 'fullscreen' })
  })
})
