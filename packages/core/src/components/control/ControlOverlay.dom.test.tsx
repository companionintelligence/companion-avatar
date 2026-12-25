import type { XRStore } from '@react-three/xr'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AppConfigState, initialAppConfig } from '../../app/appConfig'
import type { AgentService } from '../../services/useAgent'
import { standInScene } from '../scene/avatar/avatarInScene'
import { ControlOverlay } from './ControlOverlay'

const actions = { startVADListening: vi.fn(), setSTTDesired: vi.fn() }
const agent = { state: {}, actions } as unknown as AgentService

const show = (xrStore: XRStore | null = null) =>
  render(<ControlOverlay config={initialAppConfig} handleAppStateChange={vi.fn()} agent={agent} xrStore={xrStore} />)

describe('ControlOverlay with a headset', () => {
  let leave = () => {}

  beforeEach(() => vi.stubGlobal('navigator', { ...navigator, xr: { isSessionSupported: async () => true } }))
  afterEach(() => {
    act(() => leave())
    AppConfigState.set(initialAppConfig)
    vi.unstubAllGlobals()
  })

  it('opens VR and AR once the avatar stands in the scene, and closes them when it goes', async () => {
    show()
    const enter = () => ['Enter VR', 'Enter AR'].map((name) => screen.getByRole('button', { name }))

    // A headset shows no tooltips, so the line above the bar says what it is waiting for.
    expect(await screen.findByText('XR: waiting for the avatar')).toBeInTheDocument()
    for (const button of enter()) expect(button).toBeDisabled()

    act(() => void (leave = standInScene()))
    expect(screen.getByText('XR: ready')).toBeInTheDocument()
    for (const button of enter()) expect(button).toBeEnabled()

    act(() => leave())
    for (const button of enter()) expect(button).toBeDisabled()
  })

  it.each(['VR', 'AR'])('lets any scene enter %s without opening a continuous microphone', async (mode) => {
    const enter = vi.fn().mockResolvedValue(undefined)
    show({ enterAR: enter, enterVR: enter, subscribe: () => () => {} } as unknown as XRStore)
    act(() => void (leave = standInScene()))
    expect(await screen.findByText('XR: ready')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: `Enter ${mode}` }))
    await waitFor(() => expect(enter).toHaveBeenCalledOnce())
    expect(actions.startVADListening).not.toHaveBeenCalled()
    expect(actions.setSTTDesired).not.toHaveBeenCalled()
    expect(AppConfigState.get().microphone).toBe(false)
  })
})
