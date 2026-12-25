import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { hear, isStop, MOVES, type Action, type Vocabulary } from './commands'

const bay: Vocabulary = {
  name: 'June',
  things: [
    { id: 'tapes', words: ['tape drives', 'tape drive', 'tape bank', 'tapes', 'reels'] },
    { id: 'screen', words: ['green screen', 'terminal', 'left terminal'] },
    { id: 'right', words: ['right terminal'] },
    { id: 'door', words: ['door'] },
    { id: 'bench', words: ['bench'], seat: true },
    { id: 'chair', words: ['chair', 'armchair'], seat: true }
  ],
  repeat: true
}
const only = (action: Action) => ({ actions: [action], question: '' })
const performs = (move: (typeof MOVES)[number]) => only({ do: 'perform', move })

describe('a stop is obeyed however it is worded', () => {
  test.each([
    'Stop',
    'stop.',
    'Stop!',
    'Stop, stop!',
    'stop stop stop',
    'Stop it',
    'Stop now',
    'Stop that.',
    'No, stop!',
    'OK stop',
    'Okay, stop please.',
    'Oh no, stop!',
    // The comma comes after the stop, which refuses nothing.
    'No stop, please!',
    'Oh no stop, please.',
    'No enough, thank you.',
    'June, stop!',
    'June! Stop!',
    'Stop June',
    'Please stop.',
    'Can you stop?',
    'Freeze!',
    'Halt',
    'Enough.',
    "That's enough, thanks.",
    'Cancel',
    'Stop everything.',
    'Stop dancing',
    'Stop right now!',
    'You can stop now.',
    "Stop! Don't move.",
    // What people cry out before it.
    'Haha stop',
    'Oh my God, stop!',
    'God, stop!',
    'Ow stop',
    'Ugh, stop it!',
    'Oops, stop.',
    'lol stop',
    'Woah stop',
    'Wow, stop',
    'Dude, stop!',
    'Seriously, stop it.',
    "For God's sake, stop!",
    'Whoa!',
    'Woah',
    'Whoa there!',
    // At the end of something else.
    'I like it here. Stop!',
    'What is that? Stop!',
    'June my friend, stop!',
    'I told you to stop!',
    'Stop what you are doing',
    'Make it stop!',
    'Stop reading'
  ])('stop: %s', (text) => expect(hear(text, bay)).toEqual(only({ do: 'stop' })))

  test.each([
    'Stay',
    'Stay here.',
    'Stay there',
    'Stay put!',
    'Stay where you are.',
    'Wait here',
    'Wait',
    'Wait!',
    'No wait, please.',
    'Hold on.',
    'Stop walking.',
    'Stop following me.',
    'stop right there',
    "Don't follow me",
    'Do not follow me.',
    'Don’t move!',
    "Please don't move.",
    "Don't come any closer.",
    'Hold still',
    'June, please wait here.',
    'Wait ten seconds',
    'Wait 5 seconds, please.',
    'Hold on for a minute',
    'Give me ten seconds.',
    'Hold your horses!',
    'Would you stop moving around so much?'
  ])('stay: %s', (text) => expect(hear(text, bay)).toEqual(only({ do: 'stay' })))

  test.each([
    'Be quiet.',
    'Stop talking',
    'Shush',
    'Quiet please',
    'Okay, stop talking now.',
    'Stop talking and listen.',
    'Stop talking and listen to me!',
    'Be quiet and listen for a moment',
    'The children are asleep, quiet please',
    'Stop talking so loud'
  ])('quiet: %s', (text) => expect(hear(text, bay)).toEqual(only({ do: 'quiet' })))

  test.each([
    'Stop the tour',
    'Stop this tour!',
    'Cancel the tour',
    'Quit the tour.',
    'End the tour, please.',
    'Can you stop the tour?',
    "Let's end the tour here",
    'I want to stop the tour',
    'No more tour',
    "That's enough of the tour",
    'Stop touring',
    'Stop showing me around',
    'Stop the dance'
  ])('ends what is going on, and starts nothing: %s', (text) =>
    expect(hear(text, bay)).toEqual(only({ do: 'stop' }))
  )

  test.each([
    'No music please',
    'No music in here, please',
    'No tour, please',
    'No the tour',
    'Never mind the tour',
    'Never mind music',
    'No high five, please.',
    'No dance for me, thanks'
  ])('a refusal is not carried out: %s', (text) =>
    expect(hear(text, home)).toEqual({ actions: [], question: text })
  )

  test.each([
    'Stop dance',
    'Stop wave!',
    'Enough dance',
    'Cancel tour',
    'Pause the tour',
    'Stop that dance now'
  ])('and ends what it names: %s', (text) => expect(hear(text, home)).toEqual(only({ do: 'stop' })))

  test('what is wanted instead is done', () => {
    expect(hear('No tour, just follow me', home)).toEqual(only({ do: 'follow' }))
    expect(hear('Never mind the lamp, go to the window', home)).toEqual(only({ do: 'go', to: 'window' }))
    expect(hear('Stop dance and sit down', home).actions).toEqual([{ do: 'stop' }, { do: 'sit' }])
    expect(hear('No stop, sit down', home).actions).toEqual([{ do: 'stop' }, { do: 'sit' }])
  })

  test('what is forbidden on the way does not end a walk together', () => {
    for (const text of [
      "Follow me, but don't touch anything",
      "Follow me, please, and don't leave me.",
      "Come with me. Don't go away.",
      "Follow me. I want to show you something. Don't sit down."
    ])
      expect(hear(text, bay).actions, text).toEqual([{ do: 'follow' }])
    for (const text of ['Follow me. No, wait here.', "Follow me, but don't move."])
      expect(hear(text, bay), text).toEqual(only({ do: 'stay' }))
    // By itself it halts an avatar that goes its own way, and not one that comes along.
    expect(hear("Don't touch anything!", bay)).toEqual(only({ do: 'stay' }))
    expect(hear("Don't touch anything!", { ...bay, following: true })).toEqual(only({ do: 'follow' }))
  })

  test('a stop with another order keeps the order', () => {
    expect(hear('Stop the tour and sit on the bench', bay).actions).toEqual([
      { do: 'stop' },
      { do: 'sit', on: 'bench' }
    ])
    expect(hear('Whoa, slow down!', bay)).toEqual(only({ do: 'pace', pace: 'slower' }))
    expect(hear('Wait, slow down!', bay).actions).toEqual([{ do: 'stay' }, { do: 'pace', pace: 'slower' }])
    expect(hear('Follow me but slow down', bay).actions).toEqual([
      { do: 'follow' },
      { do: 'pace', pace: 'slower' }
    ])
    expect(hear('Come here, quick question', bay)).toEqual({
      actions: [{ do: 'come' }],
      question: 'quick question'
    })
  })

  test('a stop with a question keeps the question', () => {
    expect(hear('Stop. What was that noise?', bay)).toEqual({
      actions: [{ do: 'stop' }],
      question: 'What was that noise?'
    })
    expect(hear('Wait, what does that mean?', bay)).toEqual({
      actions: [{ do: 'stay' }],
      question: 'what does that mean?'
    })
    expect(hear("No stop, you're hurting me.", bay)).toEqual({
      actions: [{ do: 'stop' }],
      question: "you're hurting me."
    })
    // One before it is still open, unless it is taken back.
    for (const text of ["What time is it? Don't move.", "What time is it? Don't go away, please."])
      expect(hear(text, bay), text).toEqual({ actions: [{ do: 'stay' }], question: 'What time is it?' })
    expect(hear('What time is it? Never mind, stop.', bay)).toEqual(only({ do: 'stop' }))
    expect(hear('What was her name? Wait. Joy. No, Hope.', bay)).toEqual({
      actions: [{ do: 'stay' }],
      question: 'What was her name? Joy. No, Hope.'
    })
  })

  test.each([
    'Stop by the shop tomorrow.',
    'Stop the music',
    'Stop, no, never mind.',
    'Wait until tomorrow.',
    'Hold on to that thought.',
    'Enough about me.',
    'Freeze the leftovers for later.',
    'Tell me to stop walking.',
    'How do I stop a nosebleed?',
    'Where does the bus stop?',
    'Cancel my appointment.',
    'Stay hungry, stay foolish.',
    'Whoa, that’s cool!',
    'Whoa, nice place.',
    'Haha that was funny',
    'Oh my God, this is beautiful',
    'Seriously, dance is an art',
    'Wow, dance music!',
    'The sign said: stop!',
    'Stop the tour of Paris',
    'Cancel the tour bus',
    'I can’t stop laughing',
    'Never stop',
    'Stop and smell the roses',
    'Sit down… no, cancel that.'
  ])('not a stop: %s', (text) => expect(hear(text, bay)).toEqual({ actions: [], question: text }))
})

describe('orders to walk', () => {
  test.each<[string, Action]>([
    ['Walk with me!', { do: 'follow' }],
    ['Follow me', { do: 'follow' }],
    ['Okay, follow me.', { do: 'follow' }],
    ['Will you follow me?', { do: 'follow' }],
    ['Please can you follow me', { do: 'follow' }],
    ['Hello June, follow me.', { do: 'follow' }],
    ['Follow me, June.', { do: 'follow' }],
    ['Keep following me', { do: 'follow' }],
    ['Come along', { do: 'follow' }],
    ['Follow me instead.', { do: 'follow' }],
    ['Come here, please.', { do: 'come' }],
    ['Come here', { do: 'come' }],
    ['come over here please', { do: 'come' }],
    ['Come over', { do: 'come' }],
    ['Walk to me', { do: 'come' }],
    ['Come back here', { do: 'come' }],
    ['Come closer', { do: 'closer' }],
    ['Come a little closer, please.', { do: 'closer' }],
    ['Closer.', { do: 'closer' }],
    ['Step back', { do: 'back' }],
    ['Step back a bit', { do: 'back' }],
    ['Back up a little', { do: 'back' }],
    ['Move away from me', { do: 'back' }],
    ['Give me some space.', { do: 'back' }],
    ["You're too close", { do: 'back' }],
    ['Walk to my left.', { do: 'side', side: 'left' }],
    ['Walk right.', { do: 'side', side: 'right' }],
    ['Go left', { do: 'side', side: 'left' }],
    ['Stand on my right side', { do: 'side', side: 'right' }],
    ['Move to your left', { do: 'side', side: 'right' }],
    ['Turn around', { do: 'turn', side: 'around' }],
    ['Turn left.', { do: 'turn', side: 'left' }],
    ['Face me', { do: 'face' }],
    ['Look at me', { do: 'face' }],
    ['Turn back to me', { do: 'face' }],
    ['Go back', { do: 'home' }],
    ['Go back to your place', { do: 'home' }],
    ['Go over there', { do: 'there' }],
    ['Stand there', { do: 'there' }],
    ["Walk where I'm pointing", { do: 'there' }],
    ['June, please walk around.', { do: 'explore' }],
    ["Let's go for a walk", { do: 'explore' }],
    ['Explore the room', { do: 'explore' }],
    ['Walk faster', { do: 'pace', pace: 'faster' }],
    ['Slow down', { do: 'pace', pace: 'slower' }],
    ['a bit slower please', { do: 'pace', pace: 'slower' }],
    ['Walk normally', { do: 'pace', pace: 'normal' }],
    ['Make yourself smaller', { do: 'size', size: 'smaller' }],
    ['A little bigger', { do: 'size', size: 'bigger' }],
    ['Life size', { do: 'size', size: 'life' }],
    ['Sit down', { do: 'sit' }],
    ['Have a seat', { do: 'sit' }],
    ['Would you sit down, please?', { do: 'sit' }],
    ['Sit on the bench', { do: 'sit', on: 'bench' }],
    ['Sit across from me', { do: 'sit', across: true }],
    ['Sit on the sofa facing me', { do: 'sit', across: true }],
    ['Take the seat opposite me', { do: 'sit', across: true }],
    ['Pull up a chair right across from me', { do: 'sit', across: true }],
    ['Grab a chair and sit opposite me', { do: 'sit', across: true }],
    ['Sit down, directly in front of me', { do: 'sit', across: true }],
    ['Sit across the table from me', { do: 'sit', across: true }],
    ['Sit where I can see you', { do: 'sit', across: true }],
    ['Sit on the bench opposite me', { do: 'sit', on: 'bench', across: true }],
    ['Take a seat in the armchair.', { do: 'sit', on: 'chair' }],
    ['Stand up', { do: 'stand' }],
    ['Get up, please', { do: 'stand' }],
    ['What can I say?', { do: 'help' }],
    ['What can we do here?', { do: 'help' }],
    ['What can you show me?', { do: 'help' }],
    ['Help', { do: 'help' }]
  ])('%s', (text, action) => expect(hear(text, bay)).toEqual(only(action)))
})

