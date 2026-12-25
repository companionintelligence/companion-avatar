import { act, renderHook } from '@testing-library/react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { describe, expect, it } from 'vitest'

import { guessAvatarHead, locateAvatarHead } from './avatar/headLocate'
import { useCameraFraming } from './useCameraFraming'

/** Where the hall is seen from while an avatar is loading, in a wide window and on an upright phone. */
const standIn = guessAvatarHead({ isVRM: false, cameraDistance: 1.25, cameraTargetDrop: 0.2 })
const upright = guessAvatarHead({ isVRM: false, cameraDistance: 1.35, cameraTargetDrop: -0.07 })

/** An avatar with its head 1.6 m up and its eyes on the side it faces: +z for a GLB, -z for a VRM. */
const avatarFacing = (facing: 1 | -1) => {
  const avatar = new THREE.Object3D()
  const head = new THREE.Bone()
  head.position.y = 1.6
  avatar.add(head)
  for (const [name, x] of [['LeftEye', 0.03], ['RightEye', -0.03]] as const) {
    const eye = new THREE.Bone()
    eye.name = name
    eye.position.set(x, 0.07, 0.08 * facing)
    head.add(eye)
  }
  return { avatar, head, isVRM: facing === -1 }
}

/** The hook over a real camera and real OrbitControls, set up as Scene3D sets up drei's. */
const scene = () => {
  const camera = new THREE.PerspectiveCamera(50)
  const canvas = document.body.appendChild(document.createElement('div'))
  Object.defineProperty(canvas, 'clientHeight', { value: 800 })
  canvas.setPointerCapture = () => {}
  canvas.releasePointerCapture = () => {}
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true
  controls.minDistance = 1
  controls.maxDistance = 10
  const world = new THREE.Group()
  const controlsRef = { current: controls }
  const worldRef = { current: world }
  const { result } = renderHook(() => useCameraFraming(camera, controlsRef, worldRef, standIn))

  /** Head found, as AvatarModel reports it for the avatar standing in the world group. */
  const open = ({ avatar, head, isVRM }: ReturnType<typeof avatarFacing>) => {
    world.add(avatar)
    world.updateMatrixWorld(true)
    const found = locateAvatarHead(avatar, head, { isVRM, cameraDistance: 0.5, cameraTargetDrop: 0 })
    act(() => result.current.frameHead(found.cameraTarget, found.cameraPosition))
  }
  /** A drag across the canvas that ends moving, so damping goes on turning the camera. */
  const flick = () => {
    const pointer = (type: string, clientX: number) =>
      new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', button: 0, clientX, clientY: 400, bubbles: true })
    canvas.dispatchEvent(pointer('pointerdown', 100))
    document.dispatchEvent(pointer('pointermove', 250))
    document.dispatchEvent(pointer('pointerup', 250))
  }
  /** Recenter, then the frames drei goes on running. */
  const recenter = () => {
    act(() => result.current.recenter())
    for (let frame = 0; frame < 200; frame++) controls.update()
  }
  /** Where the camera is and what it looks at, to the tenth of a millimetre. */
  const view = () =>
    [...camera.position.toArray(), ...controls.target.toArray()].map((value) => Math.round(value * 1e4) / 1e4 + 0)

  return { camera, world, open, flick, recenter, view }
}

describe('camera framing', () => {
  it.each([
    ['a GLB avatar', 1],
    ['a VRM avatar', -1]
  ] as const)('brings Recenter back to the view %s opened on, in front of its face', (_label, facing) => {
    const { camera, open, flick, recenter, view } = scene()
    open(avatarFacing(facing))
    const opened = view()
    expect(Math.sign(camera.position.z)).toBe(facing)

    // Twice: the second time the view the hook holds has not changed, and the camera must still move.
    for (let round = 0; round < 2; round++) {
      flick()
      expect(view()).not.toEqual(opened)
      recenter()
      expect(view()).toEqual(opened)
    }
  })

  it('brings an avatar chosen while enlarged back to its head at scale 1', () => {
    const atScaleOne = scene()
    atScaleOne.open(avatarFacing(1))

    const enlarged = scene()
    enlarged.world.scale.setScalar(1.2)
    enlarged.open(avatarFacing(1))
    expect(enlarged.view()).not.toEqual(atScaleOne.view())

    enlarged.world.scale.setScalar(1) // as Recenter does
    enlarged.recenter()
    expect(enlarged.view()).toEqual(atScaleOne.view())
  })

  it('goes back to the view it opened on while no head has been found', () => {
    const { flick, recenter, view } = scene()
    const opened = view()
    flick()
    recenter()
    expect(view()).toEqual(opened)
    expect(opened).toEqual([0, 1.6, 1.25, 0, 1.4, 0])
  })
})

