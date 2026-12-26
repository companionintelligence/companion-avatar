import { useFrame, type ThreeEvent } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { DoubleSide, Shape, type Group } from 'three'
import { inside, type Point, type Stage } from '@ci-avatar/engine/walk'
import {
  ConversationStatusState,
  type ConversationStatus
} from '../../../services/conversation/conversationStatus'
import { StageState, commandsFor, direct, director, type StageStatus } from '../../../services/stage'
import { RealRoomState, realRoom, type RealRoomStatus } from '../../../services/stage/realRoom'
import { AvatarState } from '../avatar/avatarState'
import { floatsWithoutBody } from '../avatar/orb/orbCatalog'
import { calm, handTurn, hold } from './link'
import { PanelHands } from './panelHands'
import {
  adjustments,
  another,
  buttonAt,
  closedPanel,
  hintBox,
  layoutPanel,
  panel,
  statusBox,
  tab as closed,
  titles,
  type Box,
  type Tab
} from './panelLayout'
import { PanelPicture, type Words } from './panelPicture'
import { hangPanel, type PanelPlace } from './panelPlace'
import { lettered } from './sticks'
import type { Voice } from './useVoice'
import { fromOrigin, toOrigin, type Ground } from './visitor'

interface PanelProps {
  voice?: Voice
  ground: Ground
  place: PanelPlace
  /** What there is in the scene to walk to and sit on. */
  stage: Pick<Stage, 'things' | 'seats'>
  /** Whether the avatar stands in the visitor's own room, where it can be given another place. */
  real: boolean
  /** How high the avatar's head is in the scene, metres. */
  headHeight: () => number
  recenter: () => void
}

/** One press of a turning button, radians. */
const nudge = Math.PI / 8

/** What the avatar is doing while it stands about. */
const attending: Partial<Record<ConversationStatus, string>> = {
  listening: 'Listening',
  thinking: 'Thinking'
}

/** What the headset's events carry besides what every pointer event does. */
type HandEvent = ThreeEvent<PointerEvent> & {
  pointerPosition?: { clone: () => { x: number; y: number; z: number } }
  pointerState?: { inputSource?: XRInputSource }
}

/** A click in the hand that did it, where there is something to click with. */
function buzz(event: HandEvent, strength: number, milliseconds: number) {
  const motor = event.pointerState?.inputSource?.gamepad?.hapticActuators?.[0]
  void motor?.pulse?.(strength, milliseconds)
}

/**
 * The page's buttons for somebody in a headset, who cannot see the page. It hangs at hand and to one side,
 * comes along when they turn or walk off, and can be put away. A ray, a pinch, a look and a fingertip all
 * work it.
 */