describe('how far', () => {
  test.each<[string, Action]>([
    ['Take three steps back', { do: 'back', metres: 1.95 }],
    ['Take a step back.', { do: 'back', metres: 0.65 }],
    ['Step back two steps, please', { do: 'back', metres: 1.3 }],
    ['June, walk 2 metres back', { do: 'back', metres: 2 }],
    ['Back up a few steps', { do: 'back', metres: 1.95 }],
    ['Take two steps forward', { do: 'ahead', metres: 1.3 }],
    ['walk forward two meters', { do: 'ahead', metres: 2 }],
    ['Move 1.5 m ahead', { do: 'ahead', metres: 1.5 }],
    ['Take one small step to the left', { do: 'side', side: 'left', metres: 0.33 }],
    ['Take two big steps to my right', { do: 'side', side: 'right', metres: 1.95 }],
    // Facing the visitor, its own left is their right.
    ['Move three feet to your left', { do: 'side', side: 'right', metres: 0.92 }],
    ['Can you come two steps closer?', { do: 'closer', metres: 1.3 }],
    ['Take a couple of steps towards me', { do: 'closer', metres: 1.3 }],
    ['half a metre closer', { do: 'closer', metres: 0.5 }],
    ['Take 20 steps back', { do: 'back', metres: 8 }],
    ['Take twelve steps back', { do: 'back', metres: 7.8 }],
    ['Take another step back', { do: 'back', metres: 0.65 }],
    ['Move back about a metre', { do: 'back', metres: 1 }],
    // The complaint asks for the same step.
    ['Take a step back. That’s too close.', { do: 'back', metres: 0.65 }],
    ['Go backwards', { do: 'back' }],
    ['Walk forward', { do: 'ahead' }],
    ['go straight ahead', { do: 'ahead' }],
    ['step forward, please', { do: 'ahead' }]
  ])('%s', (text, action) => expect(hear(text, bay)).toEqual(only(action)))

  test.each([
    'Go ahead',
    'Go ahead, I am listening',
    'Take a step back and think about the problem',
    'Two steps forward, one step back, as they say',
    'With this job it is one step forward, two steps back',
    'I feel stuck. One step forward, two steps back.',
    'I walk two miles to work',
    'It is ten feet tall',
    'What is one giant leap?'
  ])('conversation: %s', (text) => expect(hear(text, bay)).toEqual({ actions: [], question: text }))

  test('a distance and then a question', () => {
    expect(hear('Take two steps back. What is that noise?', bay)).toEqual({
      actions: [{ do: 'back', metres: 1.3 }],
      question: 'What is that noise?'
    })
  })
})

describe('things in the scene', () => {
  test.each<[string, Action]>([
    ['Go to the tape drives', { do: 'go', to: 'tapes' }],
    ['Walk over to the tape bank, please.', { do: 'go', to: 'tapes' }],
    ['Go and stand by the door', { do: 'go', to: 'door' }],
    ['June, stand next to the terminal', { do: 'go', to: 'screen' }],
    ['Come to the right terminal', { do: 'go', to: 'right' }],
    ['Go to the bench', { do: 'go', to: 'bench' }],
    ['Show me the tape drives', { do: 'show', what: 'tapes' }],
    ['Take me to the green screen.', { do: 'show', what: 'screen' }],
    ['Can we see the tapes?', { do: 'show', what: 'tapes' }],
    ['Go to the tape drives and tell me about them.', { do: 'show', what: 'tapes' }],
    ['Look at the door', { do: 'look', at: 'door' }],
    ['Point at the reels', { do: 'point', at: 'tapes' }],
    ['Can you point to the left terminal?', { do: 'point', at: 'screen' }]
  ])('%s', (text, action) => expect(hear(text, bay)).toEqual(only(action)))

  test.each(['What are the tape drives for?', 'Tell me about the green screen.', 'What is that terminal?'])(
    'a question about a thing is also shown: %s',
    (text) => {
      const heard = hear(text, bay)
      expect(heard.actions).toHaveLength(1)
      expect(heard.actions[0]).toMatchObject({ do: 'show', ask: true })
      expect(heard.question).toBe(text)
    }
  )

  test.each([
    'Go to the doctor.',
    'Show me how to cook pasta.',
    'Look at this poem I wrote.',
    'What is the capital of France?',
    'Tell me about the Moon.',
    'Go to the door store on Fifth Street and buy a hinge.',
    'Show me the money.',
    'Sit on the committee?',
    'Point out the flaws in my plan.',
    'What is the door policy at your venue, and who set it?'
  ])('nothing here by that name: %s', (text) =>
    expect(hear(text, bay)).toEqual({ actions: [], question: text })
  )

  test('a scene without things has no places to go', () =>
    expect(hear('Go to the tape drives')).toEqual({ actions: [], question: 'Go to the tape drives' }))
})

describe('gestures', () => {
  test.each<[string, (typeof MOVES)[number]]>([
    ['Wave', 'wave'],
    ['Wave at me!', 'wave'],
    ['Can you wave hello?', 'wave'],
    ['Take a bow', 'bow'],
    ['Bow to the queen!', 'bow'],
    ['Nod your head', 'nod'],
    ['Shake your head', 'shake'],
    ['Dance!', 'dance'],
    ['Can you dance for me?', 'dance'],
    ["Let's dance", 'dance'],
    ['Show me your dance moves', 'dance'],
    ['Do a little dance', 'dance'],
    ['Do another dance', 'dance'],
    ['Do a different dance', 'dance'],
    ['Clap your hands', 'clap'],
    ['Celebrate!', 'cheer'],
    ['Shrug', 'shrug'],
    ['Strike a thinking pose', 'think'],
    ['Salute', 'salute'],
    ['Have a stretch', 'stretch'],
    ['Give us a twirl', 'spin'],
    ['Strike a pose', 'pose'],
    ['Pose for a photo', 'pose'],
    ['Have a drink', 'drink'],
    ['Answer the phone', 'phone'],
    ['Check your phone', 'text'],
    ['Read the paper', 'read'],
    ['Knock on the door', 'knock'],
    ['Do a squat', 'squat'],
    ['Can you do some squats?', 'squat'],
    ['Jump!', 'jump'],
    ['Jump up and down', 'jump'],
    ['Do a little hop', 'jump'],
    ['Gasp', 'gasp'],
    ['Tell me a secret', 'whisper'],
    ['Whisper something to me', 'whisper'],
    ['Whisper in my ear', 'whisper'],
    ['Make a wish', 'wish'],
    ['Put your palms together', 'wish'],
    ['Do a big yawn', 'yawn'],
    ['Give me finger guns', 'guns'],
    ['Make a peace sign', 'peace'],
    ['Do the victory sign', 'peace'],
    ['Shake it off', 'loosen'],
    ['Loosen up', 'loosen'],
    ['Scan the horizon', 'scan'],
    ['Look into the distance', 'scan'],
    ['Shade your eyes', 'scan'],
    ['Act like your mind is blown', 'amaze'],
    ['Do the mind-blown gesture', 'amaze']
  ])('%s', (text, move) => expect(hear(text, bay)).toEqual(performs(move)))

  test('every gesture can be asked for by its own name or a plain phrase', () => {
    const plain: Partial<Record<(typeof MOVES)[number], string>> = {
      shake: 'shake your head',
      think: 'look thoughtful',
      phone: 'answer the phone',
      text: 'check your phone',
      read: 'read the paper',
      wish: 'make a wish',
      guns: 'finger guns',
      peace: 'peace sign',
      loosen: 'loosen up',
      scan: 'scan the horizon',
      amaze: 'blow your mind'
    }
    for (const move of MOVES) expect(hear(plain[move] ?? move, bay)).toEqual(performs(move))
  })

  test('again repeats only when there is something to repeat', () => {
    expect(hear('Do that again', bay)).toEqual(only({ do: 'again' }))
    expect(hear('Do that again', { ...bay, repeat: false }).actions).toEqual([])
  })

  test.each([
    'Wave functions confuse me.',
    'Dance is my favourite hobby.',
    'Bow ties are cool.',
    'Clap skates are fast.',
    'Think about it.',
    'Pose a question to the class.',
    'Drink driving is dangerous.',
    'Spin the bottle is a party game.',
    'Read the paper I sent you and summarise it.',
    'Salute to all the nurses out there',
    'Stretch goals are useful.',
    'Do squats help with back pain?',
    'Squat racks are expensive.',
    'Jump to the last chapter.',
    'Jump leads are in the boot of the car.',
    'Tell me a secret about ancient Rome.',
    'Share something with me.',
    'Whisper is a speech model.',
    'Pray for my mother, she is in hospital.',
    'Make a wish list for my birthday.',
    'Yawning is contagious.',
    'Yawn, this is boring.',
    'Peace signs were everywhere in 1968.',
    'Shake It Off is a great song.',
    'Loosen up, it was only a joke.',
    'Warm up the soup.',
    'Look out!',
    'Look into the matter for me.',
    'My mind is blown.',
    'Mind blown!',
    'Amaze me.'
  ])('conversation: %s', (text) => expect(hear(text, bay)).toEqual({ actions: [], question: text }))

  test('a look is asked for in the same words as before, with the body left to the avatar', () => {
    expect(hear('Look surprised', bay)).toEqual(only({ do: 'feel', feeling: 'surprised' }))
    expect(hear('Pull a sleepy face', bay)).toEqual(only({ do: 'feel', feeling: 'sleepy' }))
  })
})

