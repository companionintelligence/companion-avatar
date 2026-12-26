import { AvatarOptions } from '../../avatar/AvatarOptions'
import type { SceneSpec } from './sceneSpec'

/**
 * Bay 07. The floor was measured off the shipped model with `scripts/floor-plan.mjs`, and its places come
 * from `retrofutura.mjs`, both turned by the -0.185 radians the room is drawn at.
 */
export const bay07: SceneSpec = {
  id: 'retrofutura',
  label: 'Bay 07 · Night shift',
  title: 'Night shift',
  about: 'Join June on the 1976 night shift. Trace a payroll run from tape to terminal.',
  room: true,
  // Rows of lamps hang over the whole floor, and nothing in the hall throws a hard shadow.
  softShadow: true,
  host: AvatarOptions['Rocketbox Female 07'],
  sound: '/assets/environments/bay07.wav',
  guide: {
    hello:
      'Welcome to Bay Seven. I’m {name}, your guide on the night shift. Shall we start with the tape drives or the green screen?',
    setting: 'The visitor can see six twin-reel tape drives, an amber status panel and two green monitors.',
    topics: [
      {
        id: 'payroll',
        words: ['payroll', 'pay slip', 'paycheck', 'nightly batch', 'batch job'],
        line: 'Imagine a payroll run. I mount the tape with the hours, start the job and watch the terminal for errors.'
      },
      {
        id: 'sound',
        words: ['noise', 'noisy', 'loud', 'sound', 'hear', 'what are you listening to', 'hum', 'fan', 'fans'],
        line: 'That low hum is the cooling system. Listen for the higher whir when a tape drive starts to spin.'
      }
    ],
    otherwise:
      'This is a scripted tour. Ask me about the tape drives, the green screen, or the sound of the room.',
    asks: [
      { label: 'Tape drives', ask: 'Show me the tape drives', icon: 'disc' },
      { label: 'Green screen', ask: 'What is on the green screen?', icon: 'screen' }
    ]
  },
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
        stand: { x: -0.6, z: -2.6 },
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
        stand: { x: -0.6, z: -0.4 },
        // No higher than the console is, or its box takes the taps on the reels behind it.
        size: [1.2, 0.54, 0.9],
        line: 'See that green trace? An electron beam draws it on phosphor, which keeps glowing for a moment after the beam moves on.'
      },
      {
        id: 'panel',
        label: 'Status panel',
        words: [
          'status panel',
          'amber panel',
          'amber lights',
          'amber lamps',
          'lamps',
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
          'bay two',
          'other tape drives',
          'other drives',
          'second bank',
          'right bank',
          'backup tapes',
          'backups'
        ],
        at: [4.45, 1.35, -4.1],
        stand: { x: 2.1, z: -3.6 },
        size: [2.6, 1.9, 1.3],
        line: 'Those three keep a second copy of the night’s work. If one reel fails, nobody has to start again.'
      }
    ],
    seats: []
  }
}
