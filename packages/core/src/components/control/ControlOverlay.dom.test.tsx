import type { XRStore } from '@react-three/xr'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppConfigState, initialAppConfig } from '../../app/appConfig'
import type { AgentService } from '../../services/useAgent'
import { standInScene } from '../scene/avatar/avatarInScene'
import { AvatarState } from '../scene/avatar/avatarState'
import { ControlOverlay } from './ControlOverlay'

vi.mock('./SettingsPanel', () => ({ SettingsPanel: () => null }))
vi.mock('../../utils/useXRLayout', () => ({ useXRLayout: () => ({ isXR: false }) }))
vi.mock('../../services/talk/useTalkService', () => ({ useTalkService: () => ({}) }))

afterEach(() => {
  AppConfigState.set(initialAppConfig)
  Reflect.deleteProperty(navigator, 'xr')
  vi.unstubAllGlobals()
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

it('has no buttons for an avatar that cannot be shown', () => {
  const before = AvatarState.get()
  render(overlay(null))
  expect(screen.getByRole('button', { name: 'Larger' })).toBeEnabled()
  act(() => AvatarState.set((now) => ({ ...now, failedModel: now.selectedModel })))
  expect(screen.queryByRole('button', { name: /^(Recenter|Smaller|Larger)$/ })).toBeNull()
  AvatarState.set(before)
})

describe('VR and AR', () => {
  let leave = () => {}
  beforeEach(() => {
    leave = standInScene()
  })
  afterEach(() => act(() => leave()))

  it('open once the avatar stands in the scene, and close when it goes', async () => {
    act(() => leave())
    browserWith('immersive-vr', 'immersive-ar')
    render(overlay(fakeXR().store))
    const enter = () => ['Enter VR', 'Enter AR'].map((name) => screen.getByRole('button', { name }))

    // A headset shows no tooltips, so the line above the bar says what it is waiting for.
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Waiting for the avatar'))
    for (const button of enter()) {
      expect(button).toBeDisabled()
      expect(button).toHaveAccessibleDescription('Waiting for the avatar')
    }

    act(() => void (leave = standInScene()))
    expect(screen.getByRole('status')).toHaveTextContent('VR and AR ready')
    for (const button of enter()) expect(button).toBeEnabled()

    act(() => leave())
    for (const button of enter()) expect(button).toBeDisabled()
  })

  it('are open where nobody can be shown, as there is still a room to see', async () => {
    act(() => leave())
    const before = AvatarState.get()
    act(() => AvatarState.set((now) => ({ ...now, failedModel: now.selectedModel })))
    browserWith('immersive-vr')
    render(overlay(fakeXR().store))
    expect(await screen.findByText('VR ready')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enter VR' })).toBeEnabled()
    act(() => AvatarState.set(before))
  })

  it('says on a computer that has none why they cannot be pressed', async () => {
    render(overlay(null))
    for (const mode of ['VR', 'AR']) {
      const button = screen.getByRole('button', { name: `Enter ${mode}` })
      expect(button).toBeDisabled()
      expect(button).toHaveAccessibleDescription(`No ${mode} on this device`)
    }
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })

  it('offers on a phone or a tablet only what its browser can do', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }))
    const { unmount } = render(overlay(null))
    await act(async () => {})
    expect(screen.queryByRole('button', { name: /^Enter/ })).toBeNull()
    unmount()

    browserWith('immersive-ar')
    render(overlay(fakeXR().store))
    expect(await screen.findByRole('button', { name: 'Enter AR' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Enter VR' })).toBeNull()
  })

  it.each([
    ['NotAllowedError', 'AR needs your permission to start.'],
    ['NotSupportedError', 'AR could not start this time.']
  ])('says so when a session does not start (%s), until the next try', async (name, said) => {
    browserWith('immersive-ar')
    const enter = vi.fn().mockRejectedValueOnce(new DOMException('', name)).mockResolvedValue(undefined)
    render(overlay(fakeXR(enter).store))
    await screen.findByText('AR ready')
    await userEvent.click(screen.getByRole('button', { name: 'Enter AR' }))
    expect(screen.getByRole('status')).toHaveTextContent(said)

    await userEvent.click(screen.getByRole('button', { name: 'Enter AR' }))
    expect(screen.getByRole('status')).toHaveTextContent('AR ready')
  })

  it('says which of them are ready', async () => {
    browserWith('immersive-vr', 'immersive-ar')
    render(overlay(fakeXR().store))
    expect(await screen.findByText('VR and AR ready')).toBeInTheDocument()
  })

  it('offers the way out in place of the ways in, while a session is on', async () => {
    browserWith('immersive-ar')
    const { store, change } = fakeXR()
    render(overlay(store))
    expect(await screen.findByText('AR ready')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Exit XR' })).toBeNull()

    const end = vi.fn()
    change({ mode: 'immersive-ar', session: { end } })
    expect(screen.getByText('AR is on')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Enter/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Exit XR' }))
    expect(end).toHaveBeenCalledOnce()

    change({ mode: null })
    expect(screen.queryByRole('button', { name: 'Exit XR' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Enter AR' })).toBeEnabled()
  })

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