describe('orders and questions together', () => {
  test('orders run in the order they were given', () => {
    expect(hear('Come here and wave.', bay)).toEqual({
      actions: [{ do: 'come' }, { do: 'perform', move: 'wave' }],
      question: ''
    })
    expect(hear('Walk to the door and back.', bay).actions).toEqual([
      { do: 'go', to: 'door' },
      { do: 'come' }
    ])
    const six = hear('Sit down, stand up, turn around, wave, nod and jump', bay)
    expect(six.actions).toHaveLength(6)
    expect(six.question).toBe('')
    expect(hear('Go to the door, turn around, then take a bow.', bay)).toEqual({
      actions: [
        { do: 'go', to: 'door' },
        { do: 'turn', side: 'around' },
        { do: 'perform', move: 'bow' }
      ],
      question: ''
    })
  })

  test.each<[string, Action, string]>([
    [
      'June, follow me and tell me why the moon follows us.',
      { do: 'follow' },
      'tell me why the moon follows us.'
    ],
    [
      'Walk right. What does the $60 service cover?',
      { do: 'side', side: 'right' },
      'What does the $60 service cover?'
    ],
    ['Come here, I want to ask you something.', { do: 'come' }, 'I want to ask you something.'],
    ['Come here June what is your job', { do: 'come' }, 'what is your job'],
    [
      'Walk with me. Instead of pasta, what can I cook?',
      { do: 'follow' },
      'Instead of pasta, what can I cook?'
    ],
    ['Can you dance? What music do you like?', { do: 'perform', move: 'dance' }, 'What music do you like?'],
    ["Come here, don't be shy.", { do: 'come' }, "don't be shy."],
    [
      'Show me the tape drives and explain how they work.',
      { do: 'show', what: 'tapes' },
      'explain how they work.'
    ]
  ])('%s', (text, action, question) => expect(hear(text, bay)).toEqual({ actions: [action], question }))

  test('an order at the end is obeyed and the rest is answered', () => {
    expect(hear('I like it here. Can you sit down?', bay)).toEqual({
      actions: [{ do: 'sit' }],
      question: 'I like it here.'
    })
    expect(hear('Thanks! Come here.', bay)).toEqual({ actions: [{ do: 'come' }], question: 'Thanks!' })
  })

  test.each([
    'Never follow me.',
    'Why does the moon follow me?',
    'Follow me on social media.',
    'Walk right through the door.',
    'Explore the market.',
    'Maya, follow me.',
    'The sign says “walk left”.',
    'The sign says two things. Walk left.',
    'Follow me? No thanks.',
    "Follow me. No, don't.",
    "Walk around and actually, please don't.",
    'Follow me and tell me about the Moon. Sorry, scratch that.',
    'Walk left, never mind.',
    'Explore? What does that mean?',
    "Walk right? That's what the sign says.",
    "Take a walk, that's my advice for a headache.",
    'Come on, tell me a joke.',
    'Come up with a name for my cat.',
    'Go right ahead.',
    'Turn left at the lights and you will see it.',
    'Sit-ups are hard.',
    'Back up my files.',
    'Look around the internet for me.',
    'What does it mean to follow someone?',
    'I will follow you.',
    'Walk me through it.',
    'Can you help me with my homework?',
    'What can I do about a leaking tap?',
    'What can you show me about whales?',
    'Help me write a letter.',
    'Stand up comedy is hard.'
  ])('leave in conversation: %s', (text) => expect(hear(text, bay)).toEqual({ actions: [], question: text }))
})

describe('more ways to ask', () => {
  test.each<[string, Action]>([
    ['Come here if you can.', { do: 'come' }],
    ['Would you be so kind as to come here?', { do: 'come' }],
    ['Do you think you could sit down for a bit?', { do: 'sit' }],
    ['Would you mind sitting down?', { do: 'sit' }],
    ['Is there any chance you could wave?', { do: 'perform', move: 'wave' }],
    ['I was wondering if you could turn around.', { do: 'turn', side: 'around' }],
    ["Why don't you have a seat?", { do: 'sit' }],
    ['How about you sit down?', { do: 'sit' }],
    ['Feel free to sit down.', { do: 'sit' }],
    ['You could sit down if you like.', { do: 'sit' }],
    ["I'd love to see you dance.", { do: 'perform', move: 'dance' }],
    ["Let's see you spin.", { do: 'perform', move: 'spin' }],
    ['Shall we dance?', { do: 'perform', move: 'dance' }],
    ["Let's go for a walk.", { do: 'explore' }],
    ['Come and stand next to me, would you?', { do: 'come' }],
    ['Come over to where I am.', { do: 'come' }],
    ['Can you please go and stand by the door?', { do: 'go', to: 'door' }],
    ["Let's meet at the door.", { do: 'go', to: 'door' }],
    ['Dance for me. That was great!', { do: 'perform', move: 'dance' }],
    ["When you're done, come back.", { do: 'come' }],
    ["Come here, please, June, when you're ready.", { do: 'come' }]
  ])('%s', (text, action) => expect(hear(text, bay)).toEqual(only(action)))

  test.each([
    'Come again?',
    'Let me see you again tomorrow.',
    'Run away with me.',
    'Go away for the weekend.',
    'Go on a diet.',
    'Hold it against me.',
    'Smile less.',
    'You look happy.',
    'Next question.',
    'Do a backflip.',
    'Give me a hug.',
    'Carry on without me.',
    'Stand by me is a great song.',
    'Can I get by without eggs?',
    'What if I follow you?',
    'How about pasta for dinner?',
    'Let us know when you are ready to talk about bread.'
  ])('conversation: %s', (text) => expect(hear(text, bay)).toEqual({ actions: [], question: text }))
})

describe('a change of mind', () => {
  test.each<[string, Action]>([
    ['Go left, no, go right.', { do: 'side', side: 'right' }],
    ['Go left. No, right!', { do: 'side', side: 'right' }],
    ['Go to the door. No, the terminal.', { do: 'go', to: 'screen' }],
    ['Go to the door, sorry, to the terminal.', { do: 'go', to: 'screen' }],
    ['Come here, no wait, go to the door.', { do: 'go', to: 'door' }],
    ['Come here... actually, stay there.', { do: 'stay' }],
    ['Follow me, no, stop.', { do: 'stop' }],
    // A stop is obeyed wherever it comes.
    ['Come here. Cancel that.', { do: 'stop' }],
    ['Walk around, do not move.', { do: 'stay' }],
    ['Walk right, on second thought, hold on.', { do: 'stay' }]
  ])('%s', (text, action) => expect(hear(text, bay)).toEqual(only(action)))

  test('puts the last order right a moment later', () => {
    const after = (recent: Action, text: string) => hear(text, { ...bay, recent }).actions
    expect(after({ do: 'go', to: 'door' }, 'No, the terminal.')).toEqual([{ do: 'go', to: 'screen' }])
    expect(after({ do: 'show', what: 'tapes' }, 'And the green screen?')).toEqual([
      { do: 'show', what: 'screen' }
    ])
    expect(after({ do: 'side', side: 'left' }, 'No, the other way.')).toEqual([{ do: 'side', side: 'right' }])
    expect(after({ do: 'side', side: 'left' }, 'Right.')).toEqual([{ do: 'side', side: 'right' }])
    expect(after({ do: 'back' }, 'Wrong way!')).toEqual([{ do: 'closer' }])
    // Left and right of the same order, not a walk to that side. It has turned by then, so left is twice as far.
    expect(after({ do: 'turn', side: 'right' }, 'No, left.')).toEqual([{ do: 'turn', side: 'around' }])
    for (const text of ['No, left.', 'The other way!'])
      expect(after({ do: 'turn', side: 'right', degrees: 45 }, text), text).toEqual([
        { do: 'turn', side: 'left', degrees: 90 }
      ])
    expect(after({ do: 'glance', way: 'left' }, 'No, right.')).toEqual([{ do: 'glance', way: 'right' }])
    expect(after({ do: 'raise', hand: 'right' }, 'No, left.')).toEqual([{ do: 'raise', hand: 'left' }])
    // It faces the visitor, whose left is its right.
    for (const text of ['No, my left.', 'My left!'])
      expect(after({ do: 'glance', way: 'left' }, text), text).toEqual([{ do: 'glance', way: 'right' }])
    // Nothing to put right, so these are only words.
    for (const text of ['Right.', 'No, the other way.', 'No, the terminal.'])
      expect(hear(text, bay).actions, text).toEqual([])
    expect(after({ do: 'go', to: 'door' }, 'And the weather?')).toEqual([])
  })

  test('"the other one" is the other side, or the other of two', () => {
    const seats = bay.things!.filter(({ seat }) => seat)
    const after = (recent: Action, it: string | undefined, text: string, more: Vocabulary['things'] = []) =>
      hear(text, { ...bay, things: [...seats, ...more], recent, it }).actions
    for (const text of [
      'No, the other one.',
      'The other one, please',
      'I meant the other one',
      'No, the other chair'
    ]) {
      // Which seat it took is known, even when nobody named one.
      expect(after({ do: 'sit' }, 'chair', text), text).toEqual([{ do: 'sit', on: 'bench' }])
      expect(after({ do: 'go', to: 'chair' }, 'chair', text), text).toEqual([{ do: 'go', to: 'bench' }])
    }
    expect(after({ do: 'sit' }, 'bench', 'Sit on the other one')).toEqual([{ do: 'sit', on: 'chair' }])
    expect(hear('Go to the bench. No, the other one.', bay)).toEqual(only({ do: 'go', to: 'chair' }))
    expect(after({ do: 'side', side: 'left' }, undefined, 'No, the other one')).toEqual([
      { do: 'side', side: 'right' }
    ])
    expect(after({ do: 'raise', hand: 'left' }, undefined, 'No, the other hand')).toEqual([
      { do: 'raise', hand: 'right' }
    ])
    // One of two banks of tape drives, which the scene calls the other. A stool makes a third seat.
    const banks = [
      { id: 'bank', words: ['tape drives'] },
      { id: 'spare', words: ['second bank', 'other tape drives'] }
    ]
    const show = (what: string): Action => ({ do: 'show', what })
    expect(after(show('bank'), 'bank', 'No, the other one', banks)).toEqual([show('spare')])
    expect(after(show('spare'), 'spare', 'No, the other one', banks)).toEqual([show('bank')])
    const stool = [{ id: 'stool', words: ['stool'], seat: true }]
    for (const text of ['No, the other one', 'No, the other chair', 'The other chair, please'])
      expect(after({ do: 'sit', on: 'chair' }, 'chair', text, stool), text).toEqual([])
  })

  test.each([
    'No, the other one',
    // There is only this one.
    'The other door',
    'No, the other door, please',
    'Go to the other door',
    'The other terminal we had was louder.',
    'The other day I went out',
    'One or the other',
    'On the other hand, I like it'
  ])('where nothing says which other, it is talk: %s', (text) =>
    expect(hear(text, { ...bay, recent: { do: 'show', what: 'door' }, it: 'door' })).toEqual({
      actions: [],
      question: text
    })
  )

  test('what is refused is not done, and what is wanted instead is', () => {
    const stay: Action = { do: 'stay' }
    for (const text of [
      'Don’t go to the door',
      'June, please don’t go to the door!',
      'Don’t sit on the bench, please.',
      'Don’t sit across from me',
      'Don’t walk in front of me.',
      'Do not touch the terminal yet',
      'Don’t turn left',
      // Both of them are refused.
      'Don’t go to the door and sit on the bench'
    ])
      expect(hear(text, bay), text).toEqual(only(stay))
    for (const [text, action] of [
      ['Don’t go to the door, go to the terminal', { do: 'go', to: 'screen' }],
      ['Don’t go to the door. Go to the terminal.', { do: 'go', to: 'screen' }],
      ['No, don’t sit on the bench, sit on the chair instead', { do: 'sit', on: 'chair' }],
      ['Don’t go left, go right', { do: 'side', side: 'right' }],
      ['Don’t stand by the door, come here!', { do: 'come' }]
    ] as const)
      expect(hear(text, bay), text).toEqual({ actions: [stay, action], question: '' })
    expect(hear('Don’t touch the terminal, it’s hot', bay)).toEqual({ actions: [stay], question: 'it’s hot' })
    // On a walk together that goes on.
    expect(hear('Don’t go to the door', { ...bay, following: true })).toEqual(only({ do: 'follow' }))
    for (const text of ['Don’t run!', 'Don’t run, walk.'])
      expect(hear(text, bay), text).toEqual(only({ do: 'pace', pace: 'slower' }))
  })

  test('what was not meant is not talked about', () => {
    for (const [text, action] of [
      ['Go to the door, not the terminal', { do: 'go', to: 'door' }],
      ['Go to the door instead of the terminal.', { do: 'go', to: 'door' }],
      ['Sit on the chair and not on the bench', { do: 'sit', on: 'chair' }],
      ['Go left, not right!', { do: 'side', side: 'left' }],
      ['Come here, not there', { do: 'come' }]
    ] as const)
      expect(hear(text, bay), text).toEqual(only(action))
    expect(hear('Go to the door, not the terminal, and wave', bay).actions).toEqual([
      { do: 'go', to: 'door' },
      { do: 'perform', move: 'wave' }
    ])
    for (const text of ['The chair, not the bench!', 'Not the bench, the chair!'])
      expect(hear(text, { ...bay, recent: { do: 'sit', on: 'bench' } }), text).toEqual(
        only({ do: 'sit', on: 'chair' })
      )
  })

  test.each([
    'Don’t stop the music',
    'Don’t stop dancing!',
    'Don’t forget your keys',
    'Don’t worry about it',
    'Don’t get me wrong, dance is great',
    'Don’t cry over spilt milk',
    'Don’t go to the door without me',
    'Don’t drink and drive, sit in the back',
    'I told her, don’t go to the door',
    'The chair, not the bench',
    'It’s the journey, not the destination'
  ])('and nothing is refused in: %s', (text) =>
    expect(hear(text, bay)).toEqual({ actions: [], question: text })
  )

  test('takes back nothing when only a word like it is said', () => {
    expect(hear('Come here, no worries.', bay).actions).toEqual([{ do: 'come' }])
    expect(hear('Sit down. No problem if not.', bay).actions).toEqual([{ do: 'sit' }])
    expect(hear('Go to the door. Don’t come back!', bay).actions).toEqual([{ do: 'go', to: 'door' }])
  })
})

