import { useFrame, useThree } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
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
import { playClap } from '../../../services/stage/clap'
import { setEars, setVoicePosition } from '../../../services/tts/audioGraph'
import { AvatarState } from '../avatar/avatarState'
import { isOrbAvatarSource } from '../avatar/orb/orbCatalog'
import { avatarName, roomName, type SceneSpec } from '../environment/scenes'
import { handTurn, hands, hold } from '../xr/link'
import { stageAnchors } from './anchors'
import type { Onlooker } from './onlooker'
import { FootShadow, GoalMark, StudioFloor } from './StageMarks'
import { AvatarTouch, StageTouch } from './StageTouch'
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
const roams: readonly Action['do'][] = [
  'go',
  'show',
  'use',
  'touch',
  'fetch',
  'tour',
  'resume',
  'there',
  'explore',
  'stroll',
  'round',
  'orbit',
  'aside',
  'side',
  'ahead',
  'sit'
]
/** Orders done on the spot that a close-up would miss. The camera steps back for them, and then comes back. */
const onTheSpot = (action: Action) =>
  ['point', 'raise', 'hand'].includes(action.do) ||
  (action.do === 'glance' && !!action.arm) ||
  (action.do === 'perform' && action.move === 'spin')
/** From here the whole body fits, with room to move, metres. */
const wide = { landscape: 2.9, portrait: 3.2 }
/** How near a wall the camera may back up to, metres. */
const elbow = 0.35
/** Seconds between two looks at the wall behind the camera while it steps back from somebody coming nearer. */
const glances = 0.12
/** How much of the upper half of the picture nothing lies over. */
const clear = { landscape: 0.88, portrait: 0.72 }
/** Seconds of quiet after a dance before the camera goes back to where it was. */
const settle = 1.2
/** How near two palms come before they have met, metres. */
const clapped = 0.14

const sun = [3, 5, 5] as const

/**
 * Where the avatar lives in a scene. It runs the director, stands the avatar where the director has it,
 * tells the avatar where the visitor is, and on a flat screen keeps the avatar in the picture.
 *
 * In augmented reality the scene is the visitor's own room. The headset's side fills that stage in, and
 * there is no avatar in it until it has been given a place.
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
  const real = useXR((state) => state.mode === 'immersive-ar')
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  useArrowKeys()

  // A new scene, a new character and a new kind of visitor each start from the scene's own mark, or in the
  // visitor's room from where the last one was put. This is a layout effect because the avatar measures its
  // head, for the camera, in an ordinary one.
  const { stage } = scene
  useLayoutEffect(() => {
    const here = real ? director.stage : stage
    enterStage(here)
    onlooker.reset()
    sight.life = life
    sight.size = life * StageState.get().size
    mover.current?.position.set(here.start.x, 0, here.start.z)
    mover.current?.rotation.set(0, here.start.yaw, 0)
    mover.current?.scale.setScalar(sight.size)
    mover.current?.updateWorldMatrix(true, true)
  }, [stage, selectedModel, inXR, real, life, onlooker])
  useLayoutEffect(() => leaveStage, [])

  /** Whether a voice comes from somewhere. On a flat screen without a room there is nowhere for it to be. */
  const placed = scene.room || inXR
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
        if (event.type === 'met' && event.way === 'five') playClap(placed ? sight.palm : undefined)
      }),
    [away, inXR, onlooker, placed, recenter, stepBack]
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
    hand: new Vector3(),
    ahead: new Vector3(),
    up: new Vector3(),
    shown: new Vector3(),
    glanced: 0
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
    if (placed) setEars(eye, ahead, up.set(0, 1, 0).transformDirection(camera.matrixWorld))
    eye.applyMatrix4(inStage)
    ahead.transformDirection(inStage)
    Object.assign(sight.visitor, { x: eye.x, y: eye.y, z: eye.z })
    // Looking straight down has no heading, and keeps the last one.
    if (Math.hypot(ahead.x, ahead.z) > 0.1) heading.current = Math.atan2(ahead.x, ahead.z)

    // The avatar. It has no place in a real room until it is given one, and stands still while the headset
    // has lost its own.
    const here = !real || StageState.get().ready
    director.solid = inXR
    if (here && hold.moves()) {
      const { palm } = sight
      const met = (hand: Vector3) =>
        palm && scratch.hand.copy(hand).applyMatrix4(inStage).distanceTo(palm) < clapped
      director.steer(stick.right, stick.forward, dt)
      director.tick(dt, {
        viewer: { x: eye.x, z: eye.z },
        look: heading.current,
        area: sensedFloor(),
        aim: aimed(),
        talking: ConversationStatusState.get().status === 'speaking',
        gesturing: sight.gesturing,
        hands: hands.length > 0,
        met: hands.some(met)
      })
      handTurn.tick(dt)
    }
    const { position, yaw, walker, current } = director
    const { start } = director.stage
    const less = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const size = life * StageState.get().size
    const growing = Math.abs(size - sight.size) > 1e-3
    sight.life = life
    sight.size = growing && !less ? sight.size + (size - sight.size) * Math.min(1, dt * 5) : size
    body.visible = here
    body.position.set(position.x, 0, position.z)
    body.rotation.y = yaw
    body.scale.setScalar(sight.size)
    setStageStatus({
      ready: here,
      text: director.status,
      busy: director.busy || director.steering,
      seated: director.posture !== 'stand',
      following: walker.mode === 'Follow',
      paused: !!director.paused,
      using: director.using,
      away: distance(position, start) > 0.3 || Math.abs(turnBetween(yaw, start.yaw)) > 0.6
    })

    const { now } = stageAnchors(group)
    if (placed) setVoicePosition([now.x, headHeight(), now.z], 0.05)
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
      const stays = !!current && onTheSpot(current)
      if (director.steering || (current && roams.includes(current.do)) || stays) {
        // A walk leaves the spot the close-up was for. A turn or a raised hand does not.
        watched.current = stays && !onlooker.managing ? 0 : undefined
        if (!onlooker.managing) stepBack(away * scale)
      }
    }
    if (onlooker.stepping && (scratch.glanced += dt) > glances) {
      scratch.glanced = 0
      stepBack(away * scale)
    }
    const { fov = 50, aspect = 1 } = camera as PerspectiveCamera
    const half = Math.tan((fov * Math.PI) / 360)
    onlooker.update(
      dt,
      {
        x: now.x,
        z: now.z,
        head: headHeight(),
        active: director.moving || director.steering || growing,
        floats: isOrbAvatarSource(selectedModel),
        shows: director.showing && scratch.shown.fromArray(director.showing).applyMatrix4(group.matrixWorld)
      },
      camera.position,
      view.target,
      {
        half,
        wide: half * aspect,
        top: clear[portrait ? 'portrait' : 'landscape'],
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
      {!real && <StageTouch stage={stage} inXR={inXR} headHeight={headHeight} />}
      <GoalMark />
      {!scene.room && !real && <StudioFloor always={inXR} />}
      <group ref={mover} name={avatarName}>
        {(scene.softShadow || real) && <FootShadow faint={real} />}
        {/* A headset's rays are cast every frame, and a skinned body is far too much to cast them at. */}
        <group pointerEvents={inXR ? 'none' : undefined}>{children}</group>
        {inXR && <AvatarTouch />}
      </group>
    </>
  )
}
