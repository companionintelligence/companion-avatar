import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { XROrigin, useXR } from '@react-three/xr'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { BackSide, type Group, type Mesh } from 'three'
import {
  distance,
  emptyStage,
  heading,
  nearestFree,
  seatAt,
  seatsIn,
  type Pose,
  type Seat,
  type Stage
} from '@ci-avatar/engine/walk'
import {
  StageState,
  aimAt,
  direct,
  director,
  enterStage,
  setSensedFloor,
  setStageStatus,
  stick
} from '../../../services/stage'
import {
  RealRoomState,
  leaveRealRoom,
  realRoom,
  setRealRoom,
  type RealRoomStatus
} from '../../../services/stage/realRoom'
import { AvatarState } from '../avatar/avatarState'
import { characterName } from '../../../services/characters'
import type { JuneTalk } from '../../../services/stt/useJuneTalk'
import { watchXRVoiceSession } from '../xrVoiceSession'
import { XRNotice } from '../XRNotice'
import { DarkEdge } from './DarkEdge'
import { PlainRays } from './Inputs'
import { Panel } from './Panel'
import { PlacingRing } from './PlacingRing'
import { calm, handTurn, headset, hold, pointTo } from './link'
import { hintFor } from './hints'
import { PanelPlace } from './panelPlace'
import { Placement, notices } from './placement'
import { RingHolder, Taps, chooseSpot, openFloor, pointedAt, type Ray } from './placing'
import { RealFloor } from './realFloor'
import { sticksOf } from './sticks'
import { useHands } from './useHands'
import { useHitTest } from './useHitTest'
import { useTracking } from './useTracking'
import { useVoice, type Voice } from './useVoice'
import { Visit, sightline, standing, type Stand } from './visitor'

interface HeadsetProps {
  talk?: JuneTalk
  /** The scene's own things and seats. */
  stage: Stage
  /** How high the avatar's head is in the scene, metres. */
  headHeight: () => number
}

interface SessionProps extends Omit<HeadsetProps, 'talk'> {
  origin: RefObject<Group | null>
  voice?: Voice
  /** The avatar's name, for a line to the visitor. */
  name?: string
}

const nothing = () => {}
/** Ends what the avatar is saying, and nothing else. A walk waits for the visitor's word. */
const hush = () => void direct({ do: 'quiet' })

/**
 * The visitor in a headset, or behind a phone's camera: where they stand, what they hold in front of them,
 * and what their sticks and rays do. The headset moves its own camera. Only the origin that it measures
 * from is ever moved here.
 */
export function Headset({ talk, ...props }: HeadsetProps) {
  const session = useXR((state) => state.session)
  const real = useXR((state) => state.mode === 'immersive-ar')
  const origin = useRef<Group>(null)
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  const name = characterName(selectedModel)
  const voice = useVoice(name, talk)
  const { cancel = nothing, stopSpeaking = hush } = voice ?? {}
  useEffect(() => {
    if (session) return watchXRVoiceSession(session, cancel, stopSpeaking)
  }, [session, cancel, stopSpeaking])
  useHands(origin)
  const Session = real ? InRoom : InScene
  return (
    <XROrigin ref={origin}>
      {session && <Session {...props} {...{ origin, voice, name }} />}
      <XRNotice />
      <PlainRays />
    </XROrigin>
  )
}

/** Move the origin to where a visitor's floor has it. */
function hang(origin: Group | null, { x, y, z, yaw }: Stand) {
  origin?.position.set(x, y, z)
  origin?.rotation.set(0, yaw, 0)
}

/** What the page's own Recenter does during a session. */
function useRecenter(recenter: () => void) {
  useEffect(() => {
    headset.recenter = recenter
    return () => {
      headset.recenter = () => {}
    }
  }, [recenter])
}