export function Panel({ voice, ground, place, stage, real, headHeight, recenter }: PanelProps) {
  const session = useXR((state) => state.session)
  const [status] = useSimpleStore(StageState) as [StageStatus, unknown]
  const [room] = useSimpleStore(RealRoomState) as [RealRoomStatus, unknown]
  const [{ status: conversation }] = useSimpleStore(ConversationStatusState)
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  const [shown, show] = useState(true)
  const [wanted, setTab] = useState<Tab>('walk')
  const [page, setPage] = useState(0)
  const [hands] = useState(() => new PanelHands())
  const [lit, setLit] = useState<{ id?: string; down: boolean }>({ down: false })

  const commands = { ...commandsFor(stage, status), adjust: adjustments }
  // The panel has a button of its own for that question, and nothing goes on while the device is lost.
  if (room.hint) commands.walk = commands.walk.filter(({ id }) => id !== 'resume')
  if (real) commands.adjust = [...adjustments, another]
  // An orb has nothing to make a gesture with.
  if (floatsWithoutBody(selectedModel)) commands.gestures = []
  const tabs = (Object.keys(titles) as Tab[]).filter((id) => commands[id].length)
  const tab = tabs.includes(wanted) ? wanted : 'walk'
  // Without a place for the avatar there is nothing to ask of it.
  const choosing =
    real && (!status.ready || room.state === 'looking' || room.state === 'placing')
      ? { old: status.ready }
      : undefined
  const buttons = shown
    ? layoutPanel({
        talk: voice,
        busy: status.busy || status.gesturing || conversation === 'speaking',
        waiting: room.waiting,
        tabs: tabs.map((id) => ({ id, label: titles[id] })),
        tab,
        commands: commands[tab],
        page,
        choosing
      })
    : closedPanel
  const gesture = status.gesturing && commands.gestures.find(({ id }) => id === director.last)?.label
  const still = !status.busy && (voice?.error || attending[conversation] || gesture)
  const words: Words[] = !shown
    ? []
    : choosing
      ? [{ text: room.hint, box: hintBox, size: 16, least: 11, lines: 4 }]
      : [{ text: room.hint || still || status.text, box: statusBox, size: 11.5, least: 8.5, lines: 2 }]

  // A question has to be seen to be answered.
  const { waiting } = room
  useEffect(() => {
    if (waiting) show(true)
  }, [waiting])

  const size = shown ? panel : closed
  const picture = useMemo(() => new PanelPicture(size), [size])
  useEffect(() => () => picture.dispose(), [picture])
  const [fonts, loaded] = useState(0)
  useEffect(() => {
    // Text on a canvas is not redrawn when its font arrives.
    void document.fonts?.load('600 12px Manrope').then(
      () => loaded(1),
      () => {}
    )
  }, [])
  const face = JSON.stringify([buttons, words])
  useLayoutEffect(() => {
    const [buttons, words] = JSON.parse(face)
    picture.draw(buttons, words)
  }, [picture, face, fonts])

  const press = (id: string) => {
    const command = commands[tab as Exclude<Tab, 'adjust'>].find((command) => command.id === id)
    if (command?.actions) return direct(command.actions)
    if (id in titles) {
      setTab(id as Tab)
      return setPage(0)
    }
    switch (id) {
      case 'menu':
      case 'hide':
        return show(!shown)
      case 'talk':
        return voice?.toggle()
      case 'stop':
        return direct({ do: 'stop' })
      case 'carry-on':
        return hold.go()
      case 'more':
        return setPage(page + 1)
      case 'recenter':
        return recenter()
      case 'leave':
        return void session?.end()
      case 'keep':
        return realRoom.keep()
      case 'place':
        return realRoom.place()
      case 'smaller':
      case 'bigger':
      case 'life':
        return direct({ do: 'size', size: id })
      case 'turn-left':
        return handTurn.by(nudge)
      case 'turn-right':
        return handTurn.by(-nudge)
    }
  }

  const relight = () => {
    if (hands.lit !== lit.id || hands.down !== lit.down) setLit({ id: hands.lit, down: hands.down })
  }
  /** The button under a ray or a fingertip. */
  const under = (event: HandEvent) => {
    event.stopPropagation()
    const { x, y } = event.eventObject.worldToLocal(event.point.clone())
    return buttonAt(buttons, x * 1000 + size.width / 2, size.height / 2 - y * 1000)?.id
  }
  /** A fingertip presses as it lands. */
  const land = (event: HandEvent, id?: string) => {
    // A hand that the panel runs into on its way has not pressed anything, nor has one that comes back through
    // it from behind.
    if (place.gliding) return
    const from = event.pointerPosition?.clone()
    if (from && event.eventObject.worldToLocal(from as Parameters<Group['worldToLocal']>[0]).z < -0.02) return
    if (id) buzz(event, 0.7, 18)
    const pressed = hands.tap(event.pointerId, id, performance.now())
    if (pressed) press(pressed)
  }
  const move = (event: HandEvent) => {
    const id = under(event)
    if (hands.move(event.pointerId, id)) buzz(event, 0.15, 8)
    // A finger's own "down" does not always come: when the ray of its hand takes over on the way out, the library
    // never learns that the finger has gone, and keeps the next touch to itself.
    if (event.pointerType === 'touch' && hands.lands(event.pointerId, event.distance)) land(event, id)
    relight()
  }
  const down = (event: HandEvent) => {
    const id = under(event)
    if (event.pointerType === 'touch') return
    hands.press(event.pointerId, id)
    if (id) buzz(event, 0.7, 18)
    relight()
  }
  const up = (event: HandEvent) => {
    const id = under(event)
    if (event.pointerType === 'touch') return
    const pressed = hands.release(event.pointerId, id)
    if (pressed) press(pressed)
    relight()
  }
  const leave = (event: HandEvent) => {
    hands.leave(event.pointerId)
    relight()
  }

  const hanger = useRef<Group>(null)
  const called = useRef(false)
  useFrame((_, dt) => {
    // A lettered button puts the panel away, or brings it back to hand.
    const calling = lettered(session?.inputSources ?? [])
    if (calling && !called.current) {
      if (!shown) place.reset()
      show(!shown)
    }
    called.current = calling

    const { origin, tracked, area } = ground
    if (!hanger.current || !tracked) return
    const face = status.ready
      ? { ...toOrigin(origin, director.position), y: headHeight() - origin.y }
      : undefined
    const open = (spot: Point) =>
      !area.bounds.length || area.bounds.some((floor) => inside(fromOrigin(origin, spot), floor))
    const { x, y, z, yaw, tilt } = place.update(dt, tracked, hangPanel(tracked, face, open), {
      used: hands.busy,
      held: hands.holding,
      calm: calm(),
      face,
      open
    })
    hanger.current.position.set(x, y, z)
    hanger.current.rotation.set(-tilt, yaw, 0, 'YXZ')
  }, -19)

  // Put away, it is where its own button was, so the same reach brings it back.
  const [hide] = layoutPanel({ busy: false, waiting: false, tabs: [], tab: '', commands: [], page: 0 })
  const offset = shown
    ? { x: 0, y: 0 }
    : { x: hide.x + hide.w / 2 - panel.width / 2, y: panel.height / 2 - hide.y - hide.h / 2 }
  const target = buttons.find(({ id }) => id === lit.id)
  return (
    <group ref={hanger} name="headset-panel">
      <group position={[offset.x / 1000, offset.y / 1000, 0]}>
        <mesh
          userData={{ buttons, words, size }}
          renderOrder={30}
          pointerEventsType={{ deny: 'grab' }}
          pointerEventsOrder={2}
          onPointerMove={move}
          onPointerDown={down}
          onPointerUp={up}
          onPointerLeave={leave}
          onClick={(event) => event.stopPropagation()}
        >
          <planeGeometry args={[size.width / 1000, size.height / 1000]} />
          <meshBasicMaterial
            map={picture.texture}
            transparent
            depthWrite={false}
            toneMapped={false}
            fog={false}
          />
        </mesh>
        {target && (
          <group
            position={[
              (target.x + target.w / 2 - size.width / 2) / 1000,
              (size.height / 2 - target.y - target.h / 2) / 1000,
              0.0015
            ]}
          >
            <Highlight w={target.w} h={target.h} down={lit.down} />
          </group>
        )}
      </group>
    </group>
  )
}

