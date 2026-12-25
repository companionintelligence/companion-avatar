import { act, render, waitFor } from '@testing-library/react'
import { Canvas, useThree } from '@react-three/fiber'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PerspectiveCamera } from 'three'

import { desktopCamera } from './guideRenderer'

const SIZE = { x: 0, y: 0, top: 0, left: 0, right: 1280, bottom: 720, width: 1280, height: 720 }

beforeEach(() => {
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
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('has one camera with the shape of the window, though the canvas renders again before its renderer is there', async () => {
  const ready = Promise.withResolvers<object>()
  const asked = vi.fn(() => ready.promise)
  const camera = desktopCamera()
  let seen: PerspectiveCamera | undefined
  const Look = () => {
    seen = useThree((state) => state.camera) as PerspectiveCamera
    return null
  }
  const page = () => (
    <Canvas gl={asked as never} camera={camera} frameloop="never">
      <Look />
    </Canvas>
  )

  const { rerender } = render(page())
  await waitFor(() => expect(asked).toHaveBeenCalledTimes(1), { timeout: 4_000 })
  rerender(page())
  await waitFor(() => expect(asked).toHaveBeenCalledTimes(2))
  await act(async () =>
    ready.resolve({
      render: () => {},
      setSize: () => {},
      setPixelRatio: () => {},
      shadowMap: {},
      xr: { addEventListener: () => {}, removeEventListener: () => {}, setAnimationLoop: () => {} }
    })
  )

  await waitFor(() => expect(seen).toBe(camera))
  expect(camera.aspect).toBeCloseTo(SIZE.width / SIZE.height)
})