describe('how, how often and when', () => {
  test.each<[string, Action[]]>([
    ['Run to the door!', [{ do: 'go', to: 'door', how: 'quickly' }]],
    ['Run to me!', [{ do: 'come', how: 'quickly' }]],
    ['Go to the door as fast as you can.', [{ do: 'go', to: 'door', how: 'quickly' }]],
    ['Slowly walk to the door.', [{ do: 'go', to: 'door', how: 'slowly' }]],
    ['Tiptoe to the door.', [{ do: 'go', to: 'door', how: 'slowly' }]],
    ['Follow me slowly.', [{ do: 'follow', how: 'slowly' }]],
    ['Run!', [{ do: 'pace', pace: 'faster' }]],
    ['Jump twice.', Array(2).fill({ do: 'perform', move: 'jump' })],
    ['Spin around three times.', Array(3).fill({ do: 'perform', move: 'spin' })],
    ['Turn around twice.', Array(2).fill({ do: 'perform', move: 'spin' })],
    ['Turn around once.', [{ do: 'turn', side: 'around' }]],
    ['Come here in a minute.', [{ do: 'wait', seconds: 60 }, { do: 'come' }]],
    [
      'Wait ten seconds, then dance.',
      [
        { do: 'wait', seconds: 10 },
        { do: 'perform', move: 'dance' }
      ]
    ],
    ['Wait there for a moment and then come back.', [{ do: 'wait', seconds: 3 }, { do: 'come' }]],
    // Where it ends is part of the order.
    ['Go to the door and stop.', [{ do: 'go', to: 'door' }, { do: 'stop' }]],
    ['Sit down, but don’t move.', [{ do: 'sit' }, { do: 'stay' }]],
    ['Strike a pose. Don’t move!', [{ do: 'perform', move: 'pose' }, { do: 'stay' }]],
    ['Come back! Don’t go!', [{ do: 'come' }, { do: 'stay' }]],
    ['Dance and don’t stop!', [{ do: 'perform', move: 'dance' }]],
    // With nothing to do afterwards it is a stop.
    ['Wait a minute.', [{ do: 'stay' }]]
  ])('%s', (text, actions) => expect(hear(text, bay)).toEqual({ actions, question: '' }))

  test('one gesture is never asked for a hundred times', () => {
    expect(hear('Jump 100 times.', bay).actions).toHaveLength(5)
  })
})

describe('where to be', () => {
  test.each<[string, Action]>([
    ['Stand behind me.', { do: 'behind' }],
    ['Go behind the green screen.', { do: 'go', to: 'screen', behind: true }],
    ['Stand between the door and the terminal.', { do: 'go', to: 'door', and: 'screen' }],
    ['Walk up and down.', { do: 'stroll' }],
    ['Pace back and forth.', { do: 'stroll' }],
    ['Come round this side.', { do: 'come' }],
    ['Come look at this.', { do: 'come' }],
    ['Go to the big old door.', { do: 'go', to: 'door' }],
    ['A bit more to the left.', { do: 'side', side: 'left', metres: 0.65 }],
    ['Back a bit.', { do: 'back', metres: 0.65 }],
    ['Turn 90 degrees to the left.', { do: 'turn', side: 'left', degrees: 90 }],
    ['Turn left a little.', { do: 'turn', side: 'left', degrees: 45 }],
    ['Turn 180 degrees.', { do: 'turn', side: 'around' }],
    ['Turn 360 degrees.', { do: 'perform', move: 'spin' }],
    ['Sit by the door.', { do: 'sit', by: 'door' }],
    ['Sit in the armchair by the door.', { do: 'sit', on: 'chair' }],
    ['Get up from the chair.', { do: 'stand' }]
  ])('%s', (text, action) => expect(hear(text, bay)).toEqual(only(action)))
})

describe('head, arms and hands', () => {
  test.each<[string, Action]>([
    ['Look both ways.', { do: 'glance', way: 'left' }],
    ['Turn your head to my left.', { do: 'glance', way: 'right' }],
    ['Point at me.', { do: 'glance', way: 'me', arm: true }],
    ['Point up.', { do: 'glance', way: 'up', arm: true }],
    ['Point over there.', { do: 'glance', way: 'there', arm: true }],
    ['Give me a high five!', { do: 'hand', way: 'five' }],
    ['High five', { do: 'hand', way: 'five' }],
    ['Shake my hand.', { do: 'hand', way: 'shake' }],
    ["Let's shake hands.", { do: 'hand', way: 'shake' }],
    ['Raise your hand.', { do: 'raise', hand: 'right' }],
    ['Raise your left arm.', { do: 'raise', hand: 'left' }],
    ['Put your hands up!', { do: 'raise', hand: 'both' }],
    ['Reach for the sky.', { do: 'raise', hand: 'both' }],
    ['Smell the reels.', { do: 'touch', what: 'tapes' }],
    ['Bring me the reels.', { do: 'fetch', what: 'tapes' }],
    ['Pick up the tapes.', { do: 'fetch', what: 'tapes' }],
    ['Surprise me!', { do: 'surprise' }],
    ['Do something funny.', { do: 'surprise' }],
    ['Cheer up!', { do: 'feel', feeling: 'happy' }],
    ["Don't be sad.", { do: 'feel', feeling: 'happy' }]
  ])('%s', (text, action) => expect(hear(text, bay).actions[0]).toEqual(action))

  test('a wave is a wave even where something is called the wave', () => {
    const scope = { things: [{ id: 'screen', words: ['green screen', 'wave'] }] }
    for (const text of ['Give me a wave', 'Show me a little wave', 'Do another wave', 'Wave'])
      expect(hear(text, scope), text).toEqual(performs('wave'))
    expect(hear('Show me the wave', scope)).toEqual(only({ do: 'show', what: 'screen' }))
  })

  test('a greeting to give is waved and said', () => {
    expect(hear('Say hello to everyone.', bay)).toEqual({
      actions: [{ do: 'perform', move: 'wave' }],
      question: 'Say hello to everyone.'
    })
    expect(hear('Say hello and wave.', bay)).toEqual({
      actions: [{ do: 'perform', move: 'wave' }],
      question: 'Say hello'
    })
  })

  test('a story can be told on the move', () => {
    expect(hear('Tell me a story while you walk around.', bay)).toEqual({
      actions: [{ do: 'explore' }],
      question: 'Tell me a story'
    })
    expect(hear('Sit down and tell me a story.', bay)).toEqual({
      actions: [{ do: 'sit' }],
      question: 'tell me a story.'
    })
    expect(hear('Tell me how to walk around the world.', bay).actions).toEqual([])
  })
})

describe('what the visitor points at', () => {
  const pointing = { ...bay, that: 'screen' }
  test.each<[string, Action]>([
    // Told in the thing's own words, so nothing is left for a reply engine that cannot see the hand.
    ['What is that?', { do: 'show', what: 'screen' }],
    ['what’s this', { do: 'show', what: 'screen' }],
    ['Wow, what is that thing?', { do: 'show', what: 'screen' }],
    ['Ooh, what’s that?', { do: 'show', what: 'screen' }],
    ['What’s that big green thing?', { do: 'show', what: 'screen' }],
    ['What do you call that?', { do: 'show', what: 'screen' }],
    ['What am I looking at?', { do: 'show', what: 'screen' }],
    ['What is it?', { do: 'show', what: 'screen' }],
    ['What does that do?', { do: 'show', what: 'screen' }],
    ['Tell me about that.', { do: 'show', what: 'screen' }],
    ['And that one?', { do: 'show', what: 'screen' }],
    ['Go to that.', { do: 'go', to: 'screen' }],
    ['Go to that shiny thing over there.', { do: 'go', to: 'screen' }],
    ['Show me that one.', { do: 'show', what: 'screen' }],
    ['Touch that.', { do: 'touch', what: 'screen' }]
  ])('%s', (text, action) => expect(hear(text, pointing)).toEqual(only(action)))

  test('is what comes next, too', () => {
    const { things } = home
    expect(hear('What’s that? Turn it on.', { things, it: 'stove', that: 'radio' }).actions).toEqual([
      { do: 'show', what: 'radio' },
      { do: 'use', what: 'radio', on: true }
    ])
    expect(hear('Look at that! What is it?', pointing)).toEqual({
      actions: [
        { do: 'look', at: 'screen' },
        { do: 'show', what: 'screen' }
      ],
      question: ''
    })
  })

  test('is not "it" when something else was spoken of', () => {
    const after = (it: string) => hear('What is it?', { ...pointing, it }).actions
    expect(after('door')).toEqual([])
    expect(after('screen')).toEqual([{ do: 'show', what: 'screen' }])
  })

  test.each([
    'What’s that noise?',
    'What’s that supposed to mean?',
    'And that is why I left.',
    'And that is one thing.',
    'What do you call that dance?',
    'What am I looking for?',
    'What does that mean?'
  ])('is another question: %s', (text) =>
    expect(hear(text, pointing)).toEqual({ actions: [], question: text })
  )

  test('is only a word when they point at nothing', () => {
    expect(hear('What is that?', bay).actions).toEqual([])
    expect(hear("What's over there?", bay).actions).toEqual([])
    expect(hear("What's over there?", pointing).actions).toEqual([{ do: 'show', what: 'screen' }])
  })
})

test('the same order goes on to another thing', () => {
  expect(hear('Go to the door, then the terminal, then sit down.', bay).actions).toEqual([
    { do: 'go', to: 'door' },
    { do: 'go', to: 'screen' },
    { do: 'sit' }
  ])
  expect(hear('Look left, then right.', bay).actions).toEqual([
    { do: 'glance', way: 'left' },
    { do: 'glance', way: 'right' }
  ])
  expect(hear('Show me the tapes and the door.', bay).actions).toEqual([
    { do: 'show', what: 'tapes' },
    { do: 'show', what: 'door' }
  ])
})

test('empty, very long and odd input is never an order', () => {
  expect(hear('')).toEqual({ actions: [], question: '' })
  expect(hear('   ')).toEqual({ actions: [], question: '' })
  expect(hear('Follow me. ' + 'x'.repeat(500)).actions).toEqual([])
  expect(hear(undefined as unknown as string)).toEqual({ actions: [], question: '' })
  expect(hear('(((', { name: 'a+b(' }).actions).toEqual([])
})

