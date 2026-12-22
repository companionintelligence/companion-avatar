import { useFrame } from '@react-three/fiber'
import { useXR } from '@react-three/xr'
import { useEffect, useRef, useState } from 'react'
import { onStageEvent } from '../../../services/stage'
import { hold } from './link'
import { Tracking } from './tracking'

/** A frame in which the device knows where it is. */
export interface Seen {
  frame: XRFrame
  space: XRReferenceSpace
  pose: XRViewerPose
  /** Seconds since the last one. */
  dt: number
}

/**
 * Follows the headset or the phone, and stops the avatar while that has lost its place. `see` is called on
 * every good frame, and `moved` when the device has moved the origin that it measures from.
 */
export function useTracking(see: (seen: Seen) => void, moved: (by?: XRRigidTransform) => void) {
  const session = useXR((state) => state.session)
  const space = useXR((state) => state.originReferenceSpace)
  const [tracking] = useState(() => new Tracking({ lost: () => hold.pause(), found: () => hold.ready() }))
  const firm = useRef(false)

  useEffect(() => {
    // The session has been covered up or taken off. No frames may come to say so.
    const hidden = () => {
      if (session?.visibilityState !== 'visible') tracking.update(performance.now(), false)
    }
    session?.addEventListener('visibilitychange', hidden)
    return () => session?.removeEventListener('visibilitychange', hidden)
  }, [session, tracking])

  const heard = useRef(moved)
  useEffect(() => {
    heard.current = moved
  })
  useEffect(() => {
    const reset = (event: Event) => heard.current((event as XRReferenceSpaceEvent).transform)
    space?.addEventListener('reset', reset)
    return () => space?.removeEventListener('reset', reset)
  }, [space])

  useEffect(() => onStageEvent((event) => hold.heard(event)), [])
  // A hold belongs to its session.
  useEffect(() => () => hold.ready(), [])

  // After the controllers and what they point at, and before the avatar.
  useFrame((_, dt, frame) => {
    if (!frame || !session || !space) return
    const pose = frame.getViewerPose(space)
    // A device that only ever guesses its place is taken at its word.
    if (pose && !pose.emulatedPosition) firm.current = true
    const good = !!pose && session.visibilityState === 'visible' && !(firm.current && pose.emulatedPosition)
    tracking.update(performance.now(), good)
    if (good) see({ frame, space, pose, dt })
  }, -20)
  return tracking
}
