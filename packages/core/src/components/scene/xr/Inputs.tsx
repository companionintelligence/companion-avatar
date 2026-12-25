import {
  DefaultXRController,
  DefaultXRHand,
  PointerCursorModel,
  PointerRayModel,
  XRControllerModel,
  XRHandModel,
  XRSpace,
  defaultRayPointerOpacity,
  usePointerXRInputSourceEvents,
  useRayPointer,
  useXR
} from '@react-three/xr'
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Object3D } from 'three'
import { press } from './press'

/**
 * The library's rays pass through whatever is within 20 cm of the hand, and the panel hangs that near. A press
 * would go to the floor behind it and send the avatar off.
 */
const ray = { ...press, minDistance: 0 }

/** Real hands show through a camera. A model that only hides what is behind it keeps them in front. */
const mask = { colorWrite: false, renderOrder: -1 }

/** The models come from another host. One that does not come must not take the scene with it. */
class Optional extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.warn('[xr] a hand or a controller is not drawn:', error)
  }

  render() {
    return !this.state.failed && <Suspense>{this.props.children}</Suspense>
  }
}

/** A controller points. Nothing here is picked up, so there is no grip to go with that. */
export function Controller() {
  const real = useXR((state) => state.mode === 'immersive-ar')
  return (
    <>
      <DefaultXRController model={false} grabPointer={false} rayPointer={ray} />
      <Optional>
        <XRControllerModel {...(real && mask)} />
      </Optional>
    </>
  )
}

/** A hand points and pinches, and its index finger touches. */
export function Hand() {
  const real = useXR((state) => state.mode === 'immersive-ar')
  return (
    <>
      <DefaultXRHand
        model={false}
        grabPointer={false}
        rayPointer={ray}
        touchPointer={{ ...press, downRadius: 0.015 }}
      />
      <Optional>
        <XRHandModel {...(real && mask)} />
      </Optional>
    </>
  )
}

const unheard: readonly XRInputSourceEvent[] = []

function PlainRay({ source }: { source: XRInputSource }) {
  const space = useRef<Object3D>(null)
  const state = useMemo(() => ({ inputSource: source }), [source])
  const pointer = useRayPointer(space, state, press)
  usePointerXRInputSourceEvents(pointer, source, 'select', unheard)
  return (
    <XRSpace ref={space} space={source.targetRaySpace}>
      <PointerRayModel pointer={pointer} opacity={defaultRayPointerOpacity} />
      <PointerCursorModel pointer={pointer} opacity={defaultRayPointerOpacity} />
    </XRSpace>
  )
}

/**
 * Rays for controllers that are not there yet. A controller only appears once the list of its buttons has
 * been fetched from another host, and in a home without that host it would never appear at all.
 */
export function PlainRays() {
  const session = useXR((state) => state.session)
  const known = useXR((state) => state.inputSourceStates)
  const [sources, setSources] = useState<readonly XRInputSource[]>([])
  useEffect(() => {
    const read = () => setSources([...(session?.inputSources ?? [])])
    read()
    session?.addEventListener('inputsourceschange', read)
    return () => session?.removeEventListener('inputsourceschange', read)
  }, [session])
  return sources
    .filter(({ hand, targetRayMode }) => !hand && targetRayMode === 'tracked-pointer')
    .filter((source) => !known.some(({ inputSource }) => inputSource === source))
    .map((source) => <PlainRay key={source.handedness} source={source} />)
}