/** A rounded frame, or with no `hollow` a plate, as wide and high as a button, metres. */
function rounded(w: number, h: number, radius: number, hollow = 0): Shape {
  const trace = (shape: Pick<Shape, 'moveTo' | 'lineTo' | 'absarc'>, off: number) => {
    const [x, y, r] = [w / 2 - off, h / 2 - off, radius - off]
    shape.moveTo(-x + r, -y)
    shape.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false)
    shape.absarc(x - r, y - r, r, 0, Math.PI / 2, false)
    shape.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false)
    shape.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false)
  }
  const shape = new Shape()
  trace(shape, 0)
  if (hollow) {
    const hole = new Shape()
    trace(hole, hollow)
    shape.holes.push(hole)
  }
  return shape
}

/** What a hand is on: a bright frame around it, and a lighter face, which goes down with a press. */
function Highlight({ w, h, down }: Pick<Box, 'w' | 'h'> & { down: boolean }) {
  const [plate, frame] = useMemo(
    () => [rounded(w / 1000, h / 1000, 0.007), rounded(w / 1000, h / 1000, 0.007, 0.0016)],
    [w, h]
  )
  const look = { transparent: true, depthWrite: false, toneMapped: false, fog: false, side: DoubleSide }
  return (
    <group scale={down ? 0.95 : 1} pointerEvents="none">
      <mesh renderOrder={31}>
        <shapeGeometry args={[plate]} />
        <meshBasicMaterial color="#ffffff" opacity={down ? 0.34 : 0.16} {...look} />
      </mesh>
      <mesh renderOrder={32} position-z={0.0004}>
        <shapeGeometry args={[frame]} />
        <meshBasicMaterial color="#ffffff" {...look} />
      </mesh>
    </group>
  )
}
