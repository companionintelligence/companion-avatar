import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SafetyState } from '../../services/safety/aiNotice'
import type { AgentService } from '../../services/useAgent'
import type { AppConfig } from '../../app/appConfig'
import { ChatOverlay } from './ChatOverlay'

afterEach(() => vi.unstubAllGlobals())

function setup(coarse: boolean, message = 'Hello') {
  vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: coarse })))
  const submitMessage = vi.fn()
  const agent = { actions: { submitMessage }, state: {} } as unknown as AgentService
  render(<ChatOverlay config={{ microphone: false } as AppConfig} agent={agent} />)
  const input = screen.getByRole('textbox')
  input.focus()
  fireEvent.change(input, { target: { value: message } })
  return { input, submitMessage }
}

describe('what the avatar is', () => {
  it.each([
    [true, 'Maya is a character, not a person'],
    [false, 'Maya is an AI, not a person']
  ])('stands at the message box (scripted: %s), and opens the card that says more', (scripted, label) => {
    const agent = { actions: {}, state: {} } as unknown as AgentService
    const config = { microphone: false } as AppConfig
    render(<ChatOverlay config={config} agent={agent} characterName="Maya" scripted={scripted} />)
    fireEvent.click(screen.getByRole('button', { name: label }))
    expect(SafetyState.get().open).toBe(true)
    SafetyState.set({ open: false })
  })
})

describe('chat keyboard on send', () => {
  it('keeps typing available during startup and silence, then restores the draft after dictation', () => {
    const submitMessage = vi.fn()
    const renderMic = (ready: boolean, speech = false) => (
      <ChatOverlay config={{ microphone: true } as AppConfig} agent={{
        actions: { submitMessage },
        state: { vadIsListening: ready, vadIsDetecting: speech, currentTranscript: 'spoken' }
      } as unknown as AgentService} />
    )
    const view = render(renderMic(false))
    const field = screen.getByRole('textbox') as HTMLTextAreaElement
    expect(field.readOnly).toBe(false)
    fireEvent.change(field, { target: { value: 'draft' } })
    view.rerender(renderMic(true))
    expect(field.placeholder).toBe('Mic on · Speak or type')
    expect(field.readOnly).toBe(false)
    expect(field.value).toBe('draft')
    view.rerender(renderMic(true, true))
    expect(field.readOnly).toBe(true)
    expect(field.value).toBe('draft spoken')
    view.rerender(renderMic(true))
    expect(field.value).toBe('draft')
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(submitMessage).toHaveBeenCalledExactlyOnceWith('draft')
  })

  it('adds what was said to the draft while nothing is sent by itself', () => {
    const submitMessage = vi.fn()
    const heard = (dictated?: { text: string }) => (
      <ChatOverlay config={{ microphone: true } as AppConfig} agent={{
        actions: { submitMessage },
        state: { dictated }
      } as unknown as AgentService} />
    )
    const view = render(heard())
    const field = screen.getByRole('textbox') as HTMLTextAreaElement
    view.rerender(heard({ text: 'water the plants' }))
    expect(field.value).toBe('water the plants')
    fireEvent.change(field, { target: { value: 'Please water the plants' } })
    view.rerender(heard({ text: 'and feed the cat' }))
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(submitMessage).toHaveBeenCalledExactlyOnceWith('Please water the plants and feed the cat')
    expect(field.value).toBe('')
  })

  it.each(['Return', 'button'])('reveals the avatar on touch after %s', (via) => {
    const { input, submitMessage } = setup(true)
    if (via === 'Return') fireEvent.keyPress(input, { key: 'Enter', charCode: 13 })
    else fireEvent.click(screen.getByRole('button', { name: 'Send message' }))
    expect(submitMessage).toHaveBeenCalledExactlyOnceWith('Hello')
    expect(document.activeElement).not.toBe(input)
  })
  it('keeps desktop keyboard focus for the next turn', () => {
    const { input, submitMessage } = setup(false)
    fireEvent.keyPress(input, { key: 'Enter', charCode: 13 })
    expect(submitMessage).toHaveBeenCalledExactlyOnceWith('Hello')
    expect(document.activeElement).toBe(input)
  })
  it.each([['   ', false, false], ['draft', true, false], ['draft', false, true]] as const)(
    'preserves unfinished input %s, shift %s, composition %s', (text, shiftKey, isComposing) => {
      const { input, submitMessage } = setup(true, text)
      fireEvent.keyPress(input, { key: 'Enter', charCode: 13, shiftKey, isComposing })
      expect(submitMessage).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(input)
    })
})
