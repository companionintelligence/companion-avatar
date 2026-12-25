import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type * as THREE from 'three'

import type { HeadView } from './avatar/headLocate'
import { xrFraming } from './xrFraming'

type Vec3 = [number, number, number]

/** What the camera looks at and where it stands. */
interface CameraView {
  target: Vec3
  position: Vec3
}

/** The part of OrbitControls a view is set through. */
interface FramingControls {
  target: THREE.Vector3
  enableDamping: boolean
  update: () => unknown
}

/**
 * The view of a head found while the avatar was drawn at `scale`, as it is at scale 1. The avatar
 * scales about the floor, so the head moves in proportion and the camera moves with it.
 */
const atScaleOne = ({ target, position }: CameraView, scale: number): CameraView => {
  const shift = target.map((value) => value / scale - value)
  return {
    target: target.map((value, axis) => value + shift[axis]) as Vec3,
    position: position.map((value, axis) => value + shift[axis]) as Vec3
  }
}

/**
 * Owns the scene camera. It moves in front of the avatar's head once that is found, which is the view
 * the app opens on, and `recenter` brings it back there. The view given here only stands in until then,
 * and may change with the shape of the window.
 */
export function useCameraFraming(
  camera: THREE.Camera | null,
  controlsRef: RefObject<FramingControls | null>,
  worldGroupRef: RefObject<THREE.Group | null>,
  { cameraTarget, cameraPosition }: HeadView
) {
  const standIn = useMemo(() => ({ target: cameraTarget, position: cameraPosition }), [cameraTarget, cameraPosition])
  const [headView, setView] = useState<CameraView | null>(null)
  const view = headView ?? standIn
  const headViewRef = useRef<CameraView | null>(null)

  // Before the next frame. The controls have been handed the new target already, and would turn a camera that is still in
  // its old place towards it.
  useLayoutEffect(() => {
    // Never position the runtime-owned headset camera. Reapply the flat view on exit.
    if (!camera) return
    const controls = controlsRef.current
    if (controls) {
      // Damping still owes the rest of the last drag, and would carry it on from the new view.
      const damping = controls.enableDamping
      controls.enableDamping = false
      controls.update()
      controls.enableDamping = damping
    }
    camera.position.set(...view.position)
    camera.lookAt(...view.target)
    if (controls) {
      controls.target.set(...view.target)
      controls.update()
    }
  }, [view, camera, controlsRef])

  const frameHead = useCallback(
    (target: Vec3, position: Vec3) => {
      // Kept as it is at scale 1, which Recenter goes back to.
      headViewRef.current = atScaleOne({ target, position }, worldGroupRef.current?.scale.x ?? 1)
      setView({ target, position })
    },
    [worldGroupRef]
  )

  const recenter = useCallback(() => {
    // A new object each time: the camera has to move again even when the view held here has not changed.
    setView({ ...(headViewRef.current ?? standIn) })
  }, [standIn])

  const origin = headViewRef.current
    ? xrFraming(view.target, view.position)
    : xrFraming([0, 0, 0], [0, 0, 1])
  return { target: view.target, frameHead, recenter, origin }
}
