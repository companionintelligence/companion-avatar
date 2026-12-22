import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useSimpleStore } from '@hexafield/simple-store/react'
import {
  Matrix4,
  Raycaster,
  Vector3,
  type DirectionalLight,
  type Group,
  type Mesh,
  type PerspectiveCamera
} from 'three'
import { delta as turnBetween, distance, wholeBody, type Action } from '@ci-avatar/engine/walk'
import { ConversationStatusState } from '../../../services/conversation/conversationStatus'
import {
  StageState,
  aimed,
  director,
  enterStage,
  leaveStage,
  onStageEvent,
  sensedFloor,
  setStageStatus,
  sight,
  stick
} from '../../../services/stage'
import { setEars, setVoicePosition } from '../../../services/tts/audioGraph'
import { AvatarState } from '../avatar/avatarState'
import { avatarName, roomName, type SceneSpec } from '../environment/scenes'
import { stageAnchors } from './anchors'
import type { Onlooker } from './onlooker'
import { FootShadow, GoalMark, StudioFloor } from './StageMarks'
import { StageTouch } from './StageTouch'
import { useArrowKeys } from './useArrowKeys'

/** The part of OrbitControls that is moved along with the avatar. */
interface ViewControls {
  target: Vector3
  addEventListener: (type: 'start', listener: () => void) => void
  removeEventListener: (type: 'start', listener: () => void) => void
}

interface StageProps {
  scene: SceneSpec
  /** How big the page wants its avatar, against life. */
  life: number
  inXR: boolean
  portrait: boolean
  world: RefObject<Group | null>
  controls: RefObject<ViewControls | null>
  onlooker: Onlooker
  /** Bring the opening view back to the avatar. */
  recenter: (glide?: boolean) => void
  headHeight: () => number
  /** The light that casts the avatar's shadow, and what it falls on. Both go where the avatar goes. */
  light: RefObject<DirectionalLight | null>
  shadow: RefObject<Mesh | null>
  /** The avatar. */
  children: ReactNode
}

/** Orders that take the avatar somewhere worth stepping back to watch. */
const roams: readonly Action['do'][] = ['go', 'show', 'use', 'there', 'explore', 'side', 'ahead', 'sit']
/** From here the whole body fits, with room to move, metres. */
const wide = { landscape: 2.9, portrait: 3.2 }
/** How near a wall the camera may back up to, metres. */
const elbow = 0.35
/** Seconds of quiet after a dance before the camera goes back to where it was. */
const settle = 1.2

const sun = [3, 5, 5] as const

/**
 * Where the avatar lives in a scene. It runs the director, stands the avatar where the director has it, tells
 * the avatar where the visitor is, and on a flat screen keeps the avatar in the picture.
 */
