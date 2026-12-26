import type { SceneSpec } from './sceneSpec'

/** The workshop's captures and clear floor use the same axes as the avatar, in metres. */
export const gaussianWorkshop: SceneSpec = {
  id: 'gaussian-workshop',
  label: 'Gaussian workshop',
  about: 'A workshop built from 3D Gaussian splats',
  room: true,
  softShadow: true,
  look: {
    cameraDistance: 2.5,
    portraitCameraDistance: 2.75,
    cameraTargetDrop: 0.71,
    portraitCameraTargetDrop: 0.63,
    figureScale: 0.92,
    iblIntensity: 0.5,
    rigScale: 0.85
  },
  stage: {
    floor: {
      bounds: [
        [
          { x: -2.65, z: -2.4 },
          { x: 2.65, z: -2.4 },
          { x: 2.65, z: 2.35 },
          { x: -2.65, z: 2.35 }
        ]
      ],
      objects: [
        [
          { x: -2.64, z: -2.48 },
          { x: -0.28, z: -2.48 },
          { x: -0.28, z: -1.63 },
          { x: -2.64, z: -1.63 }
        ],
        [
          { x: 0.73, z: -2.38 },
          { x: 1.73, z: -2.38 },
          { x: 1.73, z: -1.31 },
          { x: 0.73, z: -1.31 }
        ],
        [
          { x: 1.93, z: -2.24 },
          { x: 2.67, z: -2.24 },
          { x: 2.67, z: -1.46 },
          { x: 1.93, z: -1.46 }
        ]
      ],
      circles: []
    },
    start: { x: 0, z: 0, yaw: 0 },
    things: [
      {
        id: 'drill',
        label: 'Drill',
        words: ['drill', 'power drill', 'cordless drill'],
        at: [-1.26, 1.09, -1.87],
        stand: { x: -1.72, z: -1.09 },
        size: [0.34, 0.33, 0.14],
        line: 'The drill is on the bench. Look at the vents in its case as you move around it.'
      },
      {
        id: 'measure',
        label: 'Tape measure',
        words: ['tape measure', 'measuring tape', 'tape'],
        at: [-0.83, 0.97, -1.84],
        stand: { x: -0.23, z: -1.03 },
        size: [0.16, 0.12, 0.14],
        line: 'The tape measure sits beside the drill. It has a spring inside that pulls the tape back in.'
      },
      {
        id: 'armchair',
        label: 'Armchair',
        words: ['chair', 'armchair', 'arm chair'],
        at: [1.23, 0.54, -1.84],
        stand: { x: 0.39, z: -0.73 },
        size: [0.98, 1.04, 1],
        line: 'That chair is a cloud of tiny coloured ellipses. From here they blend into the shape of the cushions.'
      },
      {
        id: 'plant',
        label: 'Plant',
        words: ['plant', 'potted plant', 'leaves'],
        at: [2.3, 0.56, -1.85],
        stand: { x: 1.21, z: -0.73 },
        size: [0.67, 1.12, 0.7],
        line: 'See the leaves by the armchair? When you move, the gaps between them change.'
      }
    ],
    seats: []
  }
}