test('isStop picks out only the orders that end something', () => {
  expect(isStop({ do: 'stop' }) && isStop({ do: 'stay' }) && isStop({ do: 'quiet' })).toBe(true)
  expect(isStop({ do: 'follow' })).toBe(false)
})

describe('starting and stopping what is in the scene', () => {
  const shop: Vocabulary = {
    name: 'Felix',
    things: [
      {
        id: 'turntable',
        words: ['turntable', 'record player'],
        use: { on: ['play a record', 'put a record on', 'play some music'], off: ['stop the music'] }
      },
      { id: 'lamp', words: ['lamp', 'lantern'], use: { on: ['light the lamp'], off: ['put the lamp out'] } },
      { id: 'wheel', words: ['wheel'], use: { on: ['spin the wheel'], off: ['stop the wheel'] } },
      { id: 'bins', words: ['bins', 'records'] }
    ]
  }
  const use = (what: string, on: boolean) => only({ do: 'use', what, on })

  test.each([
    ['Play a record', 'turntable', true],
    ['Play the record.', 'turntable', true],
    ['Could you play some music, please?', 'turntable', true],
    ['Felix, put that record on', 'turntable', true],
    ['Turn on the record player', 'turntable', true],
    ['Turn the turntable on now', 'turntable', true],
    ['Start the turntable', 'turntable', true],
    ['Stop the music', 'turntable', false],
    ['Stop the turntable.', 'turntable', false],
    ['Turn the record player off', 'turntable', false],
    ['Switch off the lamp', 'lamp', false],
    ['Put the lamp out', 'lamp', false],
    ['Light the lamp', 'lamp', true],
    ['Light the old lantern up', 'lamp', true],
    ['Play the record player', 'turntable', true],
    ['Spin the wheel', 'wheel', true],
    ['Stop the wheel! Stop it!', 'wheel', false],
    ['switch off the lamp turn it off', 'lamp', false],
    ['Turn the lamp back off', 'lamp', false],
    ['Turn the record player back on', 'turntable', true],
    ['Turn back on the lamp', 'lamp', true],
    ['Shut down the record player', 'turntable', false],
    ['Shut the record player down', 'turntable', false],
    ['Mute the record player', 'turntable', false],
    ['Make the wheel stop', 'wheel', false],
    // "The music" is whatever plays some here.
    ['Pause the music', 'turntable', false],
    ['Switch off the music, please', 'turntable', false],
    ['Put out all the lamps', 'lamp', false]
  ])('%s', (text, what, on) => expect(hear(text, shop)).toEqual(use(what as string, on as boolean)))

  test('"it" is the last thing the avatar was sent to', () => {
    expect(hear('Turn it on', { ...shop, it: 'lamp' })).toEqual(use('lamp', true))
    expect(hear('Now switch it off again', { ...shop, it: 'lamp' })).toEqual(use('lamp', false))
    expect(hear('Turn it back on', { ...shop, it: 'lamp' })).toEqual(use('lamp', true))
    expect(hear('Turn it on', shop).actions).toEqual([])
    expect(hear('Turn it on', { ...shop, it: 'bins' }).actions).toEqual([])
  })

  test('a switch is turned on what has one, wherever the avatar has been since', () => {
    const since = { ...shop, it: 'bins', switched: 'lamp' }
    expect(hear('Turn it off', since)).toEqual(use('lamp', false))
    expect(hear('Go to it', since)).toEqual(only({ do: 'go', to: 'bins' }))
    expect(hear('Light the lamp, go to the bins, then turn it off', shop).actions).toEqual([
      { do: 'use', what: 'lamp', on: true },
      { do: 'go', to: 'bins' },
      { do: 'use', what: 'lamp', on: false }
    ])
  })

  test('"it" is what the visitor has just named', () => {
    const since = { ...shop, it: 'wheel', switched: 'wheel' }
    for (const text of ['The lamp is too bright.', 'Is the lamp still on?', 'I hate that old lamp!'])
      expect(hear(`${text} Turn it off.`, since), text).toEqual({
        actions: [{ do: 'use', what: 'lamp', on: false }],
        question: text
      })
    // It is dark, which is no name.
    expect(hear('It’s dark in here. Turn it off.', since).actions).toEqual([
      { do: 'use', what: 'wheel', on: false }
    ])
  })

  test('"no lamp, please" puts out one that is lit, and lights none', () => {
    const lit = { ...shop, things: shop.things!.map((thing) => ({ ...thing, on: thing.id === 'lamp' })) }
    for (const text of ['No lamp please', 'No lamp, please', 'No more lamp', 'Enough of the lamp']) {
      expect(hear(text, lit), text).toEqual(use('lamp', false))
      expect(hear(text, shop).actions, text).toEqual([])
    }
  })

  test('is for several things at once', () => {
    const both = (on: boolean) => ({
      actions: [
        { do: 'use', what: 'lamp', on },
        { do: 'use', what: 'turntable', on }
      ],
      question: ''
    })
    for (const text of [
      'Turn the lamp and the record player off.',
      'Can you switch the lamp and the music off, please?',
      'Turn off the lamp and the music',
      'Turn both the lamp and the music off',
      'Turn off both the lamp and the music',
      'Lamp and record player off, please'
    ])
      expect(hear(text, shop), text).toEqual(both(false))
    expect(hear('Turn the lamp and the music back on.', shop)).toEqual(both(true))
    expect(hear('Turn the lamp and the music off and come here.', shop).actions).toEqual([
      ...both(false).actions,
      { do: 'come' }
    ])
    // Somewhere to put them, and something to say about them.
    for (const text of [
      'Put the lamp and the record on the shelf',
      'The lamp and the record on the shelf are old'
    ])
      expect(hear(text, shop), text).toEqual({ actions: [], question: text })
  })

  test('comes after other orders, and before a question', () => {
    expect(hear('Go to the bins, then play a record', shop).actions).toEqual([
      { do: 'go', to: 'bins' },
      { do: 'use', what: 'turntable', on: true }
    ])
    expect(hear('Turn the lamp off and on again', shop).actions).toEqual([
      { do: 'use', what: 'lamp', on: false },
      { do: 'use', what: 'lamp', on: true }
    ])
    // One off and the other on, whichever is named first.
    const swapped = [
      { do: 'use', what: 'lamp', on: false },
      { do: 'use', what: 'turntable', on: true }
    ]
    for (const text of [
      'Turn off the lamp and on the record player.',
      'Turn the lamp off, then on the record player',
      'Turn the lamp off and the record player on'
    ])
      expect(hear(text, shop), text).toEqual({ actions: swapped, question: '' })
    expect(hear('Turn on the music and off the lamp.', shop).actions).toEqual([...swapped].reverse())
    expect(hear('Turn on the lamp and off you go!', shop).actions).toEqual(use('lamp', true).actions)
    expect(hear('put the lamp out go to the bins', shop).actions).toEqual([
      { do: 'use', what: 'lamp', on: false },
      { do: 'go', to: 'bins' }
    ])
    expect(hear('Play a record and tell me who is singing', shop)).toEqual({
      actions: [{ do: 'use', what: 'turntable', on: true }],
      question: 'tell me who is singing'
    })
  })

  test.each([
    'Play a record label in the film',
    'Start the bins',
    'Light the wheel',
    'The lamp down there',
    'Do you play music at weddings?',
    'I like to play a record on Sundays',
    // How loud something plays is not whether it plays.
    'Turn the record player down',
    'Turn down the record player a bit',
    'Turn everything down',
    // Where something goes, and what a driver does.
    'Put everything on the wheel',
    'Cut the wheel'
  ])('conversation: %s', (text) => expect(hear(text, shop).actions).toEqual([]))

  test('a stop is still a stop', () => {
    expect(hear('Stop', shop)).toEqual(only({ do: 'stop' }))
    expect(hear('Stop it', { ...shop, it: 'lamp' })).toEqual(only({ do: 'stop' }))
    expect(hear('Spin around', shop)).toEqual(performs('spin'))
  })
})