/** In a scene of ours the two sticks move the visitor, and nothing here can move the furniture. */
function InScene({ origin, voice, name, stage, headHeight }: SessionProps) {
  const session = useXR((state) => state.session)
  const [visit] = useState(() => new Visit())
  const [place] = useState(() => new PanelPlace())
  const head = useRef<Group>(null)
  const recenter = useCallback(() => {
    visit.recenter()
    place.reset()
  }, [visit, place])
  useRecenter(recenter)

  const tracking = useTracking(({ pose: { transform }, dt }) => {
    const tracked = standing(transform, visit.tracked?.yaw)
    const { position, yaw, walker, busy, steering, stage } = director
    const avatar = { ...position, yaw, way: busy || steering ? walker.path : undefined }
    visit.update(tracked, sticksOf(session?.inputSources ?? []), dt, calm(), avatar, stage.floor)
    hang(origin.current, visit.origin)
    head.current?.position.copy(transform.position)
    head.current?.quaternion.copy(transform.orientation)
  }, recenter)
  useFrame(() => {
    const { waiting } = hold
    const state = tracking.lost ? 'lost' : 'here'
    const covered = session?.visibilityState === 'visible-blurred'
    setRealRoom({ waiting, hint: hintFor(state, { name, waiting, covered, phone: false, free: true }) })
  }, -18)
  useLayoutEffect(() => leaveRealRoom, [])

  return (
    <>
      <Panel {...{ voice, stage, headHeight, recenter, place }} ground={visit} real={false} />
      <group ref={head}>
        <DarkEdge on={() => visit.gliding} />
      </group>
    </>
  )
}

/** How far off a look, rather than a hand, can put the avatar, metres. */
const looked = { headset: 2.6, phone: 4 }
/** How long to look for a floor before going by the one that the device supposes, seconds. */
const patience = { headset: 2.5, phone: 8 }
/** How far off the avatar comes to stand when it is brought back, metres. */
const talking = 1.6
/** A seat that seems to have moved less than this has not, metres. */
const wobble = 0.15

const sameSeats = (a: readonly Seat[], b: readonly Seat[]) =>
  a.length === b.length &&
  a.every((seat, i) => seat.id === b[i].id && distance(seat, b[i]) < wobble && !seat.from === !b[i].from)

