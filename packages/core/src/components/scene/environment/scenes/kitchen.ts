import { AvatarOptions } from '../../avatar/AvatarOptions'
import type { SceneSpec } from './sceneSpec'

/** The last hour of sun in a small kitchen. Modelled, lit and baked by `scripts/rooms/kitchen.py`. */
export const kitchen: SceneSpec = {
  id: 'kitchen',
  label: 'Maya’s kitchen',
  title: 'Kitchen',
  about: 'Supper from what is left in the cupboard',
  room: true,
  // The sun is behind the avatar, and the shadow that the app casts would fall toward it.
  softShadow: true,
  baked: {
    model: '/assets/environments/kitchen.glb',
    lights: [
      { kind: 'sky', color: '#f2dcc2', ground: '#e79a6c', intensity: 1.2 },
      // Through the garden door and the window over the sink, from behind and to the right. A lamp and not a sun,
      // because little of it gets as far as the bench.
      { kind: 'lamp', color: '#ffbb76', intensity: 375, at: [5, 2.9, -4], reach: 12 },
      // The window on the shady side.
      { kind: 'lamp', color: '#fbf0e6', intensity: 90, at: [-2.2, 2.2, 6.5], reach: 13 }
    ]
  },
  host: AvatarOptions['Rocketbox Female 01'],
  guide: {
    hello: 'Come in, come in. I’m {name}. Shall I tell you what’s for supper, or show you the herbs?',
    setting:
      'The visitor can see a small home kitchen in evening sun, with an old stove, copper pans, shelves of jars, herbs on the window sill, a radio, and a table under a lamp.',
    topics: [
      {
        id: 'supper',
        words: ['supper', 'dinner', 'food', 'cooking', 'eat', 'hungry', 'soup', 'menu', 'tonight', 'smell', 'smells'],
        line: 'Bean soup, warm bread, and a pear to finish. Nothing fancy, and nothing I had to go out for.'
      },
      {
        id: 'waste',
        words: [
          'waste',
          'leftovers',
          'leftover',
          'left over',
          'throw away',
          'stale',
          'scraps',
          'peelings',
          'save money'
        ],
        line: 'Stale bread goes in the soup, and clean peelings make the stock. Very little gets past me.'
      },
      {
        id: 'learn',
        words: [
          "can't cook",
          'cannot cook',
          'learn',
          'learn to cook',
          'teach me',
          'beginner',
          'easy',
          'recipe',
          'tip',
          'advice'
        ],
        line: 'Start with soup. It forgives almost everything, as long as you keep tasting it.'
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
        line: 'Very well, thank you. The bread is still warm, and nobody is in a hurry.',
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
        line: 'I’m a character in this app, and my lines here were written in advance. I’m afraid the soup is made up too.'
      },
      {
        id: 'thanks',
        words: ['thanks', 'thank you', 'cheers', 'lovely kitchen', 'beautiful kitchen', 'nice kitchen'],
        line: 'You’re very welcome. Come back when you’re hungry.',
        emotion: 'happy'
      },
      {
        id: 'bye',
        words: ['bye', 'goodbye', 'good night', 'see you', 'have to go', 'got to go'],
        line: 'Goodbye, then. Take a pear for the road.',
        emotion: 'happy'
      }
    ],
    otherwise:
      'My answers here were written in advance, and I don’t have one for that. Ask me about supper, the herbs or the stove.',
    asks: [
      { label: 'Supper', ask: 'What’s for supper?', icon: 'pot' },
      { label: 'Herbs', ask: 'Show me the herbs', icon: 'leaf' }
    ]
  },
  effects: {
    stove: {
      sound: { src: '/assets/environments/kitchen/sizzle.mp3', loop: 16, volume: 0.8 },
      light: { kind: 'lamp', color: '#ff9f52', intensity: 1.6, at: [-0.78, 1.15, -1.75], reach: 2.4 }
    },
    radio: {
      sound: { src: '/assets/environments/kitchen/tune.mp3', loop: 30.4762, volume: 0.5 },
      light: { kind: 'lamp', color: '#ffbe62', intensity: 0.5, at: [-2.7, 1.05, -0.3], reach: 1.5 }
    },
    lamp: { light: { kind: 'lamp', color: '#ffc27a', intensity: 3.2, at: [2, 1.6, -0.6], reach: 3.2 } }
  },
  look: {
    cameraDistance: 2.4,
    portraitCameraDistance: 3,
    cameraTargetDrop: 0.22,
    portraitCameraTargetDrop: 0.12,
    iblIntensity: 0.12,
    rigScale: 0.12
  },
  stage: {
    floor: {
      bounds: [
        [
          { x: -3.08, z: -1.57 },
          { x: 1.99, z: -1.57 },
          { x: 1.99, z: -2.26 },
          { x: 3.33, z: -2.26 },
          { x: 3.33, z: -1.41 },
          { x: 3.48, z: -1.41 },
          { x: 3.48, z: 0.98 },
          { x: 3.07, z: 0.98 },
          { x: 3.07, z: 2.12 },
          { x: 3.48, z: 2.12 },
          { x: 3.48, z: 3.98 },
          { x: -3.08, z: 3.98 },
          { x: -3.08, z: 0.83 },
          { x: -2.61, z: 0.83 },
          { x: -2.61, z: -0.63 },
          { x: -3.08, z: -0.63 }
        ]
      ],
      objects: [
        // The chair to sit on, and the one behind the table.
        [
          { x: 1.06, z: 0.09 },
          { x: 1.39, z: 0.34 },
          { x: 1.69, z: -0.06 },
          { x: 1.36, z: -0.31 }
        ],
        [
          { x: 2.38, z: -1.04 },
          { x: 2.57, z: -0.67 },
          { x: 3.01, z: -0.9 },
          { x: 2.82, z: -1.27 }
        ],
        // The bench, the boots, the crate and the broom.
        [
          { x: -3.08, z: 1.12 },
          { x: -2.64, z: 1.12 },
          { x: -2.64, z: 2.32 },
          { x: -3.08, z: 2.32 }
        ],
        [
          { x: 2.15, z: -2.26 },
          { x: 2.42, z: -2.26 },
          { x: 2.42, z: -1.92 },
          { x: 2.15, z: -1.92 }
        ],
        [
          { x: 3.1, z: 0.14 },
          { x: 3.42, z: 0.14 },
          { x: 3.42, z: 0.7 },
          { x: 3.1, z: 0.7 }
        ],
        [
          { x: 2.28, z: 3.76 },
          { x: 2.62, z: 3.76 },
          { x: 2.62, z: 3.98 },
          { x: 2.28, z: 3.98 }
        ],
        // The larder in the corner, and the coats.
        [
          { x: -3.08, z: 3.28 },
          { x: -2.58, z: 3.28 },
          { x: -2.58, z: 3.98 },
          { x: -3.08, z: 3.98 }
        ],
        [
          { x: 3.32, z: 2.55 },
          { x: 3.48, z: 2.55 },
          { x: 3.48, z: 3.3 },
          { x: 3.32, z: 3.3 }
        ]
      ],
      circles: [
        { x: 2, z: -0.6, radius: 0.46 },
        { x: -2.74, z: 2.84, radius: 0.32 }
      ]
    },
    start: { x: 0, z: 0, yaw: 0 },
    things: [
      {
        id: 'stove',
        label: 'Stove',
        words: ['stove', 'cooker', 'hob', 'oven', 'pan', 'frying pan', 'onions', 'burner'],
        at: [-0.9, 0.95, -1.9],
        stand: { x: -0.42, z: -1.24 },
        size: [0.75, 0.7, 0.75],
        line: 'My old stove. Onions go in first, low and slow. After ten minutes the whole street wants to come in.',
        use: {
          on: 'Light the stove',
          off: 'Stop cooking',
          onWords: ['start cooking', 'light the gas', 'fry the onions', 'cook the onions', 'heat the pan'],
          offWords: [
            'put out the flame',
            'turn off the gas',
            'turn off the heat',
            'turn the stove down',
            'turn down the stove',
            'turn the heat down',
            'turn down the heat'
          ],
          line: 'There. Keep the flame small, and onions turn sweet instead of black.',
          hand: [-0.7, 0.82, -1.62]
        }
      },
      {
        id: 'herbs',
        label: 'Herbs',
        words: [
          'herbs',
          'herb',
          'basil',
          'thyme',
          'mint',
          'chives',
          'rosemary',
          'plants',
          'window sill',
          'windowsill',
          'window'
        ],
        at: [1.2, 1.25, -2.3],
        stand: { x: 0.34, z: -1.24 },
        size: [1.35, 0.6, 0.5],
        line: 'Basil, thyme, mint, chives and rosemary. Pick a little and often, and only water them when the soil feels dry.'
      },
      {
        id: 'jars',
        label: 'Jars',
        words: [
          'jars',
          'jar',
          'shelf',
          'shelves',
          'beans',
          'pasta',
          'rice',
          'lentils',
          'spices',
          'cupboard',
          'pantry'
        ],
        at: [-1.88, 1.55, -2.2],
        stand: { x: -1.18, z: -1.24 },
        size: [0.95, 0.75, 0.45],
        line: 'Beans, rice, pasta, lentils. Before I buy anything, I ask the jars what we’re having.'
      },
      {
        id: 'radio',
        label: 'Radio',
        words: ['radio', 'wireless', 'music', 'tune', 'song'],
        at: [-2.83, 1.02, -0.26],
        stand: { x: -2.14, z: -0.45 },
        size: [0.5, 0.5, 0.5],
        line: 'This radio is older than I am. It knows one happy tune, and that’s plenty.',
        use: {
          on: 'Play the radio',
          off: 'Stop the music',
          onWords: ['play some music', 'play music', 'play the music', 'radio on', 'music on'],
          offWords: ['radio off', 'music off', 'turn the music off', 'turn off the music'],
          line: 'Good idea. Onions like a bit of company.',
          hand: [-2.72, 0.95, -0.35]
        }
      },
      {
        id: 'lamp',
        label: 'Lamp',
        words: ['lamp', 'light', 'lampshade', 'table', 'notebook', 'kitchen table'],
        at: [2, 1.5, -0.6],
        stand: { x: 1.45, z: -1.15 },
        size: [0.6, 0.6, 0.6],
        line: 'I hung this lamp low on purpose. Under it, even toast looks like a proper dinner.',
        use: {
          on: 'Light the lamp',
          off: 'Lamp off',
          onWords: ['lamp on', 'light on', 'pull the cord'],
          offWords: ['light off', 'dim the lamp'],
          line: 'There we are. Now it’s supper time, whatever the clock says.',
          hand: [1.9, 1.43, -0.71]
        }
      }
    ],
    seats: [
      {
        id: 'chair',
        label: 'Chair',
        words: ['chair', 'seat', 'kitchen chair'],
        x: 1.35,
        z: 0.05,
        yaw: -0.646,
        height: 0.47
      },
      {
        id: 'bench',
        label: 'Bench',
        words: ['bench', 'cushion', 'cushions'],
        x: -2.78,
        z: 1.72,
        yaw: Math.PI / 2,
        height: 0.47
      }
    ]
  }
}
