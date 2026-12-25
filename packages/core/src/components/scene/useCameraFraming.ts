import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type * as THREE from 'three'

import type { HeadView } from './avatar/headLocate'
import { canDolly, composeView, type CameraView, type Framing } from './bayFraming'
import type { SceneConfig } from './sceneTypes'
import { xrFraming } from './xrFraming'

type Vec3 = [number, number, number]

/** The part of OrbitControls a view is set through. */
interface FramingControls {
  target: THREE.Vector3
  enableDamping: boolean
  update: () => unknown
  addEventListener?: (type: 'start', listener: () => void) => void
  removeEventListener?: (type: 'start', listener: () => void) => void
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
 * and may change with the shape of the window. In Bay 07 the camera then glides between the shots the
 * visitor chooses, and `flatShiftX` moves what it looks at aside. A headset has neither.
 */
export function useCameraFraming(
  camera: THREE.Camera | null,
  controlsRef: RefObject<FramingControls | null>,
  worldGroupRef: RefObject<THREE.Group | null>,
  { cameraTarget, cameraPosition }: HeadView,
  { environment, bayFraming = 'room' }: Pick<SceneConfig, 'environment' | 'bayFraming'> = {},
  flatShiftX = 0
) {
  const standIn = useMemo(() => ({ target: cameraTarget, position: cameraPosition }), [cameraTarget, cameraPosition])
  const [headView, setView] = useState<CameraView | null>(null)
  const view = headView ?? standIn
  const headViewRef = useRef<CameraView | null>(null)

  // Keep composition outside the saved view so recentering, changing aspect
  // ratio and entering XR always start from the true position of the head.
  const shot = camera && environment === 'retrofutura' && headViewRef.current ? bayFraming : 'room'
  const shift = camera ? flatShiftX : 0
  const { position, target } = useMemo(() => composeView(view, shot, shift), [view, shot, shift])
  const previous = useRef<{ camera: THREE.Camera; shot: Framing; view: CameraView } | null>(null)

  // Before the next frame. The controls may have been handed the new target already, and would turn a camera that is still
  // in its old place towards it.
  useLayoutEffect(() => {
    // Never position the runtime-owned headset camera. Reapply the flat view on exit.
    const prior = previous.current
    previous.current = camera ? { camera, shot, view } : null
    if (!camera) return
    const controls = controlsRef.current
    if (controls) {
      // Damping still owes the rest of the last drag, and would carry it on from the new view.
      const damping = controls.enableDamping
      controls.enableDamping = false
      controls.update()
      controls.enableDamping = damping
    }

    // Only glide on an explicit shot change. Load, recenter, resize and XR exit are instant.
    if (
      !controls || prior?.camera !== camera || prior.view !== view || prior.shot === shot ||
      !canDolly(camera.position.toArray(), view) ||
      typeof requestAnimationFrame === 'undefined' ||
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      camera.position.set(...position)
      camera.lookAt(...target)
      controls?.target.set(...target)
      controls?.update()
      return
    }

    const from = camera.position.clone()
    const focus = controls.target.clone()
    const to = from.clone().set(...position)
    const aim = focus.clone().set(...target)
    const start = performance.now()
    let frame: number
    const stop = () => {
      cancelAnimationFrame(frame)
      controls.removeEventListener?.('start', stop)
    }
    const advance = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 560))
      const eased = t * t * (3 - 2 * t)
      camera.position.lerpVectors(from, to, eased)
      controls.target.lerpVectors(focus, aim, eased)
      controls.update()
      if (t < 1) frame = requestAnimationFrame(advance)
      else stop()
    }
    // A drag, pinch or wheel takes control immediately, even mid-transition.
    controls.addEventListener?.('start', stop)
    frame = requestAnimationFrame(advance)
    return stop
  }, [view, position, target, shot, camera, controlsRef])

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
  return { target, frameHead, recenter, origin }
}
