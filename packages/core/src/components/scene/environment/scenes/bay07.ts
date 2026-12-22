import type { SceneSpec } from './sceneSpec'

/**
 * Bay 07. The floor was measured off the shipped model with `scripts/floor-plan.mjs`, and its places come
 * from `retrofutura.mjs`, both turned by the -0.185 radians the room is drawn at.
 */
export const bay07: SceneSpec = {
  id: 'retrofutura',
  label: 'Bay 07 · Night shift',
  about: 'June’s 1976 computer room',
  room: true,
  look: {
    cameraDistance: 2.27,
    portraitCameraDistance: 2.85,
    cameraTargetDrop: 0.195,
    portraitCameraTargetDrop: 0.12,
    shift: -0.24,
    closest: 0.5,
    iblIntensity: 0.36,
    rigScale: 0.63
  },
  stage: {
    floor: {
      bounds: [
        [
          { x: -4.7, z: 2.15 },
          { x: 0.2, z: 3.05 },
          { x: 4.6, z: 3.85 },
          { x: 5.7, z: -2.8 },
          { x: 3.4, z: -4.6 },
          { x: 2.9, z: -5.9 },
          { x: -0.55, z: -6.05 },
          { x: -0.75, z: -3.2 },
          { x: -2.4, z: -2.42 },
          { x: -3.6, z: -2.1 },
          { x: -4.9, z: -1.7 }
        ]
      ],
      objects: [
        [
          { x: -2.3, z: -1.1 },
          { x: -2.2, z: -1.15 },
          { x: -0.95, z: -1.65 },
          { x: -0.85, z: -1.5 },
          { x: -0.65, z: -0.95 },
          { x: -0.7, z: -0.8 },
          { x: -1.95, z: -0.3 }
        ],
        [
          { x: 1, z: -0.8 },
          { x: 1.3, z: -1.2 },
          { x: 1.55, z: -1.4 },
          { x: 2.5, z: -0.65 },
          { x: 2.65, z: -0.5 },
          { x: 2.15, z: 0.15 },
          { x: 1.95, z: 0.05 }
        ]
      ],
      circles: []
    },
    start: { x: 0, z: 0, yaw: 0 },
    things: [
      {
        id: 'tapes',
        label: 'Tape drives',
        words: [
          'tape drives',
          'tape drive',
          'tapes',
          'tape',
          'reels',
          'reel',
          'drives',
          'storage',
          'tape machines'
        ],
        at: [-2.23, 1.35, -2.75],
        stand: { x: -0.95, z: -2.55 },
        size: [2.7, 1.9, 1.3],
        line: 'Those reels hold magnetic tape. To reach the last record, we have to wind past every record before it.'
      },
      {
        id: 'screen',
        label: 'Green screen',
        words: [
          'green screen',
          'screen',
          'terminal',
          'monitor',
          'console',
          'green trace',
          'trace',
          'wave',
          'oscilloscope',
          'computer'
        ],
        at: [-1.5, 1.07, -0.8],
        stand: { x: -0.95, z: -0.2 },
        size: [1.2, 0.8, 0.9],
        line: 'See that green trace? An electron beam draws it on phosphor, which keeps glowing for a moment after the beam moves on.'
      },
      {
        id: 'panel',
        label: 'Status panel',
        words: [
          'status panel',
          'amber panel',
          'amber lights',
          'panel',
          'lights',
          'status lights',
          'processor',
          'mainframe'
        ],
        at: [-0.48, 1.1, -6.35],
        stand: { x: 0.35, z: -5.45 },
        size: [1, 1.7, 0.8],
        line: 'Every amber lamp is one bit of the machine’s memory. When a pattern freezes, that is when I start worrying.'
      },
      {
        id: 'bay-two',
        label: 'Second tape bank',
        words: [
          'second tape bank',
          'other tape drives',
          'other drives',
          'second bank',
          'right bank',
          'backup tapes',
          'backups'
        ],
        at: [4.45, 1.35, -4.1],
        stand: { x: 3.55, z: -3.45 },
        size: [2.6, 1.9, 1.3],
        line: 'Those three keep a second copy of the night’s work. If one reel fails, nobody has to start again.'
      }
    ],
    seats: []
  }
}
