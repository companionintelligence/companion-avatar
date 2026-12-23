import type { XRStore } from '@react-three/xr'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppConfigState, initialAppConfig } from '../../app/appConfig'
import type { AgentService } from '../../services/useAgent'
import { ControlOverlay } from './ControlOverlay'

vi.mock('./SettingsPanel', () => ({ SettingsPanel: () => null }))
vi.mock('../../utils/useXRLayout', () => ({ useXRLayout: () => ({ isXR: false }) }))
vi.mock('../../services/talk/useTalkService', () => ({ useTalkService: () => ({}) }))

afterEach(() => {
  AppConfigState.set(initialAppConfig)
  Reflect.deleteProperty(navigator, 'xr')
})

/** A browser that can, or cannot, show the scene in a headset and in the room. */
const browserWith = (...modes: XRSessionMode[]) =>
  Object.defineProperty(navigator, 'xr', {
    configurable: true,
    value: { isSessionSupported: async (mode: XRSessionMode) => modes.includes(mode) }
  })

type Session = { mode: XRSessionMode | null; session?: { end: () => void } }
/** An XR store, and what tells its listeners about a session. */
function fakeXR(enter = vi.fn().mockResolvedValue(undefined)) {
  let state: Session = { mode: null }
  let tell = (_: Session) => {}
  const store = {
    enterAR: enter,
    enterVR: enter,
    getState: () => state,
    subscribe: (listener: typeof tell) => {
      tell = listener
      return () => {}
    }
  } as unknown as XRStore
  return { store, change: (next: Session) => act(() => tell((state = next))) }
}

const overlay = (store: XRStore | null, actions = {}) => (
  <ControlOverlay
    config={initialAppConfig}
    handleAppStateChange={vi.fn()}
    agent={{ state: {}, actions } as unknown as AgentService}
    xrStore={store}
  />
)

it('has its buttons right after the one that shows them, for the Tab key', async () => {
  render(overlay(null))
  screen.getByRole('button', { name: 'Hide Controls' }).focus()
  await userEvent.tab()
  expect(screen.getByRole('button', { name: 'Mic' })).toHaveFocus()
})

describe('VR and AR', () => {
  it('says nothing about them where there are none', async () => {
    const { container } = render(overlay(null))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Enter VR' })).toBeDisabled())
    expect(container.querySelector('p')).toBeNull()
  })

  it('says which of them are ready', async () => {
    browserWith('immersive-vr', 'immersive-ar')
    render(overlay(fakeXR().store))
    expect(await screen.findByText('VR and AR ready')).toBeInTheDocument()
  })

  it('offers the way out only while there is one', async () => {
    browserWith('immersive-ar')
    const { store, change } = fakeXR()
    render(overlay(store))
    expect(await screen.findByText('AR ready')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Exit XR' })).toBeNull()

    const end = vi.fn()
    change({ mode: 'immersive-ar', session: { end } })
    expect(screen.getByText('AR is on')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Exit XR' }))
    expect(end).toHaveBeenCalledOnce()

    change({ mode: null })
    expect(screen.queryByRole('button', { name: 'Exit XR' })).toBeNull()
  })
})

describe('immersive voice activation', () => {
  it.each(['VR', 'AR'])('lets any scene enter %s without opening a continuous microphone', async (mode) => {
    browserWith('immersive-vr', 'immersive-ar')
    const actions = { startVADListening: vi.fn(), setSTTDesired: vi.fn() }
    const enter = vi.fn().mockResolvedValue(undefined)
    render(overlay(fakeXR(enter).store, actions))
    const button = screen.getByRole('button', { name: `Enter ${mode}` })
    await waitFor(() => expect(button).toBeEnabled())
    fireEvent.click(button)
    await waitFor(() => expect(enter).toHaveBeenCalledOnce())
    expect(actions.startVADListening).not.toHaveBeenCalled()
    expect(actions.setSTTDesired).not.toHaveBeenCalled()
    expect(AppConfigState.get().microphone).toBe(false)
  })
})
