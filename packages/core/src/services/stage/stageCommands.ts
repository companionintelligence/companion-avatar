import { inSentence, type Action, type Move, type Stage } from '@ci-avatar/engine/walk'
import type { StageStatus } from './stageService'

/**
 * What a visitor can ask for right now, for anything that draws buttons: the page, a headset and the test page. The
 * same orders can be said or typed, and `say` is how, so a button also teaches the words for it.
 */
export interface StageCommand {
  id: string
  /** On the button, one to three words. */
  label: string
  /** The words that do the same. */
  say: string
  actions: readonly Action[]
}

export interface StageCommands {
  /** Where to be. */
  walk: StageCommand[]
  /** What there is to see here, and to start or stop. */
  show: StageCommand[]
  gestures: StageCommand[]
}

const one = (id: string, label: string, say: string, ...actions: Action[]): StageCommand => ({
  id,
  label,
  say,
  actions
})

/** What takes the visitor as well. */
const together: readonly StageCommand[] = [
  one('five', 'High five', 'Give me a high five', { do: 'hand', way: 'five' }),
  one('hands', 'Shake hands', 'Shake my hand', { do: 'hand', way: 'shake' }),
  one('surprise', 'Surprise me', 'Surprise me', { do: 'surprise' })
]

const gestures: readonly [Move, string, string][] = [
  ['wave', 'Wave', 'Give me a wave'],
  ['dance', 'Dance', 'Dance for me'],
  ['bow', 'Bow', 'Take a bow'],
  ['clap', 'Clap', 'Clap your hands'],
  ['cheer', 'Cheer', 'Cheer for me'],
  ['spin', 'Spin', 'Do a spin'],
  ['salute', 'Salute', 'Give me a salute'],
  ['stretch', 'Stretch', 'Have a stretch'],
  ['shrug', 'Shrug', 'Shrug'],
  ['think', 'Think', 'Have a think'],
  ['pose', 'Pose', 'Strike a pose'],
  ['drink', 'Drink', 'Have a drink'],
  ['phone', 'Phone', 'Make a phone call'],
  ['read', 'Read', 'Read something'],
  ['jump', 'Jump', 'Jump for joy'],
  ['peace', 'Peace sign', 'Make a peace sign'],
  ['guns', 'Finger guns', 'Do finger guns'],
  ['whisper', 'Whisper', 'Tell me a secret'],
  ['wish', 'Make a wish', 'Make a wish'],
  ['gasp', 'Gasp', 'Gasp'],
  ['amaze', 'Mind blown', 'Act like your mind is blown'],
  ['yawn', 'Yawn', 'Do a big yawn'],
  ['squat', 'Squat', 'Do a squat'],
  ['loosen', 'Loosen up', 'Loosen up'],
  ['scan', 'Look far off', 'Look into the distance']
]

export function commandsFor(
  { things, seats }: Pick<Stage, 'things' | 'seats'>,
  {
    seated,
    following,
    away,
    paused,
    placements,
    carrying,
    using
  }: Pick<StageStatus, 'seated' | 'following' | 'away' | 'using'> &
    Partial<Pick<StageStatus, 'paused' | 'carrying' | 'placements'>>
): StageCommands {
  return {
    walk: [
      ...(paused ? [one('resume', 'Keep going', 'Keep going', { do: 'resume' })] : []),
      one('come', 'Come here', 'Come here', { do: 'come' }),
      following
        ? one('stay', 'Stay here', 'Stay there', { do: 'stay' })
        : one('follow', 'Follow me', 'Follow me', { do: 'follow' }),
      ...(seated
        ? [one('stand', 'Stand up', 'Stand up', { do: 'stand' })]
        : seats.length
          ? [one('sit', 'Sit down', 'Have a seat', { do: 'sit' })]
          : []),
      one('explore', 'Look around', 'Have a look around', { do: 'explore' }),
      one('closer', 'Closer', 'Come closer', { do: 'closer' }),
      one('back', 'Step back', 'Step back', { do: 'back' }),
      one('front', 'In front', 'Stand in front of me', { do: 'front' }),
      one('aside', 'Step aside', 'Step aside', { do: 'aside' }),
      one('left', 'To my left', 'Go to my left', { do: 'side', side: 'left' }),
      one('right', 'To my right', 'Go to my right', { do: 'side', side: 'right' }),
      one('turn', 'Turn around', 'Turn around', { do: 'turn', side: 'around' }),
      one('stroll', 'Up and down', 'Walk up and down', { do: 'stroll' }),
      ...(away ? [one('home', 'Go back', 'Go back to your place', { do: 'home' })] : [])
    ],
    show: [
      ...things.flatMap(({ id, label, portable, slot }) => {
        if (carrying && slot) {
          const prop = things.find((t) => t.id === carrying)
          if (
            !prop ||
            things.some(
              (t) => t.portable && t.id !== carrying && (placements?.get(t.id) ?? t.portable.home) === id
            )
          )
            return []
          const say = `Put the ${inSentence(prop.label)} on the ${inSentence(slot.label)}`
          return [
            one('place-' + id, 'On ' + inSentence(slot.label), say, { do: 'fetch', what: carrying, to: id })
          ]
        }
        if (carrying || !portable) return []
        const say = 'Grab the ' + inSentence(label)
        return [one('grab-' + id, 'Grab ' + inSentence(label), say, { do: 'fetch', what: id })]
      }),
      ...(things.length > 1 ? [one('tour', 'Everything', 'Show me everything', { do: 'tour' })] : []),
      ...things.map(({ id, label }) =>
        one('show-' + id, label, `Show me the ${inSentence(label)}`, { do: 'show', what: id })
      ),
      ...things.flatMap(({ id, use }) => {
        if (!use || carrying) return []
        const on = !using.includes(id)
        const words = on ? use.on : use.off
        return [one('use-' + id, words, words, { do: 'use', what: id, on })]
      })
    ],
    gestures: [
      ...together,
      ...gestures.map(([move, label, say]) => one(move, label, say, { do: 'perform', move }))
    ]
  }
}
