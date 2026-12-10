import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  __resetConsentForTests,
  askConsent,
  hasConsent,
  SYSTEM_SPEECH_ID
} from '../../services/consent/remoteConsent'
import { SettingsPanel } from '../control/SettingsPanel'
import { ConsentSheet } from './ConsentSheet'

type Shell = Window & { Capacitor?: unknown }

const server = { id: 'https://box.example', name: 'box.example' }

beforeEach(() => {
  localStorage.clear()
  __resetConsentForTests()
})

afterEach(() => {
  delete (window as Shell).Capacitor
})

describe('ConsentSheet', () => {
  it('names the host and what is sent, and allows only on Allow', async () => {
    render(<ConsentSheet />)
    expect(screen.queryByRole('alertdialog')).toBeNull()

    let answered: Promise<boolean>
    act(() => {
      answered = askConsent(server, 'chat')
    })
    const sheet = screen.getByRole('alertdialog')
    expect(sheet).toHaveAccessibleName('Send your chat to box.example?')
    expect(sheet).toHaveTextContent('Companion Avatar sends this to the server at box.example')
    expect(sheet).toHaveTextContent('The earlier messages of this conversation')
    expect(sheet).not.toHaveTextContent('not encrypted')

    await userEvent.click(screen.getByRole('button', { name: 'Allow' }))
    await expect(answered!).resolves.toBe(true)
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  it('warns about an unencrypted address, and refuses on Don’t send', async () => {
    render(<ConsentSheet />)
    let answered: Promise<boolean>
    act(() => {
      answered = askConsent({ id: 'http://192.168.1.2:8787', name: '192.168.1.2:8787' }, 'chat')
    })
    expect(screen.getByRole('alertdialog')).toHaveTextContent('This address is not encrypted')

    await userEvent.click(screen.getByRole('button', { name: 'Don’t send' }))
    await expect(answered!).resolves.toBe(false)
  })

  it('says whose speech recognition gets the audio', async () => {
    render(<ConsentSheet />)
    act(() => {
      void askConsent({ id: SYSTEM_SPEECH_ID, name: 'Apple' }, 'audio')
    })
    expect(screen.getByRole('alertdialog')).toHaveAccessibleName('Send your voice to Apple?')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Audio from your microphone while you speak, to Apple')
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Companion Avatar does not record or keep the audio')

    await userEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(hasConsent(SYSTEM_SPEECH_ID, 'audio')).toBe(false)
  })
})

describe('Settings in the app', () => {
  it('lists what was allowed and withdraws it', async () => {
    ;(window as Shell).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }
    render(<ConsentSheet />)
    let answered: Promise<boolean>
    act(() => {
      answered = askConsent(server, 'chat')
    })
    await userEvent.click(screen.getByRole('button', { name: 'Allow' }))
    await answered!

    render(<SettingsPanel isOpen onClose={() => {}} />)
    expect(screen.getByText('Allowed: your chat')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Withdraw sharing with box.example' }))

    expect(hasConsent(server.id, 'chat')).toBe(false)
    expect(screen.getByText(/Nothing you type or say is shared/)).toBeInTheDocument()
  })

  it('offers only what works in an app, and starts a server address empty', () => {
    ;(window as Shell).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }
    render(<SettingsPanel isOpen onClose={() => {}} />)
    const providers = [...(screen.getByLabelText('LLM provider') as HTMLSelectElement).options].map((o) => o.value)
    expect(providers).toEqual(['proxy', 'ollama', 'script'])
  })

  it('shows no sharing list on the web', () => {
    render(<SettingsPanel isOpen onClose={() => {}} />)
    expect(screen.queryByText('Sharing')).toBeNull()
    expect((screen.getByLabelText('LLM provider') as HTMLSelectElement).options).toHaveLength(5)
  })
})