describe('what people say in a room', () => {
  const kitchen: Vocabulary = {
    name: 'Maya',
    it: 'stove',
    things: [
      {
        id: 'stove',
        words: ['stove', 'cooker'],
        use: { on: ['light the stove', 'start the soup'], off: ['turn the stove down'] }
      },
      { id: 'radio', words: ['radio'], use: { on: ['play the radio'], off: ['stop the radio'] } },
      { id: 'window', words: ['window'] },
      { id: 'chair', words: ['chair', 'table'], seat: true }
    ]
  }

  test.each<[string, Action]>([
    ['Give me a tour', { do: 'tour' }],
    ['Could you take us on a quick tour of the kitchen, please?', { do: 'tour' }],
    ['Show me around', { do: 'tour' }],
    ['What’s in here?', { do: 'tour' }],
    ['is there anything to see', { do: 'tour' }],
    ['Maya, show us round the place', { do: 'tour' }],
    ['Show me everything', { do: 'tour' }],
    ['What else is there?', { do: 'tour', stops: 1 }],
    ['What should I look at first?', { do: 'tour', stops: 1 }],
    ['Show me something else', { do: 'tour', stops: 1 }],
    ['Next', { do: 'tour', stops: 1 }],
    ['Next one, please', { do: 'tour', stops: 1 }],
    ['Stand in front of me', { do: 'front' }],
    ['Come round in front of me', { do: 'front' }],
    ['Come where I can see you', { do: 'front' }],
    ['Let me see you', { do: 'front' }],
    ["I can't see you", { do: 'front' }],
    ['why cant i see you', { do: 'front' }],
    ['Stand next to me', { do: 'come' }],
    ['Come and stand beside me', { do: 'come' }],
    ['Move out of the way', { do: 'aside' }],
    ['Step aside, please', { do: 'aside' }],
    ['Let me through', { do: 'aside' }],
    ["You're blocking my view", { do: 'aside' }],
    ['youre blocking the stove', { do: 'aside' }],
    ['You are standing in front of the stove', { do: 'aside' }],
    ['step away from the stove please', { do: 'aside' }],
    ['Get out of the way of the window', { do: 'aside' }],
    ['Don’t stand in front of the window', { do: 'aside' }],
    ['Go away', { do: 'back', metres: 2.5 }],
    ['You are too close to me', { do: 'back' }],
    ['Walk around the table', { do: 'round', what: 'chair' }],
    ['Go all the way round the stove', { do: 'round', what: 'stove' }],
    ['Walk in a circle', { do: 'round' }],
    ['Walk around me', { do: 'orbit' }],
    ['Touch the stove', { do: 'touch', what: 'stove' }],
    ['Put your hand on the window', { do: 'touch', what: 'window' }],
    ['Look out of the window', { do: 'look', at: 'window' }],
    ['Turn to face the window', { do: 'look', at: 'window' }],
    ['Go and look out of the window', { do: 'go', to: 'window' }],
    ['Meet me at the window', { do: 'go', to: 'window' }],
    ['Wait for me by the stove', { do: 'go', to: 'stove' }],
    ['Take three steps toward the window', { do: 'go', to: 'window', metres: 1.95 }],
    ['Follow me to the window', { do: 'follow' }],
    ['Look up', { do: 'glance', way: 'up' }],
    ['Look up at the ceiling', { do: 'glance', way: 'up' }],
    ['Look to your left', { do: 'glance', way: 'left' }],
    // Facing the visitor, their left is the avatar's right.
    ['Look to my left', { do: 'glance', way: 'right' }],
    ['Look over there', { do: 'glance', way: 'there' }],
    ['Turn your back', { do: 'turn', side: 'around' }],
    ['Pull up a chair', { do: 'sit' }],
    ['Stand here', { do: 'there' }],
    ['Run!', { do: 'pace', pace: 'faster' }],
    ['Hold it', { do: 'stay' }],
    ['Wait a second', { do: 'stay' }],
    ['Pause', { do: 'stay' }],
    ['Smile', { do: 'feel', feeling: 'happy' }],
    ['Give me a big smile', { do: 'feel', feeling: 'happy' }],
    ['Look surprised', { do: 'feel', feeling: 'surprised' }],
    ['Pull an angry face', { do: 'feel', feeling: 'angry' }],
    ['Show me your sad face', { do: 'feel', feeling: 'sad' }],
    ['Smile for the camera', { do: 'perform', move: 'pose' }],
    ['Let me see you dance', { do: 'perform', move: 'dance' }],
    ['Pause the radio', { do: 'use', what: 'radio', on: false }],
    ["Let's see you spin", { do: 'perform', move: 'spin' }],
    ['Next, please', { do: 'tour', stops: 1 }],
    ['Look right at me', { do: 'face' }],
    ['Look down at your shoes', { do: 'glance', way: 'down' }],
    ['Look over your shoulder', { do: 'turn', side: 'around' }],
    ['Circle the table', { do: 'round', what: 'chair' }],
    ['Come and see the window', { do: 'show', what: 'window' }],
    ['Stand here with me', { do: 'come' }],
    ['Stand here for a moment', { do: 'there' }],
    ['Sit down for a while', { do: 'sit' }],
    ['Run faster', { do: 'pace', pace: 'faster' }],
    ['What is it for?', { do: 'show', what: 'stove' }],
    // "That radio" is the radio, whatever was spoken of last.
    ['Turn that radio off', { do: 'use', what: 'radio', on: false }]
  ])('%s', (text, action) => expect(hear(text, kitchen)).toEqual(only(action)))

  test('"it" is what was spoken of last, before this or a moment ago', () => {
    const [stove, chair] = ['stove', 'chair']
    expect(hear('Light it', kitchen)).toEqual(only({ do: 'use', what: stove, on: true }))
    expect(hear('Look at it', kitchen)).toEqual(only({ do: 'look', at: stove }))
    expect(hear('Walk over to it', kitchen)).toEqual(only({ do: 'go', to: stove }))
    expect(hear('Show it to me', kitchen)).toEqual(only({ do: 'show', what: stove }))
    expect(hear('Tell me more about it', kitchen)).toEqual(only({ do: 'show', what: stove }))
    expect(hear('Go to the chair and sit on it', { ...kitchen, it: undefined }).actions).toEqual([
      { do: 'go', to: chair },
      { do: 'sit', on: chair }
    ])
    expect(hear('Go to the stove and light it', { ...kitchen, it: undefined }).actions).toEqual([
      { do: 'go', to: stove },
      { do: 'use', what: stove, on: true }
    ])
    // Nobody sits on a stove, and nothing at all is "it" before anything has been named.
    expect(hear('Sit on it', kitchen).actions).toEqual([])
    expect(hear('Look at it', { ...kitchen, it: undefined }).actions).toEqual([])
  })

  test('"it" is for the conversation once that has moved on, except in an order', () => {
    const later = { ...kitchen, moved: true }
    for (const text of ['Tell me more about it', 'Explain it', 'What is it for?'])
      expect(hear(text, later).actions, text).toEqual([])
    expect(hear('Light it', later)).toEqual(only({ do: 'use', what: 'stove', on: true }))
    // The walk that was stopped has to be named too: a bare "go on" is about the talk now.
    const cut = { ...later, paused: true }
    for (const text of ['Keep going', 'Go on', 'Continue']) {
      expect(hear(text, cut).actions, text).toEqual([])
      expect(hear(text, { ...later, touring: true }).actions, text).toEqual([])
    }
    for (const text of [
      'Go on with the tour',
      'Keep walking',
      'Back to the tour, please',
      "Let's finish the tour"
    ])
      expect(hear(text, cut).actions, text).toEqual([{ do: 'resume' }])
    // Naming something in the same breath brings it back.
    expect(hear('Look at the radio and tell me about it', later).actions).toEqual([
      { do: 'look', at: 'radio' },
      { do: 'show', what: 'radio' }
    ])
  })

  test('carrying on needs something to carry on with', () => {
    for (const text of [
      'Keep going',
      'Carry on',
      'Continue where you left off',
      'Resume the tour',
      'Go on, please'
    ]) {
      expect(hear(text, { ...kitchen, paused: true }), text).toEqual(only({ do: 'resume' }))
      expect(hear(text, { ...kitchen, touring: true }), text).toEqual(only({ do: 'resume' }))
      expect(hear(text, kitchen).actions, text).toEqual([])
    }
  })

  test.each([
    'Take a tour',
    "Let's take a tour!",
    'I’d like to take the tour',
    'Can we go on a tour?',
    "Let's take a tour of the kitchen",
    'Do you give tours?',
    'Is there a tour?',
    'Start the tour over',
    'Start the tour from the beginning',
    'Another tour, please'
  ])('a tour: %s', (text) => expect(hear(text, kitchen)).toEqual(only({ do: 'tour' })))

  test('one stop is passed over while there is a round', () => {
    for (const text of ['Skip', 'Skip it', 'Skip this one', 'Skip ahead, please']) {
      expect(hear(text, kitchen), text).toEqual(only({ do: 'tour', stops: 1 }))
      expect(hear(text, { ...kitchen, moved: true }).actions, text).toEqual([])
    }
  })

  test('there is no tour of an empty room', () => {
    for (const text of ['Give me a tour', 'What else is there?', 'Next'])
      expect(hear(text, { things: [{ id: 'chair', words: ['chair'], seat: true }] }).actions, text).toEqual(
        []
      )
  })

  test.each([
    'Show me everything about whales',
    'Next week I am away',
    'Next, tell me a joke',
    'What else is there to know about bread?',
    'What is it?',
    'Where did you go to school?',
    'I want to see you tomorrow',
    'Let me pass on that one',
    'Touch wood',
    'Feel free to ask',
    'Look up the word serendipity',
    'Look sad movies are fine by me',
    'You look tired',
    'Be serious',
    'Run a marathon with me one day',
    'Walk round the corner to the shop',
    'Go around telling people',
    'Stand by for news',
    'Pause for thought',
    'Continue the story',
    'Make a circle with your arms',
    "I can't see you tonight",
    'Can I get by without eggs?',
    'I need to get past this',
    'Let me pass the salt',
    'Stand by me is a great song',
    'Go away for the weekend',
    'Make way for ducklings',
    'Stay away from the stove',
    'Are you in front of the stove?',
    'You are in front of the window most evenings',
    'Follow me on Instagram',
    'Next question',
    'The next thing I want to know is your age',
    'Give me a tour of your day',
    'Explain it like I am five',
    'Smile less',
    'Look happy to see me',
    'Carry on without me',
    'Run along',
    'Smile more often',
    'Make a happy ending for the story',
    'Take a tour of Paris',
    'Let’s take a tour of Paris',
    'Do you have tour dates?',
    'Tour the world'
  ])('conversation: %s', (text) =>
    expect(hear(text, { ...kitchen, paused: true })).toEqual({ actions: [], question: text })
  )
})

/** A room of everyday things, where a stove has just been spoken of. */
const home: Vocabulary = {
  name: 'Maya',
  it: 'stove',
  recent: { do: 'side', side: 'left' },
  things: [
    {
      id: 'stove',
      words: ['stove', 'cooker'],
      use: { on: ['light the stove', 'start the soup'], off: ['turn the stove down'] }
    },
    {
      id: 'radio',
      words: ['radio'],
      use: { on: ['play the radio', 'play some music'], off: ['stop the radio'] }
    },
    { id: 'lamp', words: ['lamp', 'light'], use: { on: ['light the lamp'], off: ['put the lamp out'] } },
    { id: 'bicycle', words: ['bicycle', 'bike'] },
    { id: 'window', words: ['window', 'view'] },
    { id: 'chair', words: ['chair', 'table'], seat: true }
  ]
}

describe('ordinary talk in the words of an order', () => {
  test.each([
    // What the visitor, or somebody else, does or did.
    'So you can dance',
    'I walked round the lake',
    'Can you believe he sat down?',
    'You should have seen him dance',
    'He never sits down',
    'Come here he said',
    'Just sit there and look pretty he said',
    'It’s my turn',
    // Their own things, and things elsewhere.
    'Look at my bike',
    'Turn on the light in my bedroom',
    'The lamp in my room broke',
    'What’s behind the war in that country?',
    'What’s your view?',
    // Sayings.
    'Look into it',
    'Look at it this way',
    'Get it together',
    'Let’s take it slow',
    'Give it up',
    'Give it back',
    'Bring it up',
    'Hand it over',
    'Turn it over in your mind',
    'Turn the tables',
    'Put it on the radio',
    'Turn it off and on again is all they ever say',
    'Come and go',
    'Get up and go',
    'Come together',
    'Come first',
    'Stand up and be counted',
    'Make the call',
    'Grab a coffee',
    'Step back and look at the big picture',
    'Get paid and smell the roses',
    // The visitor's day, and the way to the station.
    'Can we go home now?',
    'Let’s go home',
    'Let’s move forward',
    'Let’s move',
    'Cross the street',
    'Go where I please',
    'I need a break',
    'Give me a break',
    'Rest in peace',
    'Keep up the good work',
    'Find me a recipe',
    'Half the size of a house',
    'Stay away from drugs',
    'Turn left and you’ll see it',
    'This way we save money',
    'Go to the sea and sit in the sand',
    // Questions, wishes and agreement.
    'Follow me so far?',
    'Can you help?',
    // It may be a cry for help, and then a list of movements is no answer.
    'Help me!',
    'Please help me',
    'Can you walk?',
    'I want you to be happy',
    'Show me how to stop',
    'Yes, right',
    'Right, okay',
    'That’s too far',
    'Don’t look now',
    // Praise and thanks for what they have just had.
    'Nice moves!',
    'Nice move!',
    'Great tour!',
    'Lovely tour, thank you.',
    'Great guided tour',
    'Good walk',
    'Great music!',
    'Great music in here!',
    'Nice lights',
    'Nice drink, though',
    'Nice smile',
    'Great help, thanks!',
    'Thanks for that dance.',
    'Thank you so much for this lovely tour!',
    'Nice to see you dance',
    'Knock, knock!',
    'um knock knock',
    'Salut!',
    'My boss is angry. What can I say?'
  ])('%s', (text) => expect(hear(text, home)).toEqual({ actions: [], question: text }))

  test.each<[string, Action]>([
    ['Look at the bike', { do: 'look', at: 'bicycle' }],
    ['What’s the view like? Look at the window.', { do: 'look', at: 'window' }],
    ['Turn on the light in the corner', { do: 'use', what: 'lamp', on: true }],
    ['Come here', { do: 'come' }],
    ['No, right!', { do: 'side', side: 'right' }],
    ['Great, a tour!', { do: 'tour' }],
    ['Good, walk to the window', { do: 'go', to: 'window' }],
    ['Nice. Lights on!', { do: 'use', what: 'lamp', on: true }],
    ['Stand up', { do: 'stand' }],
    ['Nice music, please', { do: 'use', what: 'radio', on: true }],
    ['Great tour, now sit down', { do: 'sit' }],
    ['Thanks for the lovely tour, now sit down', { do: 'sit' }],
    ['Nice to see you again. Come here.', { do: 'come' }]
  ])('and the order beside it: %s', (text, action) => expect(hear(text, home).actions).toEqual([action]))
})

