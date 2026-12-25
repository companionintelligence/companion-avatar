import { act, renderHook } from '@testing-library/react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { StageState, director, enterStage, leaveStage, setStageStatus, sight } from '../../services/stage'
import { guessAvatarHead, locateAvatarHead } from './avatar/headLocate'
import type { Framing } from './bayFraming'
import { roomName } from './environment/scenes'
import { Onlooker } from './stage/onlooker'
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

it('leaves the camera alone in XR and restores portrait framing when leaving it', () => {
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
  act(() => result.current.frameHead([0, 1.7, 0], [0, 1.7, -0.5]))
  expect(camera.position.toArray()).toEqual([0, 1.6, 0.5])
  rerender({ immersive: false })
  expect(camera.position.toArray()).toEqual([0, 1.7, -0.5])
})

it('follows a phone that is turned while the avatar is loading, and leaves the view alone once it is there', () => {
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

it('drops the landscape composition offset in portrait and keeps the headset centred', () => {
  const camera = new THREE.PerspectiveCamera(50)
  const controls = { current: null }
  const world = { current: new THREE.Group() }
  const { result, rerender } = renderHook(
    ({ shift, xr }) => useCameraFraming(xr ? null : camera, controls, world, standIn, 'room', shift),
    { initialProps: { shift: -0.24, xr: false } }
  )
  act(() => result.current.frameHead([0, 1.4, 0], [0, 1.6, 2.27]))
  act(() => result.current.recenter())
  expect(result.current.target[0]).toBe(-0.24)
  rerender({ shift: 0, xr: false })
  expect(result.current.target[0]).toBe(0)
  rerender({ shift: -0.24, xr: true })
  expect(result.current.target[0]).toBe(0)
})

it('gives the page its own angle of view back when a headset has left its wide one', () => {
  const camera = new THREE.PerspectiveCamera(50)
  const refs = [{ current: null }, { current: new THREE.Group() }] as const
  const { rerender } = renderHook(
    ({ view }: { view: THREE.Camera | null }) => useCameraFraming(view, ...refs, standIn),
    { initialProps: { view: camera as THREE.Camera | null } }
  )
  rerender({ view: null })
  camera.fov = 90
  camera.updateProjectionMatrix()
  rerender({ view: camera })
  expect(camera.fov).toBe(50)
  expect(camera.projectionMatrix.elements[5]).toBeCloseTo(1 / Math.tan((25 * Math.PI) / 180))
})

describe('a view of an avatar that has gone somewhere', () => {
  const square = [-6, 6].flatMap((x) => (x < 0 ? [-6, 6] : [6, -6]).map((z) => ({ x, z })))
  const lens = { half: 0.466, wide: 0.75, near: 2.9, far: 4.2 }
  /** At a counter with its back to the visitor, who looks on from where the scene opened. */
  const atTheCounter = { x: -1, z: -1.2, yaw: Math.PI }

  beforeEach(() => {
    vi.useFakeTimers()
    enterStage({
      floor: { bounds: [square], objects: [], circles: [] },
      start: { x: 0, z: 0, yaw: 0 },
      things: [],
      seats: []
    })
  })
  afterEach(() => {
    leaveStage()
    sight.size = 1
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  const mount = () => {
    const camera = new THREE.PerspectiveCamera(50)
    const orbit = new OrbitControls(camera, document.createElement('div'))
    orbit.minDistance = 0.5
    const [controls, world] = [{ current: orbit }, { current: new THREE.Group() }]
    const onlooker = new Onlooker()
    const { result, rerender } = renderHook(
      ({ shot }: { shot: Framing }) =>
        useCameraFraming(camera, controls, world, standIn, shot, 0, onlooker),
      { initialProps: { shot: 'room' as Framing } }
    )
    act(() => result.current.frameHead([0, 1.4, 0], [0, 1.6, 2.4]))
    /** Frames as the stage runs them. */
    const run = (seconds: number) => {
      for (let i = 0; i < seconds * 60; i++) {
        const { size } = sight
        sight.size += (StageState.get().size - size) / 12
        const at = { ...director.position, head: 1.6 * size, size, active: false }
        onlooker.update(1 / 60, at, camera.position, orbit.target, lens)
        vi.advanceTimersByTime(1000 / 60)
      }
    }
    const pick = (shot: Framing) => {
      rerender({ shot })
      run(1)
    }
    run(0.1)
    return { camera, orbit, world, onlooker, result, run, pick }
  }

  it('is not held back by how far off a visitor could go before', () => {
    const { camera, orbit, result } = mount()
    // They looked at the avatar from close by, with a wall behind them.
    camera.position.set(1, 1.6, 0)
    orbit.maxDistance = 1.1
    act(() => result.current.recenter())
    expect(camera.position.z).toBeCloseTo(2.4)
  })

  it('is taken from the visitor’s own side while the avatar is at something', () => {
    const { camera, pick } = mount()
    director.place(atTheCounter)
    vi.spyOn(director, 'busy', 'get').mockReturnValue(true)
    pick('mid')
    expect(camera.position.z).toBeGreaterThan(atTheCounter.z + 1)
    expect(Math.hypot(camera.position.x + 1, camera.position.z + 1.2)).toBeCloseTo(1.47 * 1.18, 1)
  })

  it('is taken from the visitor’s own side when there is a wall before the avatar’s face', () => {
    const { camera, world, pick } = mount()
    director.place(atTheCounter)
    pick('mid')
    expect(camera.position.z).toBeLessThan(atTheCounter.z - 1)

    const room = new THREE.Group()
    room.name = roomName
    room.add(new THREE.Mesh(new THREE.BoxGeometry(8, 3, 0.1)))
    room.position.set(0, 1.5, -2)
    world.current.add(room)
    world.current.updateMatrixWorld(true)
    camera.position.set(0, 1.6, 2.4)
    pick('upper')
    expect(camera.position.z).toBeGreaterThan(atTheCounter.z + 0.8)
  })

  it('stays what the visitor is watching when the phone is turned, and is the new one after that', () => {
    const { camera, orbit, onlooker, result, run } = mount()
    onlooker.heed({ do: 'stroll' }, camera.position, orbit.target, () => 4)
    director.place(atTheCounter)
    run(3)
    const watching = camera.position.clone()
    act(() => result.current.frameHead([-1, 1.4, -1.2], [-1, 1.6, -4.2]))
    expect(camera.position).toEqual(watching)

    director.place({ x: 0, z: 0, yaw: 0.2 })
    run(1 / 60)
    act(() => result.current.recenter(true))
    const last = camera.position.clone()
    run(1 / 60)
    expect(camera.position.distanceTo(last)).toBeLessThan(0.05)
    run(6)
    camera.position.toArray().forEach((value, i) => expect(value).toBeCloseTo([0, 1.6, 3][i], 2))
    expect(onlooker.managing).toBe(false)
  })

  it('is from the place for the size that the avatar has been told to be, and may still be growing to', () => {
    const { camera, result } = mount()
    setStageStatus({ size: 0.5 })
    act(() => result.current.recenter())
    expect(camera.position.distanceTo(new THREE.Vector3(0, 0.8, 1.2))).toBeCloseTo(0, 9)
  })

  it.each([false, true])('comes as near a growing avatar as the controls let it, gliding: %s', (glide) => {
    const { camera, result, run } = mount()
    act(() => result.current.frameHead([0, 1.6, 0], [0, 1.6, 0.3]))
    sight.size = 0.5
    act(() => result.current.recenter(glide))
    run(glide ? 6 : 0)
    const [x, y, z] = camera.position.toArray()
    expect(Math.hypot(x, y - 1.6, z - 0.5)).toBeLessThan(0.01)
  })

  it('ends on the face of an avatar that grows or shrinks while it glides', () => {
    const [still, changing] = [mount(), mount()]
    still.pick('head')
    sight.size = 1.6
    changing.pick('head')
    changing.run(1)
    expect(changing.orbit.target.distanceTo(still.orbit.target)).toBeLessThan(0.01)
    expect(changing.camera.position.distanceTo(still.camera.position)).toBeLessThan(0.01)
  })

  it('leaves the camera to an order that begins while it glides', () => {
    const { camera, orbit, onlooker, pick, run } = mount()
    pick('full')
    pick('head')
    const close = camera.position.z
    expect(close).toBeLessThan(1)
    onlooker.heed({ do: 'stroll' }, camera.position, orbit.target, () => 4)
    run(4)
    expect(camera.position.z).toBeCloseTo(2.9, 1)
  })
})
