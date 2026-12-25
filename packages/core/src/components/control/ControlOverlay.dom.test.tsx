import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { initialAppConfig } from '../../app/appConfig'
import type { AgentService } from '../../services/useAgent'
import { standInScene } from '../scene/avatar/avatarInScene'
import { ControlOverlay } from './ControlOverlay'

const agent = { state: {}, actions: {} } as unknown as AgentService

afterEach(() => vi.unstubAllGlobals())

describe('ControlOverlay with a headset', () => {
  it('opens VR and AR once the avatar stands in the scene, and closes them when it goes', async () => {
    vi.stubGlobal('navigator', { ...navigator, xr: { isSessionSupported: async () => true } })
    render(<ControlOverlay config={initialAppConfig} handleAppStateChange={vi.fn()} agent={agent} xrStore={null} />)
    const enter = () => ['Enter VR', 'Enter AR'].map((name) => screen.getByRole('button', { name }))

    // A headset shows no tooltips, so the line above the bar says what it is waiting for.
    expect(await screen.findByText('XR: waiting for the avatar')).toBeInTheDocument()
    for (const button of enter()) expect(button).toBeDisabled()

    let leave = () => {}
    act(() => void (leave = standInScene()))
    expect(screen.getByText('XR: ready')).toBeInTheDocument()
    for (const button of enter()) expect(button).toBeEnabled()

    act(() => leave())
    for (const button of enter()) expect(button).toBeDisabled()
  })
})
