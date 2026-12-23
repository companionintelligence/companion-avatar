import type { SceneSpec } from './sceneSpec'

/** The 1970s research datacenter. Places come from DatacenterDiorama's own layout. */
export const researchLab: SceneSpec = {
  id: 'datacenter-1970s',
  label: 'Research lab',
  about: 'Computers from 1956 to 1982',
  room: true,
  softShadow: true,
  look: {
    cameraDistance: 2.4,
    portraitCameraDistance: 3.6,
    cameraTargetDrop: 0.28,
    portraitCameraTargetDrop: 0.1,
    iblIntensity: 0.14,
    rigScale: 0.42
  },
  stage: {
    floor: {
      bounds: [
        [
          { x: -4.5, z: -1.25 },
          { x: -1.9, z: -1.25 },
          { x: -1.9, z: -4.4 },
          { x: 1.93, z: -4.4 },
          { x: 1.93, z: -1.25 },
          { x: 4.5, z: -1.25 },
          { x: 4.5, z: 3 },
          { x: -4.5, z: 3 }
        ]
      ],
      objects: [
        // The desk, and the Alto standing at its left end. The way through to the back is past its right end,
        // which is drawn 5 cm longer than this so that the gap is one the route finder's grid cannot miss.
        [
          { x: -1.15, z: -2.15 },
          { x: 1.1, z: -2.15 },
          { x: 1.1, z: -1.41 },
          { x: -1.15, z: -1.41 }
        ],
        [
          { x: -1.95, z: -2.3 },
          { x: -1.15, z: -2.3 },
          { x: -1.15, z: -1.55 },
          { x: -1.95, z: -1.55 }
        ]
      ],
      circles: []
    },
    start: { x: 0, z: 0, yaw: 0 },
    // Everything here is seen from the front, so each place to stand is beside its thing and not before it.
    things: [
      {
        id: 'ramac',
        label: 'RAMAC 305',
        words: ['ramac', 'ramac 305', 'first hard drive', 'first hard disk', 'hard drive', 'hard disk'],
        at: [-1.45, 1, -4.9],
        stand: { x: -0.15, z: -3.95 },
        size: [1.7, 1.8, 1],
        line: 'This is the RAMAC, from 1956, the first computer with a hard disk. Fifty spinning platters held about five million characters.'
      },
      {
        id: 'disk',
        label: 'Disk storage',
        words: ['disk storage', 'disk drive', 'disk drives', 'disk unit', 'disk', 'disks', 'ibm 3350', '3350'],
        at: [1.35, 0.7, -4.9],
        stand: { x: 0.05, z: -3.95 },
        size: [1.5, 1.3, 1],
        line: 'Twenty years after the RAMAC, this IBM disk unit held more than three hundred megabytes on each spindle. It still took a whole cabinet.'
      },
      {
        id: 'tape',
        label: 'Tape unit',
        words: ['tape unit', 'tape', 'tapes', 'tape drive', 'tape drives', 'reels', 'reel'],
        at: [0, 1, -5.2],
        stand: { x: 0.8, z: -3.8 },
        size: [0.9, 1.8, 0.8],
        line: 'An IBM tape unit. Inside, loops of tape hang in vacuum columns, so the reels can start and stop without snapping it.'
      },
      {
        id: 'alto',
        label: 'Xerox Alto',
        words: ['xerox alto', 'alto', 'xerox', 'first desktop'],
        at: [-1.62, 0.95, -1.85],
        stand: { x: -2.15, z: -0.85 },
        size: [0.7, 1.4, 0.8],
        line: 'The Xerox Alto, from 1973. Windows, a mouse and a screen like a sheet of paper, ten years before most people saw any of them.'
      },
      {
        id: 'cp500',
        label: 'CP-500',
        words: [
          'cp 500',
          'cp500',
          'cp-500',
          'prologica',
          'desk computer',
          'little computer',
          'home computer'
        ],
        at: [0.3, 0.95, -1.85],
        stand: { x: 0.95, z: -0.85 },
        size: [0.6, 0.5, 0.6],
        line: 'A Prologica CP-500, built in Brazil in 1982. It was many people’s very first computer.'
      },
      {
        id: 'mouse',
        label: 'Wooden mouse',
        words: ['wooden mouse', 'mouse', 'first mouse', 'computer mouse'],
        at: [0.34, 0.78, -1.44],
        stand: { x: 0.95, z: -0.95 },
        size: [0.24, 0.2, 0.24],
        line: 'Douglas Engelbart’s mouse, from the early sixties. It is a block of wood with two wheels underneath and one button.'
      },
      {
        id: 'plugboard',
        label: 'Plugboard',
        words: ['plugboard', 'plug board', 'wires', 'patch panel', 'patch cables'],
        at: [-0.66, 0.9, -1.7],
        stand: { x: 0.05, z: -0.95 },
        size: [0.6, 0.4, 0.5],
        line: 'Before software, you changed what a machine did by moving these wires. One wrong hole and the payroll was wrong too.'
      },
      {
        id: 'cabinets',
        label: 'IBM 1401',
        words: ['ibm 1401', '1401', 'mainframe', 'cabinets', 'cabinet', 'grey boxes'],
        at: [2.05, 0.8, -2.2],
        stand: { x: 2.4, z: -0.85 },
        size: [0.9, 1.3, 1.3],
        line: 'Rows of IBM 1401s. In the middle of the sixties, close to half of all the computers in the world were one of these.'
      },
      {
        id: 'pet',
        label: 'Commodore PET boxes',
        words: ['commodore pet', 'pet', 'commodore', 'boxes', 'cartons'],
        at: [-3.18, 0.3, -2.15],
        stand: { x: -3.5, z: -0.95 },
        size: [0.7, 0.6, 0.7],
        line: 'A stack of Commodore PETs, straight from the factory in 1977. Nobody has had the time to unpack them.'
      }
    ],
    seats: []
  }
}
