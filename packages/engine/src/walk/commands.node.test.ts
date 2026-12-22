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
    "Stop! Don't move."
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
    'June, please wait here.'
  ])('stay: %s', (text) => expect(hear(text, bay)).toEqual(only({ do: 'stay' })))

  test.each(['Be quiet.', 'Stop talking', 'Shush', 'Quiet please', 'Okay, stop talking now.'])(
    'quiet: %s',
    (text) => expect(hear(text, bay)).toEqual(only({ do: 'quiet' }))
  )

  test('a stop with a question keeps the question', () => {
    expect(hear('Stop. What was that noise?', bay)).toEqual({
      actions: [{ do: 'stop' }],
      question: 'What was that noise?'
    })
    expect(hear('Wait, what does that mean?', bay)).toEqual({
      actions: [{ do: 'stay' }],
      question: 'what does that mean?'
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
    'Stay hungry, stay foolish.'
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
    ['Walk forward', { do: 'ahead' }],
    ['go straight ahead', { do: 'ahead' }],
    ['step forward, please', { do: 'ahead' }]
  ])('%s', (text, action) => expect(hear(text, bay)).toEqual(only(action)))

  test.each([
    'Go ahead',
    'Go ahead, I am listening',
    'Take a step back and think about the problem',
    'Two steps forward, one step back, as they say',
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
    'Cheer up!',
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
    'Come here if you can.',
    'Follow me? No thanks.',
    "Follow me. No, don't.",
    "Walk around and actually, please don't.",
    'Come here. Cancel that.',
    'Follow me and tell me about the Moon. Sorry, scratch that.',
    'Walk left, never mind.',
    'Walk around, do not move.',
    'Walk right, on second thought, hold on.',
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
      { id: 'lamp', words: ['lamp'], use: { on: ['light the lamp'], off: ['put the lamp out'] } },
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
    ['Spin the wheel', 'wheel', true]
  ])('%s', (text, what, on) => expect(hear(text, shop)).toEqual(use(what as string, on as boolean)))

  test('"it" is the last thing the avatar was sent to', () => {
    expect(hear('Turn it on', { ...shop, it: 'lamp' })).toEqual(use('lamp', true))
    expect(hear('Now switch it off again', { ...shop, it: 'lamp' })).toEqual(use('lamp', false))
    expect(hear('Turn it on', shop).actions).toEqual([])
    expect(hear('Turn it on', { ...shop, it: 'bins' }).actions).toEqual([])
  })

  test('comes after other orders, and before a question', () => {
    expect(hear('Go to the bins, then play a record', shop).actions).toEqual([
      { do: 'go', to: 'bins' },
      { do: 'use', what: 'turntable', on: true }
    ])
    expect(hear('Play a record and tell me who is singing', shop)).toEqual({
      actions: [{ do: 'use', what: 'turntable', on: true }],
      question: 'tell me who is singing'
    })
  })

  test.each([
    'Play a record label in the film',
    'Start the bins',
    'Do you play music at weddings?',
    'I like to play a record on Sundays'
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
    ['Maya, show us round the place', { do: 'tour' }],
    ['Show me everything', { do: 'tour' }],
    ['What else is there?', { do: 'tour', stops: 1 }],
    ['Show me something else', { do: 'tour', stops: 1 }],
    ['Next', { do: 'tour', stops: 1 }],
    ['Next one, please', { do: 'tour', stops: 1 }],
    ['Stand in front of me', { do: 'front' }],
    ['Come round in front of me', { do: 'front' }],
    ['Come where I can see you', { do: 'front' }],
    ['Let me see you', { do: 'front' }],
    ["I can't see you", { do: 'front' }],
    ['Stand next to me', { do: 'come' }],
    ['Come and stand beside me', { do: 'come' }],
    ['Move out of the way', { do: 'aside' }],
    ['Step aside, please', { do: 'aside' }],
    ['Let me through', { do: 'aside' }],
    ["You're blocking my view", { do: 'aside' }],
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
    for (const text of ['Keep going', 'Go on', 'Continue']) expect(hear(text, cut).actions, text).toEqual([])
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
      expect(hear(text, kitchen).actions, text).toEqual([])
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
    'Take a tour of Paris'
  ])('conversation: %s', (text) =>
    expect(hear(text, { ...kitchen, paused: true })).toEqual({ actions: [], question: text })
  )
})
