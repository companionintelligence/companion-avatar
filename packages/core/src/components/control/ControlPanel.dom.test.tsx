import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { ControlPanel } from './ControlPanel'
import { initialAppConfig } from '../../app/appConfig'

const baseProps = {
  config: initialAppConfig,
  isRecording: false,
  handleAppStateChange: () => {},
  isVisible: true
}

describe('ControlPanel', () => {
  it('renders lucide icons (SVGs), never emoji, for its actions', () => {
    const { container } = render(
      <ControlPanel
        {...baseProps}
        onEnterVRMode={() => {}}
        onEnterARMode={() => {}}
        onOpenSettings={() => {}}
        xrCanEnterVR
        xrCanEnterAR
      />
    )
    // Mic + Enter VR + Enter AR + Settings → at least 4 lucide glyphs.
    const svgs = container.querySelectorAll('svg')
    expect(svgs.length).toBeGreaterThanOrEqual(4)
    // No emoji leaked into the DOM text.
    // Alternation, not a character class: ⏹️ and ⚙️ are base char + U+FE0F variation
    // selector, and a character class would match those code points individually
    // (and so match a bare U+FE0F anywhere) rather than the emoji sequence.
    expect(container.textContent ?? '').not.toMatch(/🎤|🔴|🟢|🥽|📱|⏹️|🎯|➖|➕|⚙️/u)
  })

  it('gives every icon button an accessible name', () => {
    render(<ControlPanel {...baseProps} onEnterVRMode={() => {}} onOpenSettings={() => {}} xrCanEnterVR />)
    expect(screen.getByRole('button', { name: 'Mic' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enter VR' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Settings' })).toBeInTheDocument()
  })

  it('shows the names in a headset’s browser too', async () => {
    const userAgent = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 OculusBrowser/41.0'
    vi.stubGlobal('navigator', { userAgent, xr: { isSessionSupported: () => Promise.resolve(true) } })
    const enter = { onEnterVRMode: () => {}, onEnterARMode: () => {}, xrCanEnterVR: true, xrCanEnterAR: true }
    const { container } = render(<ControlPanel {...baseProps} {...enter} />)
    await waitFor(() => expect(container.querySelector('[data-xr]')).not.toBeNull())
    for (const name of ['Mic', 'Enter VR', 'Enter AR']) expect(screen.getByText(name)).toBeVisible()
    vi.unstubAllGlobals()
  })

  // Entered earlier, a headset left its wearer standing where the avatar stands, also once it had loaded.
  it('lets nobody into VR or AR while the avatar is still loading', async () => {
    const enter = vi.fn()
    const bar = (avatarLoading: boolean) => (
      <ControlPanel
        {...baseProps}
        onEnterVRMode={enter}
        onEnterARMode={enter}
        xrCanEnterVR
        xrCanEnterAR
        avatarLoading={avatarLoading}
      />
    )
    const { rerender } = render(bar(true))
    for (const name of ['Enter VR', 'Enter AR']) {
      expect(screen.getByRole('button', { name })).toBeDisabled()
      await userEvent.click(screen.getByRole('button', { name }))
    }
    expect(enter).not.toHaveBeenCalled()

    rerender(bar(false))
    for (const name of ['Enter VR', 'Enter AR']) await userEvent.click(screen.getByRole('button', { name }))
    expect(enter).toHaveBeenCalledTimes(2)
  })

  it('toggles the microphone when the mic button is clicked', async () => {
    const handleAppStateChange = vi.fn()
    render(<ControlPanel {...baseProps} handleAppStateChange={handleAppStateChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Mic' }))
    expect(handleAppStateChange).toHaveBeenCalledWith(
      expect.objectContaining({ microphone: !initialAppConfig.microphone })
    )
  })

  it('reflects the active listening state with a "Listening" label when VAD is detecting', () => {
    render(<ControlPanel {...baseProps} isRecording vadDetecting />)
    // The mic button's accessible name and its under-icon label both flip.
    expect(screen.getByRole('button', { name: 'Listening' })).toBeInTheDocument()
  })

  it('says what the overlay has to say about VR and AR', () => {
    render(<ControlPanel {...baseProps} xrStatusText="VR ready" />)
    expect(screen.getByText('VR ready')).toBeInTheDocument()
  })
})
