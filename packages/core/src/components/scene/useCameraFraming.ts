import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type * as THREE from 'three'

import { canDolly, composeView, type CameraView, type Framing } from './bayFraming'
import { xrFraming } from './xrFraming'
import type { SceneConfig } from './sceneTypes'
import { stageAnchors } from './stage/anchors'
import { carry, type Onlooker } from './stage/onlooker'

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
 * Owns the scene camera. It starts on the config's view, moves in front of the avatar's head once that
 * is found, which is the view the app opens on, and `recenter` brings it back there. The config's
 * camera only stands in until then: it is behind a GLB avatar.
 *
 * The avatar may have walked off, turned, sat down or grown since. Views are kept as they are from its
 * place at the start of the scene, and are moved to wherever it is when they are used.
 */
export function useCameraFraming(
  camera: THREE.Camera | null,
  controlsRef: RefObject<FramingControls | null>,
  worldGroupRef: RefObject<THREE.Group | null>,
  { cameraTarget, cameraPosition, environment, bayFraming = 'room' }: SceneConfig,
  flatShiftX = 0,
  onlooker?: Pick<Onlooker, 'letGo'>
) {
  const [view, setView] = useState<CameraView & { glide?: boolean }>({ target: cameraTarget, position: cameraPosition })
  const headViewRef = useRef<CameraView | null>(null)

  // Keep composition outside the saved view so recentering, changing aspect
  // ratio and entering XR always start from the true position of the head.
  const shot = camera && environment === 'retrofutura' && headViewRef.current ? bayFraming : 'room'
  const shift = camera ? flatShiftX : 0
  const { position, target } = useMemo(() => composeView(view, shot, shift), [view, shot, shift])
  const previous = useRef<{ camera: THREE.Camera; shot: Framing; view: CameraView } | null>(null)
  const anchors = useCallback(() => stageAnchors(worldGroupRef.current), [worldGroupRef])

  useLayoutEffect(() => {
    // Never position the runtime-owned headset camera. Reapply the flat view on exit.
    const prior = previous.current
    previous.current = camera ? { camera, shot, view } : null
    if (!camera) return
    // A view asked for is the view to keep, whatever the camera had stepped back to watch.
    onlooker?.letGo()
    const controls = controlsRef.current
    if (controls) {
      // Damping still owes the rest of the last drag, and would carry it on from the new view.
      const damping = controls.enableDamping
      controls.enableDamping = false
      controls.update()
      controls.enableDamping = damping
    }

    const { start: home, now: here } = anchors()
    const to = carry(position, home, here)
    const aim = carry(target, home, here)

    // Only glide on an explicit shot change, or when asked to. Load, recenter, resize and XR exit are instant.
    const glides = prior?.view === view ? prior.shot !== shot : view.glide
    if (
      !controls || prior?.camera !== camera || !glides ||
      !canDolly(carry(camera.position.toArray(), here, home), view) ||
      typeof requestAnimationFrame === 'undefined' ||
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      camera.position.set(...to)
      camera.lookAt(...aim)
      controls?.target.set(...aim)
      controls?.update()
      return
    }

    const from = camera.position.clone()
    const focus = controls.target.clone()
    const end = from.clone().set(...to)
    const focusEnd = focus.clone().set(...aim)
    const start = performance.now()
    let frame: number
    const stop = () => {
      cancelAnimationFrame(frame)
      controls.removeEventListener?.('start', stop)
    }
    const advance = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / 560))
      const eased = t * t * (3 - 2 * t)
      camera.position.lerpVectors(from, end, eased)
      controls.target.lerpVectors(focus, focusEnd, eased)
      // The avatar may be walking meanwhile.
      const { now: there } = anchors()
      for (const place of [camera.position, controls.target]) {
        place.x += there.x - here.x
        place.z += there.z - here.z
      }
      controls.update()
      if (t < 1) frame = requestAnimationFrame(advance)
      else stop()
    }
    // A drag, pinch or wheel takes control immediately, even mid-transition.
    controls.addEventListener?.('start', stop)
    frame = requestAnimationFrame(advance)
    return stop
  }, [view, position, target, shot, camera, controlsRef, anchors, onlooker])

  const frameHead = useCallback(
    (target: Vec3, position: Vec3) => {
      // The head is found on its feet wherever they are, and its view is kept as from the start.
      const { start, feet } = anchors()
      const view = { target: carry(target, feet, start), position: carry(position, feet, start) }
      // Kept as it is at scale 1, which Recenter goes back to.
      headViewRef.current = atScaleOne(view, worldGroupRef.current?.scale.x ?? 1)
      setView(view)
    },
    [anchors, worldGroupRef]
  )

  const recenter = useCallback(
    (glide = false) => {
      // A new object each time: the camera has to move again even when the view held here has not changed.
      setView({ ...(headViewRef.current ?? { target: cameraTarget, position: cameraPosition }), glide })
    },
    [cameraTarget, cameraPosition]
  )

  /** Height of the avatar's head as it stands now, or sits, in the drawn world. */
  const headHeight = useCallback(() => {
    const { now } = anchors()
    const head = headViewRef.current?.position[1] ?? cameraTarget[1]
    return head * now.size * (worldGroupRef.current?.scale.x ?? 1) + now.y
  }, [anchors, cameraTarget, worldGroupRef])

  const origin = headViewRef.current
    ? xrFraming(view.target, view.position)
    : xrFraming([0, 0, 0], [0, 0, 1])
  return { target, frameHead, recenter, headHeight, origin }
}
