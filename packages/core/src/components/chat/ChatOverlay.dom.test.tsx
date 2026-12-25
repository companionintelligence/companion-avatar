import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SafetyState } from '../../services/safety/aiNotice'
import type { AgentService } from '../../services/useAgent'
import type { AppConfig } from '../../app/appConfig'
import { LLMSettingsState } from '../../config/settingsStore'
import type { LLMProvider } from '../../services/llm/config/llmConfig'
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

const MODEL = 'You are talking to an AI, not a person. It can be wrong.'

const provider = (llm_provider: LLMProvider) => LLMSettingsState.set((prev) => ({ ...prev, llm_provider }))

/** As much of the agent as the chat input reads. */
const agent = (state: Partial<AgentService['state']> = {}) =>
  ({
    state: { vadIsDetecting: false, currentTranscript: '', sttIsListening: false, ...state },
    actions: { submitMessage: () => {} }
  }) as unknown as AgentService
const overlay = (microphone = false, state?: Partial<AgentService['state']>) => (
  <ChatOverlay config={{ microphone } as AppConfig} agent={agent(state)} />
)

const before = LLMSettingsState.get()
beforeEach(() => provider('proxy'))
afterEach(() => {
  LLMSettingsState.set(before)
})

describe('who answers, said above the field', () => {
  it('says that it is an AI while the person can type, and while they talk', () => {
    const { rerender } = render(overlay())
    expect(screen.getByText(MODEL)).toBeInTheDocument()
    rerender(overlay(true, { sttIsListening: true, vadIsDetecting: true, currentTranscript: 'remind me to' }))
    expect(screen.getByText(MODEL)).toBeInTheDocument()
  })

  it('is read once by a screen reader, ahead of the field', () => {
    render(overlay())
    const line = screen.getByText(MODEL)
    const field = screen.getByRole('textbox', { name: 'Message' })
    expect(line.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Neither announced when it shows, nor read out again as part of the field.
    expect(line.closest('[aria-live], [role=status], [role=alert], [role=log]')).toBeNull()
    expect(field).not.toHaveAccessibleDescription()
  })

  it('opens the sheet that says more', () => {
    render(overlay())
    fireEvent.click(screen.getByRole('button', { name: MODEL }))
    expect(SafetyState.get().open).toBe(true)
    SafetyState.set({ open: false })
  })

  it('does not claim that an AI answers in the scripted demo', () => {
    provider('script')
    render(overlay())
    expect(screen.queryByText(MODEL)).toBeNull()
    expect(screen.getByText('The replies here are scripted. No AI or person is answering.')).toBeInTheDocument()

    act(() => provider('ollama'))
    expect(screen.getByText(MODEL)).toBeInTheDocument()
    expect(screen.queryByText(/scripted/)).toBeNull()
  })
})