describe('orders as people really give them', () => {
  test.each<[string, ...Action[]]>([
    // Spoken: no commas, and whatever else comes out with it.
    ['come here sit down', { do: 'come' }, { do: 'sit' }],
    [
      'go to the lamp and light it then wave',
      { do: 'go', to: 'lamp' },
      { do: 'use', what: 'lamp', on: true },
      { do: 'perform', move: 'wave' }
    ],
    ['um can you like come over here', { do: 'come' }],
    ['okay so walk to the lamp', { do: 'go', to: 'lamp' }],
    ['hey over here', { do: 'come' }],
    ['please come', { do: 'come' }],
    ['Good morning, Maya, wave to my mum', { do: 'perform', move: 'wave' }],
    ['i said sit down', { do: 'sit' }],
    ['do me a favour and sit down', { do: 'sit' }],
    ['one second maya', { do: 'stay' }],
    ['turn turn around', { do: 'turn', side: 'around' }],
    ['i want you to to come closer', { do: 'closer' }],
    ['go to the uh the lamp', { do: 'go', to: 'lamp' }],
    ['Could you, um, sit down?', { do: 'sit' }],
    ['take to steps back', { do: 'back', metres: 1.3 }],
    ['step for steps to the left', { do: 'side', side: 'left', metres: 2.6 }],
    ['mind moving back a bit more', { do: 'back' }],
    ['get behind me for a photo', { do: 'behind' }],
    ['come out from behind the couch', { do: 'front' }],
    ['can you look a bit more cheerful', { do: 'feel', feeling: 'happy' }],
    ['go for a little walk around', { do: 'explore' }],
    ['make some music', { do: 'use', what: 'radio', on: true }],
    ['go to the lamp and look outside', { do: 'go', to: 'lamp' }, { do: 'look', at: 'window' }],
    ['follow me this way', { do: 'follow' }],
    ['Follow me. This way!', { do: 'follow' }],
    // Second thoughts.
    ['turn left no right', { do: 'turn', side: 'right' }],
    ['sit down no stand up', { do: 'stand' }],
    ['go to the lamp, never mind, the radio', { do: 'go', to: 'radio' }],
    // Slips, and short ways to write.
    ['sitdown', { do: 'sit' }],
    ['trun aruond', { do: 'turn', side: 'around' }],
    ['go too the lapm', { do: 'go', to: 'lamp' }],
    ['look at the bycicle', { do: 'look', at: 'bicycle' }],
    ['turn on the raidio', { do: 'use', what: 'radio', on: true }],
    ['Stoooop!', { do: 'stop' }],
    ['hlod on', { do: 'stay' }],
    ['shutup', { do: 'quiet' }],
    ['plz sit', { do: 'sit' }],
    ['gimme a wave', { do: 'perform', move: 'wave' }],
    ['*sit down* 🙂', { do: 'sit' }],
    // Words that were taken for something else.
    ['Move over here', { do: 'come' }],
    ['Go back a little', { do: 'back', metres: 0.65 }],
    ['Move over a bit right now', { do: 'aside' }],
    ['Stand right here', { do: 'there' }],
    ['Stay with me', { do: 'follow' }],
    ['Don’t look so sad', { do: 'feel', feeling: 'happy' }],
    ['Don’t walk so fast', { do: 'pace', pace: 'slower' }],
    ['Just a moment', { do: 'stay' }],
    ['Put your hand down', { do: 'stop' }],
    ['Come with me to the lamp', { do: 'go', to: 'lamp' }],
    ['Turn on the stove', { do: 'use', what: 'stove', on: true }],
    // Other words for the same.
    ['Walk across the room', { do: 'explore' }],
    ['Come to the middle', { do: 'home' }],
    ['Come and stand by my side', { do: 'come' }],
    ['Turn away', { do: 'turn', side: 'around' }],
    ['Stand where I tapped', { do: 'there' }],
    ['Go where I point', { do: 'there' }],
    ['Stand right there, where I’m pointing', { do: 'there' }],
    ['Take me to the next one', { do: 'tour', stops: 1 }],
    ['Take a break', { do: 'sit' }],
    ['Rest for a moment', { do: 'sit' }],
    ['Lead the way', { do: 'tour' }],
    ['Keep up!', { do: 'pace', pace: 'faster' }],
    ['Be half your size', { do: 'size', size: 'smaller' }],
    ['Be a giant!', { do: 'size', size: 'bigger' }],
    ['Stay back!', { do: 'back' }],
    ['Slow dance with me', { do: 'perform', move: 'dance' }],
    ['Come here. Now!', { do: 'come' }],
    ['Now sit down and rest', { do: 'sit' }],
    ['Go to your spot', { do: 'home' }]
  ])('%s', (text, ...actions) => expect(hear(text, home)).toEqual({ actions, question: '' }))

  test.each<[string, Action, string]>([
    ['sit down you look tired', { do: 'sit' }, 'you look tired'],
    ['stop where are you going', { do: 'stop' }, 'where are you going'],
    ['look at the lamp what is that', { do: 'look', at: 'lamp' }, 'what is that'],
    ['walk with me tell me about bread', { do: 'follow' }, 'tell me about bread'],
    ['it’s dark in here can you light the lamp', { do: 'use', what: 'lamp', on: true }, 'it’s dark in here'],
    ['sit down um what is your uh name', { do: 'sit' }, 'um what is your uh name']
  ])('a question after it, or before: %s', (text, action, question) =>
    expect(hear(text, home)).toEqual({ actions: [action], question })
  )

  test.each<[string, Action]>([
    ["I've heard enough. Stop.", { do: 'stop' }],
    ["I'm on the phone. Be quiet!", { do: 'quiet' }],
    ["I'm on the phone, be quiet.", { do: 'quiet' }],
    ["I'll be right back. Don't move.", { do: 'stay' }],
    ["I'll be right back, wait here.", { do: 'stay' }],
    ['Someone is at the door. Stop talking.', { do: 'quiet' }],
    ["I dropped my glasses, don't move.", { do: 'stay' }],
    ['I need to tie my shoe, wait.', { do: 'stay' }],
    ['You talk too much, be quiet.', { do: 'quiet' }],
    ['One more step and you fall, stop!', { do: 'stop' }],
    ['Why are you walking away from me, stop!', { do: 'stop' }],
    ["Maya, you're making me dizzy, stop.", { do: 'stop' }],
    ['Come here. I want to show you something. Oh, stop!', { do: 'stop' }],
    // Following has no end, so nothing of it is left.
    ['Follow me. Oh, wait here.', { do: 'stay' }],
    ['Stop. Thank you.', { do: 'stop' }]
  ])('a stop is heard after anything, and asks for no answer: %s', (text, action) =>
    expect(hear(text, home)).toEqual(only(action))
  )

  test.each<[string, Action, string]>([
    ["It's too loud. Stop the radio.", { do: 'use', what: 'radio', on: false }, "It's too loud."],
    [
      "It's dark in here. Turn on the lamp. Thank you.",
      { do: 'use', what: 'lamp', on: true },
      "It's dark in here."
    ],
    [
      'This is nice. Come over here. I want to show you something.',
      { do: 'come' },
      'This is nice. I want to show you something.'
    ],
    ["I can't hear you, come closer", { do: 'closer' }, "I can't hear you"],
    ["Maya, I can't hear you, come closer.", { do: 'closer' }, "Maya, I can't hear you"],
    ["Dinner's ready, come here.", { do: 'come' }, "Dinner's ready"],
    ["Don't be shy, come here.", { do: 'come' }, "Don't be shy"],
    ['Where are you going, come back!', { do: 'come' }, 'Where are you going'],
    [
      'What’s that noise? Can you turn off the radio?',
      { do: 'use', what: 'radio', on: false },
      'What’s that noise?'
    ],
    ['It’s late, my feet hurt, sit down with me.', { do: 'sit' }, 'It’s late, my feet hurt'],
    [
      'Something is burning, turn off the stove!',
      { do: 'use', what: 'stove', on: false },
      'Something is burning'
    ],
    [
      "The lamp is new. I can't see a thing. Turn it off.",
      { do: 'use', what: 'lamp', on: false },
      "The lamp is new. I can't see a thing."
    ],
    ['He said he likes it. Come here.', { do: 'come' }, 'He said he likes it.'],
    ['Thanks for that. Now sit down.', { do: 'sit' }, 'Thanks for that.'],
    ['I want to tell a story. Sit down.', { do: 'sit' }, 'I want to tell a story.'],
    ["Don't tell my wife. Come here.", { do: 'come' }, "Don't tell my wife."],
    // Said again, because nothing happened.
    ["I'm waiting. Come here, I said!", { do: 'come' }, "I'm waiting."]
  ])('an order is heard wherever it stands: %s', (text, action, question) =>
    expect(hear(text, home)).toEqual({ actions: [action], question })
  )

  test('and so are two of them, with a remark in between', () => {
    expect(hear('Come here. I want to show you something. Sit down.', home)).toEqual({
      actions: [{ do: 'come' }, { do: 'sit' }],
      question: 'I want to show you something.'
    })
  })

  test.each([
    'My mother always says: come here',
    'Then he told me. Sit down.',
    'She had one rule. Stay out of the kitchen. Sit down.',
    'What does the sign say? Stop.',
    'The policeman shouted at us. Stop right there!',
    'Come here, said the king.',
    'Wait, she said. Don’t go.',
    'My sister was like, dance!',
    'And he’s like, come here.',
    'The guard was like, step back.',
    'He was all, go away.',
    'And then she goes, stop it.',
    'I keep telling my son, sit still.',
    'I only have one thing to say to him. Go away.',
    'A man was shouting. Stop, thief!',
    // The visitor's own words, in a story.
    'My cat ignores me. Come here, I say. Nothing.',
    'I took a taxi. Stop here, I said, and he drove on.',
    'The alarm went off. Stop it, I thought, and slept on.',
    'The bus was full. Move along, please, he kept saying.',
    // A recipe, a list, a change of plan.
    'My recipe is simple. Turn on the stove. Fry the onions.',
    'It’s always the same, sit down, stand up, sit down',
    'It was in May. No, wait, it was in June.',
    'It costs ten euros. No, stop, eleven.'
  ])('what somebody else said, or did, stays talk: %s', (text) =>
    expect(hear(text, home)).toEqual({ actions: [], question: text })
  )

  test.each<[string, Action, string]>([
    ['Slow down! This is too fast for me.', { do: 'pace', pace: 'slower' }, 'This is too fast for me.'],
    ["slow down that's too fast", { do: 'pace', pace: 'slower' }, "that's too fast"],
    ["Give me a tour. It's my first time here.", { do: 'tour' }, "It's my first time here."],
    ["Get smaller. That's too big.", { do: 'size', size: 'smaller' }, "That's too big."],
    ["Dance for me, it's my birthday!", { do: 'perform', move: 'dance' }, "it's my birthday!"],
    ['Wave! My mum is watching.', { do: 'perform', move: 'wave' }, 'My mum is watching.'],
    ["Cheer up. It's Christmas.", { do: 'feel', feeling: 'happy' }, "It's Christmas."],
    ['Hurry up, the bus is coming!', { do: 'pace', pace: 'faster' }, 'the bus is coming!'],
    ['Dance! It makes my daughter laugh.', { do: 'perform', move: 'dance' }, 'It makes my daughter laugh.'],
    ["Move, I can't see.", { do: 'aside' }, "I can't see."],
    ["Relax, it's only a mouse.", { do: 'feel', feeling: 'calm' }, "it's only a mouse."],
    ['Smile, this is a photo!', { do: 'feel', feeling: 'happy' }, 'this is a photo!'],
    ["Hands up! It's a robbery.", { do: 'raise', hand: 'both' }, "It's a robbery."],
    ['Walk faster, this takes forever.', { do: 'pace', pace: 'faster' }, 'this takes forever.'],
    // Nobody says "please" to a word.
    ['Dance, please. My daughter loves it.', { do: 'perform', move: 'dance' }, 'My daughter loves it.'],
    ['A tour, please! We have ten minutes.', { do: 'tour' }, 'We have ten minutes.'],
    ['Dance again, my wife missed it.', { do: 'perform', move: 'dance' }, 'my wife missed it.'],
    ["Dance with me, don't be shy!", { do: 'perform', move: 'dance' }, "don't be shy!"]
  ])('a reason after it does not make talk of it: %s', (text, action, question) =>
    expect(hear(text, home)).toEqual({ actions: [action], question })
  )

  test.each([
    'Dance. It’s my life.',
    'Dance. It keeps me young.',
    'Dance. My daughter loves it.',
    'Dance. It’s an art.',
    'Smile. It’s a song by Nat King Cole.',
    'Music, everybody needs it.',
    'Relax. It was only a joke.',
    'Yawn. This is boring.',
    'Dance, music and theatre are my life.',
    'Come here is too hard for our dog.'
  ])('but what is said about the words does: %s', (text) =>
    expect(hear(text, home)).toEqual({ actions: [], question: text })
  )

  test.each<[string, Action[], string]>([
    [
      "I can't hear you. Come a bit closer. That's better.",
      [{ do: 'closer' }],
      "I can't hear you. That's better."
    ],
    ["You've been standing all day, sit down.", [{ do: 'sit' }], "You've been standing all day"],
    ["That's what I like, dance with me!", [{ do: 'perform', move: 'dance' }], "That's what I like"],
    ["I'm bored. Dance for me. Please!", [{ do: 'perform', move: 'dance' }], "I'm bored."],
    ["I've never been here before, show me around.", [{ do: 'tour' }], "I've never been here before"],
    ['Raise your hand. The teacher is looking.', [{ do: 'raise', hand: 'right' }], 'The teacher is looking.'],
    ['What a mess. Never mind, come here.', [{ do: 'come' }], 'What a mess.'],
    ["I'm sorry, could you come back?", [{ do: 'come' }], ''],
    ['Turn left. No, my left.', [{ do: 'turn', side: 'right' }], ''],
    [
      'Go over to the window. What can you see? Then come back.',
      [{ do: 'go', to: 'window' }, { do: 'come' }],
      'What can you see?'
    ],
    [
      'Show me the stove. Does it work? Light it.',
      [
        { do: 'show', what: 'stove' },
        { do: 'use', what: 'stove', on: true }
      ],
      'Does it work?'
    ],
    [
      'Turn on the radio. I like this song. Now dance!',
      [
        { do: 'use', what: 'radio', on: true },
        { do: 'perform', move: 'dance' }
      ],
      'I like this song.'
    ],
    ['Thanks for that, now turn the radio off.', [{ do: 'use', what: 'radio', on: false }], ''],
    [
      'The light hurts my eyes, turn it off please.',
      [{ do: 'use', what: 'lamp', on: false }],
      'The light hurts my eyes'
    ],
    ['Is the radio on? Turn it off then.', [{ do: 'use', what: 'radio', on: false }], 'Is the radio on?'],
    // Typed in a hurry.
    ['turn on the light its so dark in here', [{ do: 'use', what: 'lamp', on: true }], 'its so dark in here'],
    ['wait here ill be right back', [{ do: 'stay' }], 'ill be right back'],
    ['The baby is sleeping, be quiet!', [{ do: 'quiet' }], ''],
    ["I'll get my camera. Stay right there.", [{ do: 'stay' }], ''],
    ['Follow me. I want to show you the garden. Oh, wait.', [{ do: 'stay' }], ''],
    ['Tell me a story. No, stop. I have to go.', [{ do: 'stop' }], 'I have to go.']
  ])('in the middle of a conversation: %s', (text, actions, question) =>
    expect(hear(text, home)).toEqual({ actions, question })
  )

  test.each([
    'My son won’t sit still for a minute at dinner. Were you like that?',
    'We told the kids to wait in the car. They didn’t.',
    'He asked me to dance at the wedding. I said no, and I still regret it.',
    'My aunt won’t come if my uncle comes.',
    'I don’t know what to do. Sit and wait, I suppose.',
    'I come home, turn on the light and sit down.',
    'My manager said two words. Step back.',
    'Every gym says the same. Sit less. Move more.',
    'This is how it works, stand here, push that, wait.',
    'My gran had a saying. Sit down before you fall down.',
    'A guard told my son off. Hands behind your back, he said.',
    'The lady at the desk told us to go left, then straight on, then left again.',
    'It says on the door that we should wait here.',
    'There are three words, stop, look and listen.',
    'The robot in that film says it twice. Come with me if you want to live.',
    'The chorus is just one line. Turn around, bright eyes.',
    'What’s that song that goes don’t stop believing?',
    'My dog is clever, sit, stay, roll over, he knows it all.',
    'I have two hobbies, music and dance.',
    'That’s what we came for, the tour.',
    'That’s all we did, sit and wait.',
    'I get up, stretch and look outside.',
    'It’s near the church, turn left, then right.',
    'The toilet is upstairs, turn left.',
    'The teacher said it again, sit down.',
    'My advice is, slow down.',
    'It’s a small village, nice and quiet.',
    'You’re kidding, get out of here!',
    // A question, and what might answer it.
    'What makes you happy? Music?',
    'What would you say to him? Go away?',
    'What do you like to do? Sit? Dance?',
    'Hold the line, they said, and I held it for an hour.',
    'Come to think of it, I had soup for lunch.'
  ])('and a conversation that asks for nothing: %s', (text) =>
    expect(hear(text, home)).toEqual({ actions: [], question: text })
  )

  test('what is left to answer stays as the visitor wrote it', () => {
    for (const question of ['What’s 5 - 3?', 'What is 5*3?', 'What does 🙂 mean?', 'R u ok?'])
      expect(hear(`Sit down. ${question}`, home)).toEqual({ actions: [{ do: 'sit' }], question })
  })
  test('a real word is never taken for a slip', () => {
    for (const text of [
      'Tell me about the widow',
      'Go to the sea',
      'Sin',
      'Show me her',
      'Paint me',
      'Show me the chai',
      'Tell me about the choir',
      'Go to Steve',
      'Go to the lap'
    ])
      expect(hear(text, home)).toEqual({ actions: [], question: text })
    // "Plants" are no "planets".
    const sky: Vocabulary = { things: [{ id: 'orrery', words: ['orrery', 'planets'] }] }
    for (const text of ['Show me the plants', 'What is a plant?', 'Can I see the planes?'])
      expect(hear(text, sky)).toEqual({ actions: [], question: text })
    expect(hear('Show me the plantes', sky)).toEqual(only({ do: 'show', what: 'orrery' }))
  })
})

