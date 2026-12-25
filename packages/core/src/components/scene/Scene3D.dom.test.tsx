import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { use } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { AppConfigState, initialAppConfig, useAppConfig } from '../../app/appConfig'
import { createFakeMicrophone, createFakeVad, flush } from '../../services/vad/micVad.fake'
import type { MicStreamHooks } from '../../services/vad/micVadController'
import { useVADService } from '../../services/vad/vadService'
import { ControlPanel } from '../control/ControlPanel'
import { Scene3D } from './Scene3D'
import { sceneConfig } from './sceneTypes'

const light = vi.hoisted(() => ({ renders: 0, loading: new Promise<never>(() => {}) }))
vi.mock('./avatar/AvatarModel', () => ({ AvatarModel: () => null }))
vi.mock('./environment/StudioEnvironment', async (original) => ({
  ...(await original<typeof import('./environment/StudioEnvironment')>()),
  StudioEnvironment: () => {
    light.renders += 1
    return use(light.loading)
  }
}))
// On localhost the scene starts a WebXR emulator, except in a native shell.
vi.mock('../../config/nativeShell', async (original) => ({
  ...(await original<typeof import('../../config/nativeShell')>()),
  isNativeShell: () => true
}))
vi.mock('./rendering/RendererConfig', async (original) => ({
  ...(await original<typeof import('./rendering/RendererConfig')>()),
  // R3F takes a finished renderer in place of the options for one, so the canvas needs no WebGL.
  createWebGLContext: () => ({ render: () => {}, setSize: () => {}, setPixelRatio: () => {}, xr: { getCamera: () => null } })
}))
const library = vi.hoisted(() => ({ create: vi.fn() }))
vi.mock('@ricky0123/vad-web', () => ({ MicVAD: { new: library.create } }))
vi.mock('../../services/vad/vadAssets', () => ({ vadAssetPaths: () => ({ baseAssetPath: '/vad/', onnxWASMBasePath: '/vad/' }) }))

const SIZE = { x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 720, width: 1280, height: 720 }

let mic: ReturnType<typeof createFakeMicrophone>

beforeEach(() => {
  mic = createFakeMicrophone()
  library.create.mockImplementation(async (streams: MicStreamHooks) => createFakeVad(streams))
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: mic.openStream } })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    getParameter: () => 4096,
    getExtension: () => null
  } as unknown as null)
  // The canvas starts once it has been measured.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ ...SIZE, toJSON: () => SIZE })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private readonly measured: () => void) {}
      observe = () => queueMicrotask(this.measured)
      unobserve = () => {}
      disconnect = () => {}
    }
  )
})

afterEach(() => {
  act(() => AppConfigState.set(initialAppConfig))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const studio = { ...sceneConfig, environment: 'none' as const }

/** The real scene, Mic button and voice detector, joined by the app's settings as in the apps. */
const Page = () => {
  const config = useAppConfig()
  useVADService({ config: { microphoneEnabled: config.microphone } })
  return (
    <>
      <Scene3D sceneConfig={studio} webGPUEnabled={false} />
      <ControlPanel config={config} isRecording={config.microphone} handleAppStateChange={AppConfigState.set} isVisible />
    </>
  )
}

// R3F passes a wait inside its canvas on to the page around it, and React can then hold back a change on that page.
it('starts the microphone at a tap on Mic while the scene is still loading, and stops it at the next tap', async () => {
  render(<Page />)
  await waitFor(() => expect(light.renders).toBeGreaterThan(0), { timeout: 4_000 })
  await act(async () => {
    for (let i = 0; i < 5; i += 1) await flush()
  })

  const button = screen.getByRole('button', { name: 'Mic' })
  await userEvent.click(button)
  expect(button).toHaveAttribute('aria-pressed', 'true')
  await waitFor(() => expect(mic.live()).toBe(1))

  await userEvent.click(button)
  expect(button).toHaveAttribute('aria-pressed', 'false')
  await waitFor(() => expect(mic.live()).toBe(0))
})
