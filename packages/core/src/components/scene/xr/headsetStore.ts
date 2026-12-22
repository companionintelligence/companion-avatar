import {
  createXRStore,
  isAppleVisionPro,
  type XRState,
  type XRStore,
  type XRStoreOptions
} from '@react-three/xr'
import { useSyncExternalStore } from 'react'
import { Controller, Hand } from './Inputs'
import { press } from './press'

/** On Apple's headset asking for hands shows a permission sheet, and a pinch works without it. */
const always = () => ['layers', ...(isAppleVisionPro() ? [] : ['hand-tracking'])]

/** A scene of ours. It never asks to know the visitor's room. */
const virtual = (): XRSessionInit => ({ requiredFeatures: ['local-floor'], optionalFeatures: always() })

/**
 * The visitor's own room. What it is asked for stays on the device: it is read here, frame by frame, and
 * nowhere else.
 */
const augmented = (): XRSessionInit => ({
  requiredFeatures: ['local-floor'],
  optionalFeatures: [
    ...always(),
    'hit-test',
    'plane-detection',
    'anchors',
    'depth-sensing',
    // A phone shows the page's own buttons over its camera.
    'dom-overlay'
  ],
  depthSensing: {
    usagePreference: ['cpu-optimized'],
    dataFormatPreference: ['float32', 'luminance-alpha']
  },
  domOverlay: { root: document.body }
})

/** The headset's store. A session starts only from a press, at the speed the device chooses for itself. */
export function createHeadsetStore(emulate: boolean): XRStore {
  const options: XRStoreOptions = {
    ...(emulate ? {} : { emulate: false }),
    enterGrantedSession: false,
    frameRate: false,
    customSessionInit: augmented(),
    controller: Controller,
    hand: Hand,
    transientPointer: press,
    gaze: press,
    screenInput: press
  }
  const store = createXRStore(options)
  const { enterVR } = store
  // The features are read as a session is asked for, and the library has one list of them for both kinds.
  store.enterVR = () => {
    options.customSessionInit = virtual()
    const entering = enterVR()
    options.customSessionInit = augmented()
    return entering
  }
  return store
}

/** What the store says about the session, for the parts of the page that are outside the scene. */
export function useHeadset<T>(store: XRStore, pick: (state: XRState) => T): T {
  return useSyncExternalStore(store.subscribe, () => pick(store.getState()))
}
