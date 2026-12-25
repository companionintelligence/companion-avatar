import { act, renderHook } from '@testing-library/react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { afterEach, expect, it, vi } from 'vitest'
import { guessAvatarHead } from './avatar/headLocate'
import type { Framing } from './bayFraming'
import { useCameraFraming } from './useCameraFraming'

/** Where Bay 07 is seen from while June is loading, in a wide window. */
const standIn = guessAvatarHead({ isVRM: false, cameraDistance: 2.27, cameraTargetDrop: 0.195 })

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function mount() {
  vi.useFakeTimers()
  const camera = new THREE.PerspectiveCamera(50)
  const orbit = new OrbitControls(camera, document.createElement('div'))
  orbit.minDistance = 0.5
  orbit.enableDamping = true
  const controls = { current: orbit }
  const world = { current: new THREE.Group() }
  const { result, rerender, unmount } = renderHook(
    ({ shot, xr }: { shot: Framing; xr: boolean }) => useCameraFraming(
      xr ? null : camera, controls, world, standIn,
      { environment: 'retrofutura', bayFraming: shot }, -0.24
    ),
    { initialProps: { shot: 'room' as Framing, xr: false } }
  )
  act(() => result.current.frameHead([0, 1.405, 0], [0, 1.6, 2.27]))
  const select = (shot: Framing, xr = false) => rerender({ shot, xr })
  return { camera, orbit, select, result, unmount }
}

it('moves the camera and orbit pivot together and replaces a pending shot from its current position', () => {
  const { camera, orbit, select, result } = mount()
  const origin = result.current.origin
  select('head')
  expect(camera.position.z).toBeCloseTo(2.27)
  vi.advanceTimersByTime(280)
  expect(camera.position.z).toBeCloseTo(1.5, 0)
  expect(orbit.target.x).toBeGreaterThan(-0.24)
  const halfway = camera.position.clone()
  select('upper')
  expect(camera.position.distanceTo(halfway)).toBeLessThan(0.001)
  vi.advanceTimersByTime(700)
  expect(camera.position.z).toBeCloseTo(1.04)
  expect(orbit.target.y).toBeCloseTo(1.45)
  expect(result.current.origin).toEqual(origin)
  expect(orbit.enableDamping).toBe(true)
  act(() => result.current.recenter())
  expect(camera.position.z).toBeCloseTo(1.04)
  select('room')
  vi.advanceTimersByTime(700)
  expect(camera.position.z).toBeCloseTo(2.27)
  expect(orbit.target.x).toBeCloseTo(-0.24)
})

it('yields to a manual gesture and cancels pending motion on XR entry and unmount', () => {
  const { camera, orbit, select, unmount } = mount()
  select('head')
  vi.advanceTimersByTime(160)
  orbit.dispatchEvent({ type: 'start' })
  const interrupted = camera.position.clone()
  vi.advanceTimersByTime(800)
  expect(camera.position).toEqual(interrupted)
  select('full')
  vi.advanceTimersByTime(160)
  select('full', true)
  const parked = camera.position.clone()
  select('mid', true)
  vi.advanceTimersByTime(800)
  expect(camera.position).toEqual(parked)
  select('mid')
  expect(camera.position.z).toBeCloseTo(1.47)
  select('head')
  unmount()
  vi.advanceTimersByTime(800)
  expect(camera.position.z).toBeCloseTo(1.47)
})

it('cuts instead of passing through the avatar or ignoring reduced motion', () => {
  const { camera, select } = mount()
  camera.position.z *= -1
  select('head')
  expect(camera.position.z).toBeCloseTo(0.73)
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') }))
  select('room')
  expect(camera.position.z).toBeCloseTo(2.27)
})