it('does not move the room when an avatar of ordinary height appears in an upright window', () => {
  const camera = new THREE.PerspectiveCamera()
  const { result } = renderHook(() =>
    useCameraFraming(camera, { current: null }, { current: new THREE.Group() }, upright)
  )
  const before = [camera.position.toArray(), camera.quaternion.toArray()]
  act(() => result.current.recenter())
  expect([camera.position.toArray(), camera.quaternion.toArray()]).toEqual(before)
  // As the machine room films a head at 1.6 m on a phone: from 1.35 m away, looking 0.07 m above it
  act(() => result.current.frameHead([0, 1.67, 0], [0, 1.6, 1.35]))
  expect(camera.position.toArray()).toEqual(before[0])
  camera.quaternion.toArray().forEach((value, at) => expect(value).toBeCloseTo(before[1][at], 9))
})

it('keeps XR at floor height on recenter and restores portrait framing when leaving XR', () => {
  const camera = new THREE.PerspectiveCamera()
  const controls = { current: null }
  const world = { current: new THREE.Group() }
  const { result, rerender } = renderHook(
    ({ immersive }) => useCameraFraming(immersive ? null : camera, controls, world, standIn),
    { initialProps: { immersive: false } }
  )
  act(() => result.current.frameHead([0, 1.6, 0], [0, 1.6, 0.5]))
  rerender({ immersive: true })
  act(() => result.current.recenter())
  expect(result.current.origin.position).toEqual([0, 0, 1.8])
  act(() => result.current.frameHead([0, 1.7, 0], [0, 1.7, -0.5]))
  expect(camera.position.toArray()).toEqual([0, 1.6, 0.5])
  expect(result.current.origin.position[2]).toBeCloseTo(-1.8)
  rerender({ immersive: false })
  expect(camera.position.toArray()).toEqual([0, 1.7, -0.5])
})

it('drops the landscape composition offset in portrait and keeps the headset centred', () => {
  const camera = new THREE.PerspectiveCamera(50)
  const controls = { current: null }
  const world = { current: new THREE.Group() }
  const { result, rerender } = renderHook(
    ({ shift, xr }) => useCameraFraming(xr ? null : camera, controls, world, standIn, {}, shift),
    { initialProps: { shift: -0.24, xr: false } }
  )
  act(() => result.current.frameHead([0, 1.4, 0], [0, 1.6, 2.27]))
  act(() => result.current.recenter())
  expect(result.current.target[0]).toBe(-0.24)
  expect(result.current.origin.position[0]).toBe(0)
  rerender({ shift: 0, xr: false })
  expect(result.current.target[0]).toBe(0)
  rerender({ shift: -0.24, xr: true })
  expect(result.current.target[0]).toBe(0)
  expect(result.current.origin.rotation[1]).toBe(0)
})

it('follows a phone that is turned while the avatar is loading, and only the avatar once it is there', () => {
  const camera = new THREE.PerspectiveCamera()
  const [controls, world] = [{ current: null }, { current: new THREE.Group() }]
  const { result, rerender } = renderHook(({ view }) => useCameraFraming(camera, controls, world, view), {
    initialProps: { view: standIn }
  })
  rerender({ view: upright })
  expect(camera.position.toArray()).toEqual(upright.cameraPosition)
  expect(result.current.target).toEqual(upright.cameraTarget)

  act(() => result.current.frameHead([0, 1.5, 0], [0, 1.5, 1.35]))
  rerender({ view: standIn })
  expect(camera.position.toArray()).toEqual([0, 1.5, 1.35])
})