describe('in the visitor’s own room, where nothing has a name', () => {
  const room: Vocabulary = { name: 'June' }
  test.each<[string, Action]>([
    // Their way through the house, and the avatar with them.
    ['follow me to the kitchen', { do: 'follow' }],
    ['June, follow me upstairs please', { do: 'follow' }],
    ['come with me into the living room', { do: 'follow' }],
    ['come to the front door with me', { do: 'follow' }],
    ['come to the window', { do: 'come' }],
    ['come back inside', { do: 'come' }],
    ['walk around my living room', { do: 'explore' }],
    // Their furniture, which the avatar may stand in.
    ['sit on the couch', { do: 'sit' }],
    ['sit down next to me on the sofa', { do: 'sit' }],
    ['get off my couch', { do: 'stand' }],
    ['get off the table', { do: 'aside' }],
    ['move away from the tv', { do: 'aside' }],
    ['you’re standing in my desk', { do: 'aside' }],
    ['you’re blocking the tv', { do: 'aside' }],
    ['get out of the way of the door', { do: 'aside' }],
    // Whoever else is there.
    ['wave to grandma', { do: 'perform', move: 'wave' }],
    ['wave to the kids', { do: 'perform', move: 'wave' }],
    ['dance with my daughter', { do: 'perform', move: 'dance' }],
    ['give my son a high five', { do: 'hand', way: 'five' }],
    ['shake his hand', { do: 'hand', way: 'shake' }],
    // A picture of the two of them.
    ['let’s take a selfie', { do: 'perform', move: 'pose' }],
    ['can I take a picture with you', { do: 'perform', move: 'pose' }],
    ['stand still while I take a photo', { do: 'stay' }],
    ['step back so I can see all of you', { do: 'back' }],
    ['come closer so that we can talk', { do: 'closer' }],
    // Size is easily wrong in a real room.
    ['you’re way too big', { do: 'size', size: 'smaller' }],
    ['make yourself a lot smaller', { do: 'size', size: 'smaller' }],
    ['walk a lot faster', { do: 'pace', pace: 'faster' }]
  ])('%s', (text, action) => expect(hear(text, room)).toEqual(only(action)))

  test('a greeting to give to somebody is waved and said', () => {
    for (const question of ['say hi to grandma', 'go say hello to my best friend'])
      expect(hear(question, room)).toEqual({ actions: [{ do: 'perform', move: 'wave' }], question })
  })

  test('a seat that the headset knows of is taken by its name', () => {
    const couch = { id: 'couch', words: ['couch', 'sofa'], seat: true }
    for (const text of ['sit on my sofa', 'sit next to me on the couch'])
      expect(hear(text, { things: [couch] }), text).toEqual(only({ do: 'sit', on: 'couch' }))
  })

  test.each([
    'Go to the sofa',
    'Stand on the table',
    'Follow me to the letter',
    'Come to the point',
    'Come to the party with me on Friday',
    'Sit on the fence',
    'Get off the phone',
    'You’re in the Wall Street Journal',
    'You’re way too kind',
    'Take a photo of my dog',
    'Can I take a picture of the garden?',
    'Dance with the devil',
    'A lot closer to the truth'
  ])('stays conversation: %s', (text) => expect(hear(text, room)).toEqual({ actions: [], question: text }))
})

// The patterns are made while the app loads, and one that cannot be read would keep it from starting.
test('no pattern looks behind, which iPhones cannot read before iOS 16.4', () => {
  const folder = new URL('.', import.meta.url)
  const files = (readdirSync(folder, { recursive: true }) as string[]).filter((name) => name.endsWith('.ts'))
  expect(files).toContain('grammar/phrasing.ts')
  for (const file of files) expect(readFileSync(new URL(file, folder), 'utf8'), file).not.toMatch(/\(\?<[=!]/)
})

test('no sentence takes long to read, however it was made', () => {
  const parts = [
    ...[
      'come here ',
      'wait 5 seconds and then ',
      'wait a minute ',
      'please ',
      'no no no ',
      'can you ',
      'turn ',
      'a '
    ],
    ...[
      'the lamp ',
      'sit down, no, ',
      'go to the lamp and ',
      'um like okay so ',
      '((((',
      ' , , ,',
      'it is, ',
      '5 - 3 🙂 '
    ]
  ]
  const took = (text: string) => {
    const from = performance.now()
    hear(text, home)
    return performance.now() - from
  }
  // The short ones first, so that time that doubles with every word is found before it never ends. The best of a
  // few, because other work on the machine is not what is measured. A frame lasts 16 ms.
  for (const length of [150, 499])
    for (const part of parts) {
      const text = part.repeat(length).slice(0, length)
      expect(Math.min(...Array.from({ length: 6 }, () => took(text))), part).toBeLessThan(8)
    }
})
