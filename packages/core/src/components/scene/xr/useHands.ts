import { useFrame } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { Vector3, type Group } from 'three'
import { onStageEvent, sight } from '../../../services/stage'
import { hands } from './link'

/** The middle of a palm: a controller's grip is made to be there, and a bare hand has a joint near it. */
function palmOf(frame: XRFrame, { hand, gripSpace }: XRInputSource, space: XRReferenceSpace) {
  const joint = hand?.get('middle-finger-metacarpal')
  if (joint) return frame.getJointPose?.(joint, space)
  return gripSpace ? frame.getPose(gripSpace, space) : undefined
}

/**
 * Keeps track of the visitor's hands, for a high five or a handshake. A phone's screen has none. A controller
 * gives a tap when its palm meets the avatar's.
 */
export function useHands(origin: RefObject<Group | null>) {
  const session = useXR((state) => state.session)
  const space = useXR((state) => state.originReferenceSpace)
  const [places] = useState(() => [new Vector3(), new Vector3()])
  /** What each of the hands holds, in the same order. */
  const pads = useRef<(Gamepad | undefined)[]>([])

  // After the origin has been put where the visitor is, and before the avatar.
  useFrame((_, _dt, frame) => {
    hands.length = 0
    const from = origin.current
    if (!frame || !session || !space || !from) return
    from.updateWorldMatrix(true, false)
    for (const source of session.inputSources) {
      const pose = palmOf(frame, source, space)
      const place = places[hands.length]
      if (!pose || !place) continue
      const { x, y, z } = pose.transform.position
      pads.current[hands.length] = source.gamepad
      hands.push(from.localToWorld(place.set(x, y, z)))
    }
  }, -19)
  useEffect(
    () => () => {
      hands.length = 0
    },
    []
  )

  useEffect(
    () =>
      onStageEvent((event) => {
        const { palm } = sight
        if (event.type !== 'met' || !palm) return
        const apart = hands.map((hand) => hand.distanceTo(palm))
        const pad = pads.current[apart.indexOf(Math.min(...apart))]
        void pad?.hapticActuators?.[0]?.pulse?.(0.7, event.way === 'five' ? 70 : 220)
      }),
    []
  )
}
