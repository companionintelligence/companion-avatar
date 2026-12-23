import type { SceneSpec } from './sceneSpec'

/** A clear floor the size of its shadow, and nothing else. */
export const studio: SceneSpec = {
  id: 'none',
  label: 'Studio',
  about: 'A plain backdrop and a clear floor',
  room: false,
  look: {
    cameraDistance: 0.5,
    // Leave room for idle head motion and for the chat log above the eyes.
    portraitCameraDistance: 1.46,
    cameraTargetDrop: 0,
    portraitCameraTargetDrop: 0,
    // Any more burns out the folds of a white shirt, and a fair forehead over it.
    iblIntensity: 0.45,
    rigScale: 1
  },
  stage: {
    floor: {
      bounds: [
        [
          { x: -3.6, z: -3.6 },
          { x: 3.6, z: -3.6 },
          { x: 3.6, z: 3.6 },
          { x: -3.6, z: 3.6 }
        ]
      ],
      objects: [],
      circles: []
    },
    start: { x: 0, z: 0, yaw: 0 },
    things: [],
    seats: []
  }
}
