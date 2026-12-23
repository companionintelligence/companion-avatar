import { AvatarOptions } from '../../avatar/AvatarOptions'
import type { SceneSpec } from './sceneSpec'

/** A small second-hand shop on a wet evening. Modelled, lit and baked by `scripts/rooms/record_shop.py`. */
export const recordShop: SceneSpec = {
  id: 'record-shop',
  label: 'Felix’s record shop',
  title: 'Record shop',
  about: 'Second-hand vinyl and a story for every sleeve',
  room: true,
  baked: {
    model: '/assets/environments/record-shop.glb',
    // Found by measuring how much light reaches a white ball in the model, wherever the host can be.
    lights: [
      { kind: 'sky', color: '#ffb070', ground: '#d0623a', intensity: 0.65 },
      // The lamp under the ceiling that points at the rug. Its reach ends before the armchair, as its cone does.
      { kind: 'lamp', color: '#ffcf8e', intensity: 44, at: [1.31, 2.96, 2.27], reach: 5.1 },
      // The blue street, which outlines whoever stands before the window.
      { kind: 'lamp', color: '#84acff', intensity: 20, at: [0, 1.84, -4.25], reach: 6.6 },
      // The lamp by the armchair, brought round far enough to reach the face of whoever sits there.
      { kind: 'lamp', color: '#ffb36a', intensity: 3, at: [-1.12, 1.22, -0.92], reach: 3 },
      // The one over the turntable.
      { kind: 'lamp', color: '#ffb970', intensity: 2.15, at: [1.92, 1.92, -1.42], reach: 5 }
    ]
  },
  host: AvatarOptions['Rocketbox Male 04'],
  guide: {
    hello:
      'Evening. I’m {name}, and this is my shop. Shall I put a record on, or tell you how a groove makes a sound?',
    setting:
      'The visitor can see a small second-hand record shop on a wet evening, with bins of records under the window, a wall of sleeves, two big loudspeakers, a neon sign that says “listen”, a mustard armchair, and a counter with a turntable.',
    topics: [
      {
        id: 'groove',
        words: [
          'groove',
          'grooves',
          'how does a record work',
          'how do records work',
          'how does vinyl work',
          'how does it work',
          'how it works',
          'make a sound',
          'makes a sound',
          'make sound',
          'make music',
          'makes music',
          'amplifier',
          'amp',
          'stylus',
          'science'
        ],
        line: 'A groove is a picture of the sound. The needle shakes as it follows the bends, and the amplifier makes that shaking big enough to hear.'
      },
      {
        id: 'care',
        words: [
          'hold',
          'hold a record',
          'handle',
          'fingerprint',
          'fingerprints',
          'scratch',
          'scratches',
          'scratched',
          'dust',
          'dusty',
          'clean',
          'clean a record',
          'clean my records',
          'look after',
          'take care',
          'warped',
          'store records',
          'store my records',
          'store them'
        ],
        line: 'Hold it by the edge and the label, never by the grooves. Keep it upright, keep it cool, and it will outlast the pair of us.'
      },
      {
        id: 'pick',
        words: [
          'recommend',
          'recommendation',
          'recommendations',
          'suggest',
          'suggestion',
          'surprise me',
          'favourite',
          'favorite',
          'favourites',
          'favorites',
          'best',
          'what should i listen to',
          'kind of music',
          'something new',
          'something good',
          'choose',
          'whole side',
          'album',
          'albums',
          'skip',
          'shuffle',
          'playlist',
          'streaming',
          'why vinyl',
          'why records',
          'like vinyl',
          'like records'
        ],
        line: 'Pick the sleeve you can’t explain, and play the whole side before you judge it. That’s how I found nearly everything I love.',
        emotion: 'happy'
      },
      {
        id: 'how',
        words: [
          'how are you',
          'how are things',
          "how's it going",
          'how is it going',
          "how's business",
          'how is business',
          'how do you do',
          'how do you feel',
          'good evening',
          'rain',
          'raining',
          'weather'
        ],
        line: 'Can’t complain. It’s raining, the lamp is on, and nobody has asked me for a ringtone.',
        emotion: 'happy'
      },
      {
        id: 'real',
        words: [
          'are you real',
          'is this real',
          'this shop real',
          'this place real',
          'real person',
          'human',
          'robot',
          'a bot',
          'an ai',
          'are you alive',
          'recorded',
          'buy',
          'price',
          'prices',
          'cost',
          'how much',
          'for sale'
        ],
        line: 'I’m a character in this app, and my lines here were written in advance. The shop is made up too, so put your money away.'
      },
      {
        id: 'thanks',
        words: [
          'thanks',
          'thank you',
          'cheers',
          'nice shop',
          'lovely shop',
          'cool shop',
          'great shop',
          'nice place'
        ],
        line: 'My pleasure. Good ears are rare, so bring them back soon.',
        emotion: 'happy'
      },
      {
        id: 'bye',
        words: ['bye', 'goodbye', 'good night', 'goodnight', 'see you', 'have to go', 'got to go'],
        line: 'Good night, then. Give the door a good push. It sticks when it rains.',
        emotion: 'happy'
      }
    ],
    otherwise:
      'My answers here were written in advance, and I don’t have one for that. Ask me to play a record, or how a groove makes a sound.',
    asks: [
      { label: 'Play a record', ask: 'Play a record', icon: 'music' },
      { label: 'Grooves', ask: 'How does a groove make a sound?', icon: 'disc' }
    ]
  },
  effects: {
    turntable: {
      sound: { src: '/assets/environments/record-shop/side-two.mp3', loop: 48, volume: 0.7 },
      light: { kind: 'lamp', color: '#ffb35c', intensity: 0.35, at: [1.72, 1, -0.75], reach: 1.4 }
    },
    neon: {
      sound: { src: '/assets/environments/record-shop/neon.mp3', loop: 8, volume: 0.2 },
      light: { kind: 'lamp', color: '#ff5548', intensity: 22, at: [0, 2.75, -2.9], reach: 7 }
    }
  },
  look: {
    cameraDistance: 2.4,
    portraitCameraDistance: 3,
    cameraTargetDrop: 0.22,
    portraitCameraTargetDrop: 0.12,
    iblIntensity: 0.04,
    rigScale: 0.1
  },
  stage: {
    floor: {
      bounds: [
        [
          // The front wall, past the crates to the radiator and the bins beside it.
          { x: -2.92, z: 2.96 },
          { x: 0.72, z: 2.96 },
          { x: 0.72, z: 2.8 },
          { x: 2.8, z: 2.8 },
          { x: 2.8, z: 0.46 },
          { x: 3.46, z: 0.46 },
          // Round the counter.
          { x: 3.46, z: -0.46 },
          { x: 2.2, z: -0.46 },
          { x: 1.93, z: -0.51 },
          { x: 1.71, z: -0.66 },
          { x: 1.56, z: -0.89 },
          { x: 1.51, z: -1.15 },
          { x: 1.51, z: -2.17 },
          // Along the bins under the window, and those under the wall of sleeves.
          { x: 1.46, z: -2.7 },
          { x: -1.5, z: -2.7 },
          { x: -1.94, z: -2.55 },
          { x: -2.9, z: -1.45 },
          { x: -3.46, z: -1.75 },
          // The sideboard.
          { x: -3.46, z: 0.46 },
          { x: -3.02, z: 0.46 },
          { x: -3.02, z: 1.84 },
          { x: -2.92, z: 2.36 }
        ]
      ],
      objects: [
        // The armchair.
        [
          { x: -2.13, z: -1.36 },
          { x: -1.32, z: -0.79 },
          { x: -1.88, z: 0.01 },
          { x: -2.69, z: -0.56 }
        ]
      ],
      circles: [
        // The side table, the stool, the umbrellas and the cord of the neon sign.
        { x: -1.47, z: -1.2, radius: 0.24 },
        { x: 2.72, z: -0.1, radius: 0.2 },
        { x: -2.12, z: 2.76, radius: 0.13 },
        { x: 0.95, z: -2.55, radius: 0.02 }
      ]
    },
    start: { x: 0, z: 0, yaw: 0 },
    things: [
      {
        id: 'bins',
        label: 'Bins',
        words: ['bins', 'bin', 'records', 'record bins', 'crates', 'crate', 'racks', 'vinyl', 'vinyls', 'window'],
        at: [-0.35, 0.85, -3],
        stand: { x: -0.35, z: -2.2 },
        size: [2.8, 0.6, 0.7],
        line: 'They’re sorted by mood, not by letter. You come in for one thing, and leave with the one beside it.'
      },
      {
        id: 'turntable',
        label: 'Turntable',
        words: ['turntable', 'record player', 'record', 'deck', 'needle', 'platter', 'counter'],
        at: [1.85, 1.05, -1.5],
        stand: { x: 1.15, z: -1.5 },
        size: [0.5, 0.5, 0.6],
        line: 'The needle rides one long groove, all the way from the edge to the middle. There is no button to skip, and I like that about it.',
        use: {
          on: 'Play a record',
          off: 'Stop the music',
          onWords: [
            'play records',
            'play some music',
            'play music',
            'play me some music',
            'play me a record',
            'play a song',
            'play me a song',
            'play something',
            'play me something',
            'play side two',
            'put a record on',
            'put on a record',
            'put some music on',
            'put on some music',
            'turn the music on',
            'turn on the music',
            'turn the record over',
            'flip the record',
            'drop the needle',
            'spin a record',
            'music on'
          ],
          offWords: [
            'stop playing',
            'take the record off',
            'lift the needle',
            'turn the music off',
            'turn off the music',
            'music off'
          ],
          line: 'Side two. It’s slower, and better for the rain.',
          hand: [1.74, 1.02, -1.38]
        }
      },
      {
        id: 'neon',
        label: 'Neon sign',
        words: ['neon sign', 'neon light', 'neon', 'sign', 'light', 'cord'],
        at: [0, 2.8, -3.35],
        stand: { x: 0.95, z: -2.15 },
        size: [1.3, 0.5, 0.3],
        line: 'When that sign is lit, nobody talks until the side is over. It’s the only rule in here.',
        use: {
          on: 'Light the sign',
          off: 'Sign off',
          onWords: ['light up the sign', 'pull the cord', 'sign on', 'neon on', 'lights on'],
          offWords: ['neon off', 'lights off'],
          line: 'There. Now we listen.',
          hand: [0.95, 1.45, -2.55]
        }
      },
      {
        id: 'sleeves',
        label: 'Sleeves',
        words: [
          'sleeves',
          'sleeve',
          'wall of sleeves',
          'covers',
          'cover',
          'album covers',
          'artwork',
          'art',
          'pink sun',
          'story',
          'stories'
        ],
        at: [-2.81, 1.85, -2.59],
        stand: { x: -2.17, z: -1.77 },
        size: [1.2, 1.5, 1.35],
        line: 'Every sleeve on that wall has a story. The pink sun at the top was swapped for an umbrella, on a night like this.'
      },
      {
        id: 'loudspeakers',
        label: 'Loudspeakers',
        words: [
          'loudspeakers',
          'loudspeaker',
          'speakers',
          'speaker',
          'stereo',
          'sound system',
          'sweet spot',
          'where should i sit'
        ],
        at: [-1.83, 0.7, -3.1],
        stand: { x: -0.9, z: -2.25 },
        size: [0.6, 1.2, 0.5],
        line: 'These two want to make a triangle with you. Sit as far from each as they are from each other, and the band stands in between.'
      }
    ],
    seats: [
      {
        id: 'armchair',
        label: 'Armchair',
        words: ['armchair', 'arm chair', 'chair', 'seat', 'listening chair'],
        x: -1.9,
        z: -0.6,
        yaw: (55 * Math.PI) / 180,
        height: 0.47
      }
    ]
  }
}
