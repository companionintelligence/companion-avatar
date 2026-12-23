import { AvatarOptions } from '../../avatar/AvatarOptions'
import type { SceneSpec } from './sceneSpec'

/** A round room under an open dome on a clear night. Modelled, lit and baked by `scripts/rooms/observatory.py`. */
export const observatory: SceneSpec = {
  id: 'observatory',
  label: 'Iris’s observatory',
  title: 'Observatory',
  about: 'An open dome on a clear night',
  room: true,
  baked: {
    model: '/assets/environments/observatory.glb',
    lights: [
      { kind: 'sky', color: '#ffbec2', ground: '#a81408', intensity: 0.57 },
      // The lantern that hangs from the gallery, in front and to the right. It is farther off here than in the room,
      // so that whoever walks up to it is not burnt out.
      { kind: 'lamp', color: '#ffbb6c', intensity: 76, at: [3.2, 2.6, 2.8], reach: 10 },
      // The night, from the slit behind. It comes in low, or it would shine down an open mouth.
      { kind: 'lamp', color: '#86b1ff', intensity: 120, at: [-3, 2.4, -4.5], reach: 9 }
    ]
  },
  host: AvatarOptions['Rocketbox Female 02'],
  guide: {
    hello:
      'Come in, and let your eyes settle. I’m {name}, and it’s a lovely clear night. Shall we start with the telescope or the Moon?',
    setting:
      'The visitor can see a round observatory at night under an open dome, with a green and brass telescope, a clockwork model of the planets, a globe of the Moon, a pierced brass lantern, bookshelves, a desk with a star chart, and a cat on the sill looking out at the Milky Way.',
    topics: [
      {
        id: 'twinkle',
        words: ['twinkle', 'twinkles', 'twinkling', 'flicker', 'flickering', 'shimmer'],
        line: 'A star is only a pinprick of light, and moving air keeps nudging it. Planets look a little bigger, so they shine more steadily.'
      },
      {
        id: 'dark',
        words: [
          'dark',
          'my eyes',
          'your eyes',
          'eyes',
          'night vision',
          'see better',
          'see more stars',
          'red light',
          'red lamp',
          'door'
        ],
        line: 'Give your eyes twenty minutes in the dark, and you’ll see far more stars. Red light disturbs them least, so the lamp by the door is red.'
      },
      {
        id: 'past',
        words: [
          'how far',
          'far away',
          'distance',
          'light year',
          'light years',
          'nearest star',
          'closest star',
          'back in time',
          'the past',
          'old light',
          'starlight',
          'moonlight'
        ],
        line: 'Looking up is looking back in time. Moonlight is about a second old, and light from the nearest star beyond our Sun is more than four years old.'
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
        line: 'Very well, thank you. One look at a clear sky, and I’m wide awake.',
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
        line: 'I’m a character in this app, and my lines here were written in advance. The bright stars outside are in their true places, though.'
      },
      {
        id: 'thanks',
        words: [
          'thanks',
          'thank you',
          'cheers',
          'lovely place',
          'beautiful place',
          'lovely room',
          'beautiful room'
        ],
        line: 'You’re welcome. It’s far more fun to look up with somebody.',
        emotion: 'happy'
      },
      {
        id: 'bye',
        words: ['bye', 'goodbye', 'good night', 'see you', 'have to go', 'got to go'],
        line: 'Good night, then. Before you go to bed, stop and look up once.',
        emotion: 'happy'
      }
    ],
    otherwise:
      'My answers here were written in advance, and I don’t have one for that. Ask me about the telescope, the Moon, or why stars twinkle.',
    asks: [
      { label: 'Telescope', ask: 'Show me the telescope', icon: 'telescope' },
      { label: 'Moon', ask: 'Tell me about the Moon', icon: 'moon' }
    ]
  },
  effects: {
    telescope: { sound: { src: '/assets/environments/observatory/drive.mp3', loop: 19.2, volume: 0.15 } },
    orrery: { sound: { src: '/assets/environments/observatory/orrery.mp3', loop: 24, volume: 0.3 } },
    lantern: {
      sound: { src: '/assets/environments/observatory/bells.mp3', loop: 40, volume: 0.2 },
      light: { kind: 'lamp', color: '#ffc27a', intensity: 1, at: [2.65, 1.04, 1.29], reach: 3 }
    }
  },
  look: {
    cameraDistance: 2.4,
    portraitCameraDistance: 3,
    cameraTargetDrop: 0.22,
    portraitCameraTargetDrop: 0.12,
    iblIntensity: 0.04,
    rigScale: 0.06
  },
  stage: {
    floor: {
      bounds: [
        [
          { x: -1.13, z: -3.54 },
          { x: 1.13, z: -3.54 },
          { x: 1.78, z: -3.36 },
          { x: 1.73, z: -3 },
          { x: 2.45, z: -2.45 },
          { x: 3, z: -1.73 },
          { x: 3.34, z: -0.9 },
          { x: 3.46, z: 0 },
          { x: 3.8, z: 0.07 },
          { x: 3.67, z: 0.98 },
          { x: 3.29, z: 1.9 },
          { x: 2.69, z: 2.69 },
          { x: 1.9, z: 3.29 },
          { x: 1.67, z: 3.21 },
          { x: 1.09, z: 3.45 },
          { x: 0.65, z: 3.66 },
          { x: -0.65, z: 3.66 },
          { x: -1.27, z: 3.5 },
          { x: -1.96, z: 3.26 },
          // The bench, the clock, and then behind the globe and the telescope, where there is no room to turn.
          { x: -1.76, z: 2.82 },
          { x: -2.4, z: 2.31 },
          { x: -2.88, z: 1.67 },
          { x: -3.2, z: 0.92 },
          { x: -3.59, z: 0.96 },
          { x: -3.49, z: 0.71 },
          { x: -3.55, z: 0.22 },
          { x: -3.2, z: -0.5 },
          { x: -2.3, z: -0.8 },
          { x: -2.2, z: -1.7 },
          { x: -1.9, z: -2.7 }
        ]
      ],
      objects: [
        // The low end of the telescope.
        [
          { x: -2.2, z: -1.1 },
          { x: -1.91, z: -0.86 },
          { x: -1.27, z: -1.64 },
          { x: -1.57, z: -1.88 }
        ],
        // The ladder on the shelves, and the books at its foot.
        [
          { x: 1.41, z: -2.27 },
          { x: 1.79, z: -1.98 },
          { x: 2.27, z: -2.62 },
          { x: 1.89, z: -2.91 }
        ],
        [
          { x: 0.89, z: -3.25 },
          { x: 1.15, z: -3.32 },
          { x: 1.21, z: -3.11 },
          { x: 0.95, z: -3.04 }
        ],
        // The desk and its chair.
        [
          { x: 2.46, z: -1.89 },
          { x: 3.03, z: -0.66 },
          { x: 2.38, z: -0.35 },
          { x: 1.81, z: -1.58 }
        ],
        [
          { x: 1.79, z: -1.11 },
          { x: 2.13, z: -0.79 },
          { x: 1.81, z: -0.45 },
          { x: 1.47, z: -0.77 }
        ]
      ],
      circles: [
        // The pier, the orrery, the Moon, the lantern’s table and the basket of charts.
        { x: -1.62, z: -2.16, radius: 0.52 },
        { x: 0.84, z: -1.75, radius: 0.52 },
        { x: -1.97, z: -0.46, radius: 0.3 },
        { x: 2.65, z: 1.29, radius: 0.315 },
        { x: 2.52, z: -0.18, radius: 0.16 }
      ]
    },
    start: { x: 0, z: 0, yaw: 0 },
    things: [
      {
        id: 'telescope',
        label: 'Telescope',
        words: [
          'telescope',
          'big telescope',
          'eyepiece',
          'lens',
          'drive',
          'clock drive',
          'finder',
          'tripod',
          'pier'
        ],
        at: [-1.45, 1.6, -1.8],
        stand: { x: -0.94, z: -1.58 },
        size: [1.3, 1.9, 1.5],
        line: 'A telescope gathers light the way a bucket gathers rain. The wider it is, the more it catches.',
        use: {
          on: 'Start the drive',
          off: 'Stop the drive',
          onWords: ['start the clockwork', 'follow the stars', 'track the stars', 'let the clockwork run'],
          offWords: ['stop the clockwork', 'stop the telescope'],
          line: 'There, it hums. The clockwork turns the telescope as the Earth rolls on, so a star stays put.',
          hand: [-1.38, 1.22, -1.9]
        }
      },
      {
        id: 'orrery',
        label: 'Orrery',
        words: [
          'orrery',
          'planets',
          'planet',
          'solar system',
          'model of the planets',
          'clockwork',
          'mercury',
          'venus',
          'mars',
          'jupiter',
          'saturn',
          'earth',
          'sun'
        ],
        at: [0.84, 1.1, -1.75],
        stand: { x: 0.08, z: -1.2 },
        size: [1.05, 0.55, 1.05],
        line: 'This is an orrery, a clockwork model of the planets. Mercury laps the Sun four times in one of our years.',
        use: {
          on: 'Start the planets',
          off: 'Stop the planets',
          onWords: ['spin the planets', 'turn the planets', 'move the planets', 'pull the lever'],
          offWords: ['hold the planets', 'push the lever'],
          line: 'Off they go. The closer a planet is to the Sun, the faster it has to run.',
          hand: [0.39, 1.09, -1.45]
        }
      },
      {
        id: 'moon',
        label: 'Moon globe',
        words: ['moon', 'moon globe', 'globe', 'craters', 'crater', 'dark patches', 'seas', 'lava'],
        at: [-1.97, 1.07, -0.46],
        stand: { x: -1.1, z: -0.02 },
        size: [0.7, 0.8, 0.7],
        line: 'From Earth we only ever see this side. The dark patches are called seas, but they’re old lava, set hard billions of years ago.'
      },
      {
        id: 'sky',
        label: 'Night sky',
        words: [
          'sky',
          'night sky',
          'stars',
          'star',
          'milky way',
          'galaxy',
          'constellations',
          'constellation',
          'slit',
          'dome',
          'opening',
          'view',
          'window',
          'outside',
          'cat'
        ],
        at: [0, 1.75, -3.8],
        stand: { x: 0.42, z: -2.9 },
        size: [1.9, 1.5, 0.4],
        line: 'That pale band is the Milky Way, our own galaxy seen from inside, like a forest from among the trees. Even the cat is watching.'
      },
      {
        id: 'lantern',
        label: 'Star lantern',
        words: ['star lantern', 'lantern', 'projector', 'star projector', 'brass ball', 'lamp', 'light'],
        at: [2.65, 1.04, 1.29],
        stand: { x: 1.94, z: 0.9 },
        size: [0.6, 0.7, 0.6],
        line: 'This lantern is for cloudy nights. Light it, and the holes in the brass throw stars onto the dome.',
        use: {
          on: 'Light the lantern',
          off: 'Dim the lantern',
          onWords: ['stars on', 'turn on the stars', 'make some stars', 'project the stars'],
          offWords: ['stars off', 'turn off the stars', 'put out the lantern', 'put it out'],
          line: 'There. When clouds cover the sky, we make our own.',
          hand: [2.44, 1.06, 1.29]
        }
      }
    ],
    seats: [
      {
        id: 'chair',
        label: 'Desk chair',
        words: ['chair', 'desk chair', 'desk', 'seat', 'star chart', 'charts'],
        x: 1.8,
        z: -0.78,
        yaw: -0.75,
        height: 0.47
      },
      {
        id: 'bench',
        label: 'Bench',
        words: ['bench', 'cushion', 'cushions', 'pillow', 'pillows'],
        x: -2.85,
        z: 2.15,
        yaw: 2.214,
        height: 0.47
      }
    ]
  }
}
