import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { MicrophoneNotice } from './MicrophoneNotice'

type Shell = Window & { Capacitor?: unknown }

afterEach(() => {
  delete (window as Shell).Capacitor
})

describe('MicrophoneNotice', () => {
  it('shows nothing while there is no problem', () => {
    render(<MicrophoneNotice problem={null} onDismiss={vi.fn()} />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('points to the device’s Settings in the app, and to the browser’s on the web', () => {
    const { unmount } = render(<MicrophoneNotice problem="denied" onDismiss={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('browser’s settings')
    unmount()

    ;(window as Shell).Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios' }
    render(<MicrophoneNotice problem="denied" onDismiss={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Companion Avatar isn’t allowed to use the microphone. Allow it in your device’s Settings, or type instead.'
    )
  })

  it('goes on OK', async () => {
    const onDismiss = vi.fn()
    render(<MicrophoneNotice problem="missing" onDismiss={onDismiss} />)
    await userEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
