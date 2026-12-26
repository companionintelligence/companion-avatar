import type { SceneSpec } from './sceneSpec'

// Slot points are centres of the 5 cm high loose props. The desk slot rests on the printed listing.
// Both shelves are just outside the walking polygon. Only their approach points are walkable.
const desk = {
  label: 'Desk',
  words: ['workbench', 'console', 'table'],
  at: [0.1, 0.825, -1.67] as const,
  stand: { x: -0.22, z: -0.98 }
}
const shelf = {
  label: 'Tape shelf',
  words: ['shelf', 'tape drive', 'tape unit'],
  at: [1.18, 0.96, -4.27] as const,
  stand: { x: 0.76, z: -3.8 }
}
const tray = {
  label: 'Card tray',
  words: ['tray', 'ramac', 'ramac shelf'],
  at: [-2.87, 0.96, -2.05] as const,
  stand: { x: -2.28, z: -1.57 }
}

/** The mainframe hall of the 1970s. Places come from `scripts/machine-room.py`, which builds the room. */
export const machineRoom: SceneSpec = {
  id: 'datacenter-1970s',
  label: 'Machine room',
  about: 'Carry a reel or a stack of cards through the collection, 1956–1982.',
  room: true,
  look: {
    // The original 1.86 m presenter fills the aisle at conversational distance.
    // Use a 1.71 m figure and the full 3 m of floor in front of the equipment.
    figureScale: 0.92,
    cameraDistance: 2.9,
    portraitCameraDistance: 2.95,
    cameraTargetDrop: 0.7,
    portraitCameraTargetDrop: 0.57,
    shift: 0.32,
    indoors: true,
    // It has a light of its own, MachineRoomLight. These are for the visitor's own room.
    iblIntensity: 1,
    rigScale: 1
  },
  stage: {
    floor: {
      bounds: [
        [
          { x: -4.45, z: 3 },
          { x: -4.45, z: 0.85 },
          { x: -3.65, z: 0.85 },
          { x: -3.65, z: -1.95 },
          { x: -2, z: -1.95 },
          { x: -2.15, z: -2.75 },
          { x: -2.15, z: -4.2 },
          { x: 2.35, z: -4.2 },
          { x: 2.95, z: -3.8 },
          { x: 3.05, z: -1.95 },
          { x: 3.2, z: -1.95 },
          { x: 3.2, z: 1.35 },
          { x: 4.45, z: 1.35 },
          { x: 4.45, z: 3 }
        ]
      ],
      objects: [
        // The desk, and the Alto standing at its left end. The way through to the back is past its right end.
        [
          { x: -1.05, z: -2.2 },
          { x: 1.3, z: -2.2 },
          { x: 1.3, z: -1.33 },
          { x: -1.05, z: -1.33 }
        ],
        [
          { x: -2.05, z: -2.2 },
          { x: -1.55, z: -2.52 },
          { x: -1, z: -2.3 },
          { x: -1, z: -1.6 },
          { x: -1.68, z: -1.42 }
        ]
      ],
      circles: []
    },
    start: { x: 0, z: 0, yaw: 0 },
    // Everything here is seen from the front, so each place to stand is beside its thing and not before it.
    things: [
      {
        id: 'ramac',
        slot: tray,
        label: 'RAMAC 305',
        words: ['ramac', 'ramac 305', 'first hard drive', 'first hard disk', 'hard drive', 'hard disk'],
        at: [-2.8, 1, -2.65],
        stand: { x: -3.2, z: -1.4 },
        size: [1.2, 1.7, 1.1],
        line: 'This is the RAMAC, from 1956, the first computer with a hard disk. Fifty spinning platters held about five million characters.'
      },
      {
        id: 'disk',
        label: 'Disk storage',
        words: [
          'disk storage',
          'disk drive',
          'disk drives',
          'disk unit',
          'disk',
          'disks',
          'ibm 3350',
          '3350'
        ],
        at: [3.7, 0.8, -2.75],
        stand: { x: 2.35, z: -2.75 },
        size: [1.3, 1.2, 1.6],
        line: 'Twenty years after the RAMAC, this IBM disk unit held more than three hundred megabytes on each spindle. It still took a whole cabinet.'
      },
      {
        id: 'tape',
        slot: shelf,
        use: {
          on: 'Wind the tape',
          off: 'Stop winding',
          onWords: ['run the tape drive', 'start the tape', 'spin the reels'],
          offWords: ['stop the tape', 'stop the tape drive'],
          line: 'Watch the reels. To read the next file, the drive has to wind past everything before it.',
          hand: [0.82, 1.16, -4.25]
        },
        label: 'Tape unit',
        words: ['tape unit', 'tape', 'tapes', 'tape drive', 'tape drives', 'reels'],
        at: [1.18, 1, -4.6],
        stand: { x: 0.3, z: -3.6 },
        // Keep the tap target behind the loose cards at the front of the shelf.
        size: [0.78, 1.8, 0.52],
        line: 'An IBM tape unit. Inside, loops of tape hang in vacuum columns, so the reels can start and stop without snapping it.'
      },
      {
        id: 'alto',
        label: 'Xerox Alto',
        words: ['xerox alto', 'alto', 'xerox', 'first desktop'],
        at: [-1.5, 0.8, -1.95],
        // Close enough for a phone's narrow picture to have both of them in it.
        stand: { x: -2.2, z: -1.5 },
        size: [0.8, 1.2, 0.9],
        line: 'The Xerox Alto, from 1973. Windows, a mouse and a screen like a sheet of paper, ten years before most people saw any of them.'
      },
      {
        id: 'cp500',
        slot: desk,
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
        at: [0.86, 0.95, -1.73],
        stand: { x: 1.35, z: -0.9 },
        size: [0.6, 0.45, 0.6],
        line: 'A Prologica CP-500, built in Brazil in 1982. It was many people’s very first computer.'
      },
      {
        id: 'plugboard',
        label: 'Plugboard',
        words: ['plugboard', 'plug board', 'wires', 'patch panel', 'patch cables'],
        at: [-0.66, 0.97, -1.87],
        stand: { x: 0.1, z: -0.85 },
        size: [0.55, 0.5, 0.4],
        line: 'Before software, you changed what a machine did by moving these wires. One wrong hole and the payroll was wrong too.'
      },
      {
        id: 'cabinets',
        label: 'IBM 1401',
        words: ['ibm 1401', '1401', 'mainframe', 'payroll processor', 'payroll computer', 'cabinets', 'cabinet', 'grey boxes'],
        at: [3.07, 0.8, -4.25],
        stand: { x: 2, z: -3.55 },
        size: [1.2, 1.4, 0.8],
        line: 'Rows of IBM 1401s. In the middle of the sixties, close to half of all the computers in the world were one of these.'
      },
      {
        id: 'spare',
        label: 'Spare reel',
        words: ['reel', 'tape reel', 'spare tape reel', 'spool'],
        portable: { home: 'cp500' },
        at: desk.at,
        stand: desk.stand,
        size: [0.27, 0.05, 0.27],
        line: 'This spare reel holds magnetic tape. I can carry it over to the tape shelf.'
      },
      {
        id: 'cards',
        label: 'Punch cards',
        words: ['punched cards', 'time cards', 'deck', 'cards', 'card deck', 'stack of cards'],
        portable: { home: 'ramac' },
        at: tray.at,
        stand: tray.stand,
        size: [0.19, 0.05, 0.084],
        line: 'Each card holds one row of data. The stripe on the deck helps you spot cards that are out of order.'
      }
    ],
    seats: []
  }
}
