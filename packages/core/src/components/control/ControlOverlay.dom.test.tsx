import type { XRStore } from '@react-three/xr'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppConfigState, initialAppConfig } from '../../app/appConfig'
import type { AgentService } from '../../services/useAgent'
import { ControlOverlay } from './ControlOverlay'

vi.mock('./SettingsPanel', () => ({ SettingsPanel: () => null }))
vi.mock('../../utils/useXRLayout', () => ({ useXRLayout: () => ({ isXR: false }) }))
vi.mock('../../services/talk/useTalkService', () => ({ useTalkService: () => ({}) }))
vi.mock('./ControlPanel', () => ({
  ControlPanel: ({ onEnterVRMode, onEnterARMode }: { onEnterVRMode: () => void; onEnterARMode: () => void }) => (
    <>
      <button onClick={onEnterVRMode}>VR</button>
      <button onClick={onEnterARMode}>AR</button>
    </>
  )
}))

afterEach(() => AppConfigState.set(initialAppConfig))

describe('immersive voice activation', () => {
  it.each(['VR', 'AR'])('lets any scene enter %s without opening a continuous microphone', async (mode) => {
    const actions = { startVADListening: vi.fn(), setSTTDesired: vi.fn() }
    const enter = vi.fn().mockResolvedValue(undefined)
    const xrStore = { enterAR: enter, enterVR: enter, subscribe: () => () => {} } as unknown as XRStore
    render(
      <ControlOverlay
        config={initialAppConfig}
        handleAppStateChange={vi.fn()}
        agent={{ state: {}, actions } as unknown as AgentService}
        xrStore={xrStore}
      />
    )
    fireEvent.click(screen.getByText(mode))
    await waitFor(() => expect(enter).toHaveBeenCalledOnce())
    expect(actions.startVADListening).not.toHaveBeenCalled()
    expect(actions.setSTTDesired).not.toHaveBeenCalled()
    expect(AppConfigState.get().microphone).toBe(false)
  })
})