export function Stage({
  scene,
  life,
  inXR,
  portrait,
  world,
  controls,
  onlooker,
  recenter,
  headHeight,
  light,
  shadow,
  children
}: StageProps) {
  const mover = useRef<Group>(null)
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  useArrowKeys()

  // A new scene, a new character and a new kind of visitor each start from the scene's own mark. This is a
  // layout effect because the avatar measures its head, for the camera, in an ordinary one.
  const { stage } = scene
  useLayoutEffect(() => {
    enterStage(stage)
    onlooker.reset()
    sight.life = life
    sight.size = life * StageState.get().size
    mover.current?.position.set(stage.start.x, 0, stage.start.z)
    mover.current?.rotation.set(0, stage.start.yaw, 0)
    mover.current?.scale.setScalar(sight.size)
    mover.current?.updateWorldMatrix(true, true)
  }, [stage, selectedModel, inXR, life, onlooker])
  useLayoutEffect(() => leaveStage, [])

  const away = wide[portrait ? 'portrait' : 'landscape']
  const camera = useThree((state) => state.camera)
  const ray = useRef(new Raycaster()).current
  /** Step back this far, or as far as the wall behind the camera allows. */
  const stepBack = useCallback(
    (wanted: number) => {
      const walls = world.current?.getObjectByName(roomName)
      const view = controls.current
      if (walls && view) {
        ray.ray.origin.set(view.target.x, camera.position.y, view.target.z)
        ray.ray.direction.subVectors(camera.position, ray.ray.origin).normalize()
        ray.far = wanted + elbow
        const [wall] = ray.intersectObject(walls, true)
        if (wall) wanted = Math.min(wanted, wall.distance - elbow)
      }
      onlooker.stepBack(wanted)
    },
    [camera, controls, onlooker, ray, world]
  )
  /** Seconds since a gesture that the camera stepped back for ended. Undefined when it did not. */
  const watched = useRef<number>(undefined)
  useEffect(
    () =>
      onStageEvent((event) => {
        if (event.type === 'perform' && wholeBody.includes(event.move)) {
          if (!onlooker.managing) watched.current = 0
          stepBack(away * sight.size)
        }
        if (event.type === 'done' && event.action.do === 'home' && !inXR) recenter(true)
      }),
    [away, inXR, onlooker, recenter, stepBack]
  )
  useEffect(() => {
    const view = controls.current
    if (inXR || !view) return
    const taken = () => {
      onlooker.letGo()
      watched.current = undefined
    }
    view.addEventListener('start', taken)
    return () => view.removeEventListener('start', taken)
  }, [controls, inXR, onlooker])

  const order = useRef<Action>(undefined)
  const heading = useRef(Math.PI)
  const scratch = useRef({
    stage: new Matrix4(),
    eye: new Vector3(),
    ahead: new Vector3(),
    up: new Vector3()
  }).current

  // Before the camera controls and the avatar's own layers, which all start from where this puts them.
  useFrame(({ camera }, dt) => {
    const group = world.current
    const body = mover.current
    if (!group || !body) return

    // The visitor, in the scene's own metres.
    group.updateWorldMatrix(true, false)
    if (!inXR) camera.updateWorldMatrix(true, false)
    const { eye, ahead, up } = scratch
    const inStage = scratch.stage.copy(group.matrixWorld).invert()
    eye.setFromMatrixPosition(camera.matrixWorld)
    ahead.set(0, 0, -1).transformDirection(camera.matrixWorld)
    if (scene.room) setEars(eye, ahead, up.set(0, 1, 0).transformDirection(camera.matrixWorld))
    eye.applyMatrix4(inStage)
    ahead.transformDirection(inStage)
    Object.assign(sight.visitor, { x: eye.x, y: eye.y, z: eye.z })
    // Looking straight down has no heading, and keeps the last one.
    if (Math.hypot(ahead.x, ahead.z) > 0.1) heading.current = Math.atan2(ahead.x, ahead.z)

    // The avatar.
    director.solid = inXR
    director.steer(stick.right, stick.forward, dt)
    director.tick(dt, {
      viewer: { x: eye.x, z: eye.z },
      look: heading.current,
      area: sensedFloor(),
      aim: aimed(),
      talking: ConversationStatusState.get().status === 'speaking'
    })
    const { position, yaw, walker, current } = director
    const less = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const size = life * StageState.get().size
    const growing = Math.abs(size - sight.size) > 1e-3
    sight.life = life
    sight.size = growing && !less ? sight.size + (size - sight.size) * Math.min(1, dt * 5) : size
    body.position.set(position.x, 0, position.z)
    body.rotation.y = yaw
    body.scale.setScalar(sight.size)
    setStageStatus({
      ready: true,
      text: director.status,
      busy: director.busy || director.steering,
      seated: director.posture !== 'stand',
      following: walker.mode === 'Follow',
      using: director.using,
      away: distance(position, stage.start) > 0.3 || Math.abs(turnBetween(yaw, stage.start.yaw)) > 0.6
    })

    const { now } = stageAnchors(group)
    if (scene.room) setVoicePosition([now.x, headHeight(), now.z], 0.05)
    if (light.current) {
      light.current.position.set(now.x + sun[0], sun[1], now.z + sun[2])
      light.current.target.position.set(now.x, 0, now.z)
      light.current.target.updateMatrixWorld()
    }
    if (shadow.current) shadow.current.position.set(now.x, shadow.current.position.y, now.z)

    // The camera.
    const view = controls.current
    if (inXR || !view) return
    const scale = group.scale.x * sight.size
    if (order.current !== current || director.steering) {
      order.current = current
      const spins = current?.do === 'perform' && current.move === 'spin'
      if (director.steering || (current && (roams.includes(current.do) || spins))) {
        // A walk leaves the spot the close-up was for. A turn on the spot comes back to it.
        watched.current = spins && !onlooker.managing ? 0 : undefined
        if (!onlooker.managing) stepBack(away * scale)
      }
    }
    onlooker.update(
      dt,
      { x: now.x, z: now.z, head: headHeight(), active: director.moving || director.steering || growing },
      camera.position,
      view.target,
      {
        half: Math.tan((((camera as PerspectiveCamera).fov ?? 50) * Math.PI) / 360),
        far: Math.max(4.2, away * 1.45) * scale,
        jump: less
      }
    )
    if (watched.current !== undefined) {
      if (director.busy || sight.gesturing) watched.current = 0
      else if ((watched.current += dt) > settle) {
        watched.current = undefined
        recenter(true)
      }
    }
  }, -2)

  return (
    <>
      <StageTouch stage={stage} />
      <GoalMark />
      {!scene.room && !inXR && <StudioFloor />}
      <group ref={mover} name={avatarName}>
        {scene.softShadow && <FootShadow />}
        {children}
      </group>
    </>
  )
}
