import { cleanup, renderHook } from '@testing-library/react'
import type { RootState } from '@react-three/fiber'
import { Group } from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { director, sight } from '../../../services/stage'
import { hands } from './link'
import { useHands } from './useHands'

type Frame = (state: RootState, dt: number, frame?: XRFrame) => void
const scene = vi.hoisted(() => ({ tick: undefined as unknown, session: { inputSources: [] as unknown[] } }))
vi.mock('@react-three/fiber', () => ({ useFrame: (tick: Frame) => (scene.tick = tick) }))
vi.mock('@react-three/xr', () => ({
  useXR: (pick: (state: object) => unknown) => pick({ session: scene.session, originReferenceSpace: {} })
}))

type Spot = [number, number, number]
/** Every space here is only the spot that it is at, in the headset's own frame. */
const pose = ([x, y, z]: Spot) => ({ transform: { position: { x, y, z } } })
const frame = { getPose: pose, getJointPose: pose } as unknown as XRFrame
const pad = () => ({ hapticActuators: [{ pulse: vi.fn() }] })
const controller = (grip: Spot, gamepad = pad()) => ({ gripSpace: grip, gamepad })
const bare = (palm: Spot) => ({
  gripSpace: [9, 9, 9],
  hand: new Map([['middle-finger-metacarpal', palm]]),
  gamepad: { hapticActuators: [] }
})
const felt = ({ gamepad }: ReturnType<typeof controller>) => gamepad.hapticActuators[0].pulse.mock.calls

/** The visitor's hands, one frame later. The headset's own origin is two metres back in the scene. */
function follow(...sources: object[]) {
  const origin = new Group()
  origin.position.z = 2
  scene.session.inputSources = sources
  cleanup()
  renderHook(() => useHands({ current: origin }))
  ;(scene.tick as Frame)({} as RootState, 0.016, frame)
}

beforeEach(() => {
  sight.palm = { x: 0.2, y: 1.3, z: 1 }
})
afterEach(() => {
  sight.palm = undefined
})

it('finds a palm at the grip of a controller and in the middle of a bare hand, in the scene', () => {
  follow(controller([-0.3, 1, -0.4]), bare([0.3, 1.1, -0.5]))
  expect(hands.map((hand) => hand.toArray().map((n) => +n.toFixed(3)))).toEqual([
    [-0.3, 1, 1.6],
    [0.3, 1.1, 1.5]
  ])
})

it('finds none where nothing is held, as with a finger on a phone or a look', () => {
  follow({ gripSpace: undefined })
  expect(hands).toHaveLength(0)
})

it('taps the hand that has met the avatar’s, and not the other one', () => {
  const [left, right] = [controller([-0.4, 0.9, -0.2]), controller([0.21, 1.3, -1])]
  follow(left, right)
  director.onEvent({ type: 'met', way: 'five' })
  expect(felt(right)).toHaveLength(1)
  expect(felt(left)).toHaveLength(0)

  follow(controller([0.2, 1.32, -1.02], left.gamepad), controller([0.5, 0.9, -0.2], right.gamepad))
  director.onEvent({ type: 'met', way: 'shake' })
  expect(felt(left)).toHaveLength(1)
  expect(felt(right)).toHaveLength(1)
})

it('needs nothing to feel in a bare hand', () => {
  follow(controller([-0.4, 0.9, -0.2]), bare([0.2, 1.3, -1]))
  expect(() => director.onEvent({ type: 'met', way: 'five' })).not.toThrow()
})