/** In the visitor's own room the avatar gets a place on their floor, and walks between their furniture. */
function InRoom({ origin, voice, name, headHeight }: SessionProps) {
  const session = useXR((state) => state.session)
  const phone = session?.interactionMode === 'screen-space'
  const holds = phone ? 'phone' : 'headset'
  const light = useThree(({ scene }) => scene.environmentRotation)
  const [room] = useSimpleStore(RealRoomState) as [RealRoomStatus, unknown]
  const [floor] = useState(() => new RealFloor(holds))
  const [placement] = useState(() => new Placement(patience[holds]))
  const [ring] = useState(() => new RingHolder())
  const [taps] = useState(() => new Taps())
  const [place] = useState(() => new PanelPlace())
  const hits = useHitTest(session)
  const catcher = useRef<Mesh>(null)
  /** What the visitor has asked for since the last frame. */
  const asked = useRef<{ tap?: Ray; bring?: boolean }>({})
  const steered = useRef(false)
  const mapped = useRef<unknown>(undefined)

  const recenter = useCallback(() => {
    place.reset()
    asked.current.bring = placement.placed
  }, [place, placement])
  useRecenter(recenter)

  // The scene's things and seats are not in this room, and until it has a place here neither is the avatar.
  // What it was saying ends with it.
  useLayoutEffect(() => {
    hush()
    enterStage(emptyStage)
    setStageStatus({ ready: false })
    Object.assign(realRoom, {
      place: () => placement.again(),
      keep: () => placement.keep(),
      turn: (by: number) => (placement.state === 'placing' ? placement.turn(by) : handTurn.by(by)),
      resume: () => hold.go()
    })
    return () => {
      floor.unpin()
      light.y = 0
      setSensedFloor(undefined)
      leaveRealRoom()
    }
  }, [floor, placement, light])

  /** Stand the avatar here, and hold on to the spot. */
  const stand = (pose: Pose, frame: XRFrame, space: XRReferenceSpace) => {
    if (StageState.get().ready) {
      director.place(pose)
      director.stage = { ...director.stage, start: pose }
    } else {
      enterStage({ ...director.stage, start: pose })
      setStageStatus({ ready: true })
      direct({ do: 'perform', move: 'wave' })
    }
    floor.pin(frame, space, pose)
  }

  /** Seats among the furniture, for an avatar who is free to notice them. */
  const sit = (eyes: Stand) => {
    if (mapped.current === floor.area || !notices(director)) return
    mapped.current = floor.area
    const seats = seatsIn(floor.surfaces, 0, floor.area, eyes)
    if (sameSeats(seats, director.stage.seats)) return
    director.stage = { ...director.stage, seats }
    setRealRoom({ stage: director.stage })
  }

  const tracking = useTracking(
    ({ frame, space, pose, dt }) => {
      const now = performance.now()
      floor.update(frame, space, pose, now, hits(frame, space))
      hang(origin.current, floor.origin)
      if (floor.sank) placement.again()
      const { eyes, area, surfaces } = floor
      if (!eyes) return
      const { x, y, z } = pose.transform.position
      catcher.current?.position.set(x, Math.min(0, y) - floor.origin.y + 3, z)
      setSensedFloor(openFloor(area, placement.placed ? [eyes, director.position] : [eyes]))
      sit(eyes)
      // The studio's light is made to be seen from the front, with its bright side behind the avatar.
      light.y = heading(director.position, eyes)

      // The left stick walks the avatar about, and while it is being placed turns it.
      const { right, forward, turn } = sticksOf(session?.inputSources ?? [])
      const pushed = Math.hypot(right, forward) > 0.2
      if (placement.state === 'placing') placement.turn(-(turn || right) * dt * 2)
      else if (pushed || steered.current)
        Object.assign(stick, pushed ? { right, forward } : { right: 0, forward: 0 })
      steered.current = pushed && placement.state !== 'placing'

      const hand = phone ? undefined : ring.at(now)
      placement.update(dt, {
        found: floor.found,
        ray: hand ?? sightline(floor.origin, pose.transform),
        visitor: eyes,
        area,
        surfaces,
        most: hand ? undefined : looked[holds]
      })

      const pointed = hand && placement.state === 'here' && pointedAt(hand, surfaces)
      if (pointed) pointTo(pointed)

      const { tap, bring } = asked.current
      asked.current = {}
      if (bring) {
        const ahead = { x: Math.sin(eyes.yaw), y: 0, z: Math.cos(eyes.yaw) }
        const spot = chooseSpot({ from: eyes, toward: ahead }, eyes, area, surfaces, talking)
        const pose = placement.recall(spot, eyes)
        if (pose) stand(pose, frame, space)
      } else if (tap && placement.state === 'placing') {
        const spot = placement.choose()
        if (spot) stand(spot, frame, space)
      } else if (tap && placement.state === 'here') {
        const spot = chooseSpot(tap, eyes, area, surfaces)
        aimAt(nearestFree(spot, openFloor(area, [eyes, spot]), 1.2) ?? spot)
        const seat = seatAt(pointedAt(tap, surfaces), surfaces, director.stage.seats)
        direct(seat ? { do: 'sit', on: seat.id } : { do: 'there' })
      }
    },
    (moved) => {
      floor.reset(moved)
      place.reset()
    }
  )
  useFrame(() => {
    const { waiting } = hold
    const state = tracking.lost ? 'lost' : placement.state
    const covered = session?.visibilityState === 'visible-blurred'
    const free = !placement.crowded
    setRealRoom({ state, waiting, hint: hintFor(state, { name, phone, waiting, covered, free }) })
  }, -18)
  useEffect(
    () => () => {
      if (steered.current) Object.assign(stick, { right: 0, forward: 0 })
    },
    []
  )

  const point = (event: ThreeEvent<PointerEvent>, press = false) => {
    event.stopPropagation()
    const { origin, direction } = event.ray
    const ray = { from: { ...origin }, toward: { ...direction } }
    const { inputSource } = (event as { pointerState?: { inputSource?: XRInputSource } }).pointerState ?? {}
    ring.follow(event.pointerId, ray, performance.now(), {
      press,
      right: inputSource?.handedness === 'right'
    })
    return ray
  }
  return (
    <>
      {session?.domOverlayState?.type !== 'screen' && (
        <Panel {...{ voice, headHeight, recenter, place }} stage={room.stage} ground={floor} real />
      )}
      <PlacingRing placement={placement} ground={floor} lost={() => tracking.lost} />
      {/* The room itself, as far as a ray is concerned. */}
      <mesh
        ref={catcher}
        name="room-touch"
        visible={false}
        pointerEventsType={{ allow: 'ray' }}
        onPointerMove={(event) => void point(event)}
        onPointerDown={(event) => {
          point(event, true)
          taps.press(event.pointerId)
        }}
        onPointerLeave={(event) => taps.leave(event.pointerId)}
        onPointerUp={(event) => {
          const tap = point(event)
          if (taps.release(event.pointerId)) asked.current = { tap }
        }}
      >
        <boxGeometry args={[14, 6, 14]} />
        <meshBasicMaterial side={BackSide} />
      </mesh>
    </>
  )
}
