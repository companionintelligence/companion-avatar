import { AvatarOptions } from '../../avatar/AvatarOptions'
import type { SceneSpec } from './sceneSpec'

/** A bicycle workshop on a bright morning. Modelled, lit and baked by `scripts/rooms/workshop.py`. */
export const workshop: SceneSpec = {
  id: 'workshop',
  label: 'Theo’s workshop',
  title: 'Workshop',
  about: 'A bicycle repair shop that would rather mend than sell',
  room: true,
  // No sunbeam reaches the middle of the floor, so nobody there throws a hard shadow.
  softShadow: true,
  baked: {
    model: '/assets/environments/workshop.glb',
    lights: [
      { kind: 'sky', color: '#eaf0ff', ground: '#a39a8c', intensity: 0.4 },
      // The windows on the street side, to the right and a little in front.
      { kind: 'sun', color: '#f2f5ff', intensity: 3.6, from: [3.1, 2.1, 1.5] },
      // The lamp over the repair stand.
      { kind: 'lamp', color: '#ffc37a', intensity: 5.5, at: [-1.3, 2.3, -1.2], reach: 4.5 }
    ]
  },
  host: AvatarOptions['Rocketbox Male 05'],
  guide: {
    hello:
      'Come in, and mind the pump. I’m {name}, and I mend bicycles. Shall I show you the one on the stand, or spin a wheel for you?',
    setting:
      'The visitor can see an orange touring bicycle hanging in a repair stand, a wheel in a truing stand, a workbench with a vice under a wall of tools, a work lamp, and two big windows onto a quiet street.',
    topics: [
      {
        id: 'puncture',
        words: [
          'puncture',
          'punctures',
          'flat',
          'flat tyre',
          'tyre',
          'tyres',
          'tire',
          'tires',
          'inner tube',
          'patch',
          'thorn'
        ],
        line: 'Find the hole in the tube, then find the thorn in the tyre. Feel for it with a cloth, never with bare fingers.'
      },
      {
        id: 'brakes',
        words: [
          'brakes',
          'brake',
          'safe',
          'safe to ride',
          'before a ride',
          'before i ride',
          'check',
          'checks',
          'ready to ride'
        ],
        line: 'Squeeze both brakes before every ride. If a lever touches the handlebar, the bicycle stays here until it’s mended.'
      },
      {
        id: 'buy',
        words: [
          'buy',
          'sell',
          'for sale',
          'new bike',
          'new bicycle',
          'new one',
          'price',
          'cost',
          'how much',
          'cheap',
          'expensive'
        ],
        line: 'I’d rather mend the one you have. A good frame outlives three sets of everything else.'
      },
      {
        id: 'how',
        words: [
          'how are you',
          'how are things',
          "how's it going",
          'how is it going',
          'how do you do',
          'how do you feel'
        ],
        line: 'Well, thank you. The coffee is hot, the oil can is full, and nothing I mended has come back.',
        emotion: 'happy'
      },
      {
        id: 'real',
        words: [
          'are you real',
          'real person',
          'human',
          'robot',
          'a bot',
          'an ai',
          'are you alive',
          'recorded'
        ],
        line: 'I’m a character in this app, and my lines here were written in advance. The advice about brakes is real, though.'
      },
      {
        id: 'thanks',
        words: ['thanks', 'thank you', 'cheers', 'nice workshop', 'lovely workshop', 'great workshop'],
        line: 'Any time. Bring it in before it breaks, not after.',
        emotion: 'happy'
      },
      {
        id: 'bye',
        words: ['bye', 'goodbye', 'good night', 'see you', 'have to go', 'got to go'],
        line: 'Goodbye, then. Ride gently, and listen to your chain.',
        emotion: 'happy'
      }
    ],
    otherwise:
      'My answers here were written in advance, and I don’t have one for that. Ask me about the bicycle, a puncture or your brakes.',
    asks: [
      { label: 'Bicycle', ask: 'Show me the bicycle', icon: 'bike' },
      { label: 'Wheel', ask: 'Spin the wheel', icon: 'wrench' }
    ]
  },
  effects: {
    bicycle: { sound: { src: '/assets/environments/workshop/chain.mp3', loop: 14.28, volume: 0.35 } },
    wheel: { sound: { src: '/assets/environments/workshop/wheel.mp3', loop: 14.28, volume: 0.4 } },
    lamp: { light: { kind: 'lamp', color: '#ffbf74', intensity: 1.6, at: [1.43, 1.36, -2.18], reach: 3 } }
  },
  look: {
    cameraDistance: 2.4,
    portraitCameraDistance: 3,
    cameraTargetDrop: 0.22,
    portraitCameraTargetDrop: 0.12,
    iblIntensity: 0.15,
    rigScale: 0.2
  },
  stage: {
    floor: {
      bounds: [
        [
          { x: -2.86, z: -3.17 },
          { x: 1.46, z: -3.17 },
          { x: 1.46, z: -2.47 },
          { x: 2.94, z: -2.47 },
          { x: 2.94, z: -1.33 },
          { x: 3.07, z: -1.33 },
          { x: 3.07, z: 0.48 },
          { x: 2.64, z: 0.48 },
          { x: 2.64, z: 2.02 },
          { x: 3.07, z: 2.02 },
          { x: 3.07, z: 3.55 },
          { x: -1.68, z: 3.55 },
          { x: -1.68, z: 3.08 },
          { x: -3.37, z: 3.08 },
          { x: -3.37, z: 1.83 },
          { x: -2.95, z: 1.83 },
          { x: -2.95, z: -1.0 },
          { x: -2.86, z: -1.0 }
        ]
      ],
      objects: [
        // The bicycle in its stand.
        [
          { x: -2.47, z: -1.33 },
          { x: -0.7, z: -1.2 },
          { x: -0.7, z: -1.85 },
          { x: -2.47, z: -1.7 }
        ],
        // The wheel in the truing stand.
        [
          { x: 0.54, z: -1.64 },
          { x: 1.26, z: -1.64 },
          { x: 1.26, z: -1.86 },
          { x: 0.54, z: -1.86 }
        ],
        // The vice, where it stands out from the bench.
        [
          { x: 1.89, z: -2.27 },
          { x: 2.16, z: -2.27 },
          { x: 2.16, z: -2.47 },
          { x: 1.89, z: -2.47 }
        ]
      ],
      circles: [
        { x: 0.9, z: -1.75, radius: 0.25 },
        { x: -1.86, z: -1.84, radius: 0.15 },
        { x: -0.84, z: -2.96, radius: 0.18 },
        { x: 1.95, z: -1.2, radius: 0.2 },
        // The head of the work lamp, at the height of a chest.
        { x: 1.53, z: -2.24, radius: 0.14 },
        // The plant by the door. Its leaves reach further than its pot.
        { x: 2.66, z: 3.14, radius: 0.41 }
      ]
    },
    start: { x: 0, z: 0, yaw: 0 },
    things: [
      {
        id: 'bicycle',
        label: 'Bicycle',
        words: [
          'bicycle',
          'bike',
          'touring bicycle',
          'orange bicycle',
          'repair stand',
          'pedals',
          'chain',
          'gears',
          'saddle',
          'handlebars',
          'squeak',
          'squeaks',
          'oil'
        ],
        at: [-1.6, 0.95, -1.5],
        stand: { x: -1.45, z: -2.11 },
        size: [1.75, 1.1, 0.5],
        line: 'This one came in squeaking. One drop of oil on every link, and it hasn’t said a word since.',
        use: {
          on: 'Turn the pedals',
          off: 'Stop the pedals',
          onWords: [
            'spin the pedals',
            'turn the cranks',
            'run the chain',
            'run the gears',
            'start pedalling'
          ],
          offWords: ['stop pedalling', 'stop the cranks', 'stop the chain', 'stop the gears'],
          line: 'Listen. A clean chain purrs, and a dry one complains.',
          hand: [-1.71, 0.96, -1.62]
        }
      },
      {
        id: 'wheel',
        label: 'Wheel',
        words: ['wheel', 'truing stand', 'spokes', 'spoke', 'rim', 'freewheel', 'wobble'],
        at: [0.9, 1.16, -1.75],
        stand: { x: 0.86, z: -2.33 },
        size: [0.75, 0.8, 0.5],
        line: 'Pluck the spokes and they ring like strings. The dull one is loose, and that’s where the wobble starts.',
        use: {
          on: 'Spin the wheel',
          off: 'Stop the wheel',
          onWords: ['turn the wheel', 'start the wheel', 'give it a spin'],
          offWords: ['hold the wheel', 'stop spinning'],
          line: 'Watch the rim, not the spokes. If the gap at the gauge changes, it isn’t true yet.',
          hand: [0.88, 1.5, -1.75]
        }
      },
      {
        id: 'lamp',
        label: 'Work lamp',
        words: ['work lamp', 'lamp', 'light', 'lights'],
        at: [1.52, 1.44, -2.24],
        stand: { x: 1.0, z: -2.42 },
        size: [0.4, 0.45, 0.4],
        line: 'This lamp bends to wherever the trouble is. Half of mending is seeing.',
        use: {
          on: 'Light the lamp',
          off: 'Lamp off',
          onWords: ['lamp on', 'light on'],
          offWords: ['light off'],
          line: 'There. Now a crack has nowhere to hide.',
          hand: [1.46, 1.49, -2.21]
        }
      },
      {
        id: 'tools',
        label: 'Tool wall',
        words: [
          'tool wall',
          'tools',
          'tool',
          'spanners',
          'spanner',
          'wrench',
          'screwdrivers',
          'hammer',
          'pliers',
          'workbench',
          'vice'
        ],
        at: [2.39, 1.75, -3.1],
        stand: { x: 2.38, z: -1.94 },
        size: [1.4, 1.3, 0.5],
        line: 'Every tool has its own shape on the board. When I see a bare black one, I know what I’ve lost.'
      },
      {
        id: 'window',
        label: 'Window',
        words: ['window', 'windows', 'street', 'outside', 'view', 'road', 'trees', 'houses'],
        at: [3.15, 1.95, -1.6],
        stand: { x: 2.45, z: -1.72 },
        size: [0.5, 2, 2.2],
        line: 'I know most people here by their bicycles. A dry chain I can hear from the end of the street.'
      }
    ],
    seats: [
      {
        id: 'stool',
        label: 'Stool',
        words: ['stool', 'shop stool'],
        x: 1.95,
        z: -1.2,
        yaw: -0.5,
        height: 0.47
      },
      {
        id: 'bench',
        label: 'Bench',
        words: ['bench', 'wooden bench', 'cushion'],
        x: 2.86,
        z: 1.0,
        yaw: -Math.PI / 2,
        height: 0.47
      }
    ]
  }
}
