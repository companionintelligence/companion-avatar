import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { OnboardingOverlay } from './OnboardingOverlay'

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'mediaDevices')
})

describe('OnboardingOverlay connection check', () => {
  it('moves a reachable non-memory provider into chat-only activation', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        status: 'ok',
        reachable: true,
        memory: { configured: false, reachable: false },
        tts: { reachable: true }
      })
    })
    const onActivationStateChange = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    render(
      <OnboardingOverlay
        isOpen
        onContinue={vi.fn()}
        activationState="unverified"
        llmProvider="proxy"
        onActivationStateChange={onActivationStateChange}
      />
    )

    expect(screen.getByRole('status')).toHaveTextContent('Session: Unverified')
    await userEvent.click(screen.getByRole('button', { name: 'Check connection' }))

    await waitFor(() => expect(onActivationStateChange).toHaveBeenCalledWith('chat-only'))
    expect(screen.getByRole('status')).toHaveTextContent('Chat: reachable')
    expect(screen.getByRole('status')).toHaveTextContent('Memory: not configured')
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/health',
      expect.objectContaining({ cache: 'no-store', headers: { accept: 'application/json' } })
    )
  })
})

describe('OnboardingOverlay buttons', () => {
  it.each(['script', 'proxy'] as const)(
    'ends with one neutral Continue button and never asks for the microphone (%s)',
    async (llmProvider) => {
      const getUserMedia = vi.fn()
      Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } })
      const onContinue = vi.fn()
      render(<OnboardingOverlay isOpen onContinue={onContinue} llmProvider={llmProvider} />)

      expect(screen.getByRole('dialog', { name: 'Start your companion' })).toHaveFocus()
      // Besides Check connection, which a server needs, there is nothing else to choose between.
      const names = screen.getAllByRole('button').map((button) => button.textContent)
      expect(names.filter((name) => name !== 'Check connection')).toEqual(['Continue'])

      await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
      expect(onContinue).toHaveBeenCalledTimes(1)
      expect(getUserMedia).not.toHaveBeenCalled()
    }
  )
})
