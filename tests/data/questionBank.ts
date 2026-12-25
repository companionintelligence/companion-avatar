/**
 * Test Data: Question Bank
 * 
 * A collection of test questions to verify agent responses
 * across different categories and complexity levels
 */

/** Orders to the avatar's body, by what it should do, in that order. */
export const orders: Record<string, readonly string[]> = {
  come: ['Come here', 'COME HERE!!!', 'Could you come over here, please?', 'Walk to me'],
  closer: ['Come closer', 'Come a little closer, please.', 'Take two steps towards me'],
  back: ['Step back', 'Take three steps back', 'You’re too close', 'Give me some space, please'],
  ahead: ['Walk forward', 'Move one metre ahead'],
  side: ['Go to my left', 'Take one step to the right', 'Stand on my right side'],
  follow: ['Follow me', 'Walk with me', 'Can you follow me, please?'],
  front: ['Stand in front of me', 'Let me see you'],
  aside: ['Get out of the way', 'Let me through'],
  orbit: ['Walk around me'],
  explore: ['Have a look around', 'Explore the room', 'Let’s go for a walk'],
  home: ['Go back to your place', 'Go home'],
  turn: ['Turn around', 'Turn left'],
  face: ['Look at me', 'Face me'],
  glance: ['Look up', 'Look at your shoes'],
  sit: ['Sit down', 'Have a seat', 'Please take a seat.'],
  stand: ['Stand up', 'Get up, please'],
  pace: ['Walk faster', 'Slow down a bit', 'Hurry up!'],
  size: ['Make yourself smaller', 'Life size, please'],
  perform: [
    'Wave',
    'Take a bow',
    'Can you dance?',
    'Show me your dance moves',
    'Strike a pose',
    'Nod your head',
    'Jump for joy!',
    'Tell me a secret',
    'Can you do a squat?'
  ],
  feel: ['Look sad', 'Smile!', 'Pull a surprised face'],
  stop: ['Stop', 'STOP!', 'No, stop!', 'That’s enough, thanks.', 'Please stop dancing'],
  stay: ['Wait here', 'Stay where you are', 'Don’t follow me', 'Don’t move!'],
  quiet: ['Be quiet', 'Okay, stop talking now.'],
  help: ['Help', 'What can I say?', 'What moves do you know?']
}

/** Two and three orders in one sentence, by what should be done, in that order. */
export const severalOrders: Record<string, readonly string[]> = {
  'come perform': ['Come here and wave', 'Come over here, then take a bow.', 'Could you come here and dance for me?'],
  'turn perform': ['Turn around and take a bow'],
  'back turn': ['Take two steps back, then turn around'],
  'follow feel': ['Follow me and smile'],
  'feel feel': ['Look sad, then look happy'],
  'come turn perform': ['Come here, turn around, then strike a pose.']
}

/** Orders about what a scene has, by its id, and by what should be done to which thing or seat, in that order. */
export const sceneOrders: Record<string, Record<string, readonly string[]>> = {
  retrofutura: {
    'show tapes': ['Show me the tape drives', 'let me see those reels'],
    'go screen': ['Go to the green screen', 'could you walk over to the terminal'],
    'point panel': ['Point at the amber lights'],
    tour: ['Show me around the machine room', 'What’s in here?']
  },
  kitchen: {
    'use stove': ['Light the stove', 'Could you start cooking, please?', 'turn on the cooker'],
    'use radio': ['Play the radio', 'Put some music on', 'can we have some music'],
    'show herbs': ['Show me the herbs', 'I’d love to see the basil'],
    'sit bench': ['Sit on the bench'],
    'go stove, use stove': ['Go to the stove and light it']
  },
  workshop: {
    'use bicycle': ['Turn the pedals', 'run the chain for me'],
    'use wheel': ['Spin the wheel', 'Give the wheel a spin'],
    'show tools': ['Show me your tools', 'what have you got on the workbench'],
    'look window': ['Look out of the window', 'look outside'],
    'sit stool': ['Have a seat on the stool']
  },
  observatory: {
    'use telescope': ['Start the clock drive', 'follow the stars'],
    'use orrery': ['Start the planets', 'make the planets spin'],
    'use lantern': ['Light the star lantern', 'project the stars'],
    'point moon': ['Point at the moon globe', 'Where’s the Moon?'],
    'touch moon': ['Touch the globe']
  },
  'record-shop': {
    'use turntable': ['Put a record on', 'play something nice', 'Let’s hear a record'],
    'use neon': ['Light up the sign', 'turn the neon sign on'],
    'show sleeves': ['Show me the album covers'],
    'sit armchair': ['Sit in the armchair']
  },
  'datacenter-1970s': {
    'show alto': ['Show me the Xerox Alto'],
    'show ramac': ['let me see the first hard drive'],
    'go plugboard': ['Walk over to the plugboard']
  }
}

/** Orders in the visitor's own room, where a couch is all that the headset knows by name. */
export const realRoomOrders: Record<string, readonly string[]> = {
  follow: ['Follow me to the kitchen', 'come with me upstairs', 'Walk with me into the living room'],
  come: ['Come to the window', 'come back inside'],
  there: ['Go over there', 'Stand right here', 'go where i’m pointing'],
  front: ['Where did you go?', 'I can’t see you'],
  aside: ['Get off the table', 'move away from the tv', 'You’re standing in the wall'],
  back: ['Step back so I can see all of you'],
  explore: ['Walk around my room'],
  size: ['You’re way too big', 'make yourself a lot smaller'],
  'sit couch': ['Sit on my couch', 'Sit next to me on the sofa'],
  stand: ['Get off the couch'],
  perform: ['Let’s take a selfie', 'Can I take a picture with you?', 'Dance with my daughter', 'wave to the kids'],
  hand: ['High five!', 'Give my son a high five']
}

/** An order with something to answer: what should be done, and what is left for the reply. */
export const orderAndQuestion: readonly (readonly [text: string, order: string, question: string])[] = [
  ['Come here. What is your name?', 'come', 'What is your name?'],
  ['Follow me and tell me a joke', 'follow', 'tell me a joke'],
  ['Thank you! Take a bow.', 'perform', 'Thank you!'],
  ['Wait, what time is it?', 'stay', 'what time is it?'],
  ['I like it here. Can you sit down?', 'sit', 'I like it here.']
]

/**
 * What people type in conversation, by the group of the scripted replies that should answer: the start of the ids in
 * directed-responses.json.
 */
export const smallTalk: Record<string, readonly string[]> = {
  hello: ['Hello!', 'hi', 'Hey there', 'Hello again, my friend', 'Hello, everyone', 'Welcome back'],
  goodbye: ['Bye', 'Goodbye, and thank you', 'See you tomorrow', 'Have a nice day!'],
  'how-are-you': ['How are you?', 'Hello, how are you today?', 'Good morning! How are you?', 'What’s up?'],
  thanks: ['Thanks', 'Thank you so much', 'Thanks for your help!', 'Thank you for the lovely evening'],
  sorry: ['Sorry', 'Oh, I’m sorry about that', 'Sorry, I was on the phone', 'Sorry for the late reply'],
  name: ['What’s your name?', 'Who are you?', 'Tell me about yourself'],
  'your-name': ['My name is Robin', 'Call me Robin'],
  remember: ['Do you remember me?', 'Will you remember this tomorrow?'],
  real: ['Are you real?', 'Are you a robot?', 'Am I talking to a person?'],
  maker: ['Who made you?', 'Who made this app?'],
  'this-app': ['What is this?', 'What does this app do?', 'How does this work?'],
  'can-do': ['What can you do?', 'How can you help me?', 'I’m bored', 'Can you help me?'],
  'cannot-do': [
    'Set a timer for ten minutes',
    'Can you order a pizza?',
    'What’s the latest news?',
    'Remind me to buy milk and eggs tomorrow'
  ],
  privacy: ['Is this private?', 'What happens to my data?'],
  'privacy-heard': ['Are you recording me?', 'What happens to my voice?'],
  'privacy-kept': ['Do you save what I say?', 'What does this app save?'],
  microphone: ['Can you hear me?', 'How do I turn on the microphone?'],
  sound: ['I can’t hear you', 'Speak louder, please'],
  voice: ['Can you change your voice?', 'Speak more slowly, please'],
  walking: ['How do I make you walk?', 'How do I move around?', 'Can you walk?'],
  sitting: ['How do I make you sit down?', 'Where can you sit?'],
  dancing: ['How do I make you dance?', 'Do you like dancing?'],
  scenes: ['How do I change the scene?', 'What other scenes are there?', 'Take me somewhere else'],
  'augmented-reality': ['Can I see you in my room?', 'What can I do in augmented reality?', 'Does AR work on my phone?'],
  avatars: ['How do I choose another avatar?', 'Can I talk to someone else?'],
  connecting: ['How do I connect a server?', 'Can I use my own model?'],
  joke: ['Tell me a joke', 'another joke please', 'Make me laugh!', 'Got any jokes?', 'Tell me a joke about cats and dogs'],
  riddle: ['Ask me a riddle', 'Do you know any riddles?'],
  'tongue-twister': ['Say a tongue twister', 'tongue twister'],
  short: ['Answer in one word', 'Keep it short'],
  story: ['Tell me a story', 'Tell me a long story, please', 'Can you tell me a bedtime story?'],
  poem: ['Recite a poem', 'Write a haiku'],
  fact: ['Tell me something interesting', 'Tell me a fun fact'],
  numbers: ['How many seconds are in a day?', 'What is the biggest number?'],
  counting: ['Count to ten', 'Can you count to 10?'],
  sums: ['What is 12 times 11?', 'What is 15% of 80?'],
  time: ['What time is it?', 'Do you know what time it is?'],
  date: ['What day is it today?', 'What’s the date?'],
  weather: ['What’s the weather like?', 'Will it rain tomorrow?', 'What’s the weather in London?'],
  compliments: ['You look great', 'I love your voice', 'You are so very kind', 'Nice moves!'],
  praise: ['Great!', 'That was amazing', 'How lovely'],
  yes: ['Yes', 'Yes, please', 'Good idea', 'Count me in'],
  no: ['No', 'No, thank you', 'Of course not'],
  confused: ['What?', 'I don’t understand', 'Something went wrong', 'Is that right?'],
  insults: ['You are useless', 'This is boring', 'you’re so stupid'],
  funny: ['haha', 'That’s funny'],
  nonsense: ['asdfghjkl', 'blah blah blah', 'banana'],
  silence: ['…', 'Hmm', 'Never mind'],
  languages: [
    'Hola',
    '¿Hablas español?',
    'Bonjour !',
    'Guten Tag',
    'Olá',
    'こんにちは',
    'Merci beaucoup',
    'Hola, me llamo Ana',
    'Do you speak French?'
  ],
  favourites: ['What’s your favorite color?', 'What is your favourite food?'],
  age: ['How old are you?', 'When is your birthday?'],
  singing: ['Sing me a song', 'Can you sing?'],
  'kind-words': ['Cheer me up', 'Say something nice'],
  low: ['I’m sad', 'I feel lonely today', 'I had a bad day', 'I am so useless', 'I’m not okay', 'My dog died'],
  camera: [
    'Can you see my room?',
    'Look at my dog',
    'Are you filming me?',
    'Is the camera on?',
    'Is my camera being recorded?',
    'Can other people see my room?',
    'Can anybody else see me?',
    'Who can see my kitchen?',
    'Do you take pictures of my room?',
    'What happens to the camera’s picture?'
  ],
  placing: ['How do I put you somewhere else?', 'Why are you floating?'],
  size: ['How do I make you bigger?', 'How tall are you?'],
  leaving: ['How do I get out of here?', 'How do I leave?'],
  photo: ['How do I take a picture of you?', 'Take a photo of my dog'],
  touching: ['Can I touch you?']
}

/** What is an order only where there is something to see, by the group that should answer in an empty room. */
export const nothingHere: Record<string, readonly string[]> = {
  tour: ['Give me a tour', 'What should I look at?', 'Is there anything to see?'],
  places: ['Go to the sofa', 'Go and stand by the window', 'Walk over to my desk']
}

/** Questions to the host of a scene, by its id, and by the topic or the thing that should answer. */
export const hostQuestions: Record<string, Record<string, readonly string[]>> = {
  retrofutura: {
    sound: ['What is that sound?'],
    tapes: ['Is anything on those reels?']
  },
  kitchen: {
    supper: ['What are you cooking?', 'That smells good', 'I’m hungry'],
    waste: ['What do you do with leftovers?'],
    learn: ['Can you teach me a recipe?'],
    herbs: ['What’s that by the window?'],
    real: ['Are you real?', 'How old are you?', 'Do you remember me?'],
    how: ['How was your day?'],
    thanks: ['Thanks Maya, that was lovely'],
    bye: ['okay bye then']
  },
  workshop: {
    puncture: ['How do I fix a flat tire?'],
    brakes: ['My brakes are squeaking'],
    buy: ['How much does it cost?'],
    real: ['are you a robot', 'Have we met before?']
  },
  observatory: {
    twinkle: ['Why do stars twinkle?'],
    dark: ['Why is it so dark in here?'],
    past: ['How far away is the nearest star?'],
    orrery: ['Is there life on Mars?'],
    bye: ['Good night, Iris']
  },
  'record-shop': {
    groove: ['How does a record work?'],
    care: ['How do I clean a scratched record?'],
    pick: ['What should I listen to?'],
    real: ['Is this shop real?']
  }
}

/** How the face can be asked about when it is not an order to it, by the group that should answer. */
export const feelings: Record<string, readonly string[]> = {
  happy: ['Are you happy?'],
  sad: ['Are you sad?', 'Why are you sad?', 'Please don’t cry'],
  angry: ['Are you angry?', 'Are you mad at me?'],
  scared: ['Are you scared?', 'Boo!'],
  fears: ['What are you afraid of?'],
  disgusted: ['Yuck!', 'That’s disgusting'],
  love: ['I love you', 'I miss you', 'Do you like me?', 'Will you be my friend?'],
  sleepy: ['Are you tired?', 'Do you ever sleep?'],
  surprised: ['Guess what?', 'Wow!'],
  calm: ['Calm down', 'Relax']
}

/** Every phrase of a table, whatever is expected of it. */
const phrases = (table: Record<string, readonly string[]>): string[] => Object.values(table).flat()
const everyPhrase = (tables: Record<string, Record<string, readonly string[]>>): string[] =>
  Object.values(tables).flatMap(phrases)

export const questionBank = {
  // Simple greetings
  greetings: [
    'Hello',
    'Hi there',
    'Good morning',
    'How are you?',
    'What\'s up?'
  ],
  
  // Information queries
  information: [
    'What is your name?',
    'What can you do?',
    'Tell me about yourself',
    'What are your capabilities?',
    'How can you help me?'
  ],
  
  // Technical questions
  technical: [
    'What is artificial intelligence?',
    'Explain machine learning',
    'What is a neural network?',
    'How does natural language processing work?',
    'What is the difference between AI and ML?'
  ],
  
  // Conversational
  conversational: [
    'Tell me a joke',
    'What\'s your favorite color?',
    'Do you like music?',
    'What do you think about technology?',
    'Can you tell me a story?'
  ],
  
  // Math and logic
  mathLogic: [
    'What is 2 plus 2?',
    'Calculate 15 times 7',
    'What is the square root of 144?',
    'Solve: x + 5 = 10',
    'What is 100 divided by 4?'
  ],
  
  // Follow-up questions (should reference previous context)
  followUp: [
    'Can you explain that more?',
    'Tell me more about that',
    'Why is that?',
    'What else?',
    'Go on'
  ],
  
  // Edge cases
  edgeCases: [
    '', // Empty input
    '   ', // Whitespace only
    'a', // Single character
    'This is a very long question that contains multiple sentences and lots of information to see how the agent handles verbose inputs. It should be able to process this without any issues and provide a coherent response that addresses the main points of the question.',
    '🤖 Can you understand emojis? 👋 🎉',
    'WHAT HAPPENS WITH ALL CAPS?',
    'what about all lowercase with no punctuation'
  ],
  
  // Interruption tests (for barge-in)
  interruption: [
    'Stop',
    'Wait',
    'Hold on',
    'Never mind',
    'Skip that'
  ],

  // What the avatar's body should do
  orders: phrases(orders),
  severalOrders: phrases(severalOrders),
  sceneOrders: everyPhrase(sceneOrders),
  realRoomOrders: phrases(realRoomOrders),
  ordersWithQuestions: orderAndQuestion.map(([text]) => text),

  // Orders by their first words, but only conversation
  nearOrders: [
    'Follow me on social media',
    'Do you follow me?',
    'What should I do if a bear follows me?',
    'Stop by the shop tomorrow',
    'How do I stop a nosebleed?',
    'Wait until you hear this story',
    'Look who is talking',
    'Look, I am busy',
    'Sit tight, the news is coming',
    'Stand by me through thick and thin',
    'Come what may, I will finish it',
    'Come rain or shine, we play football',
    'Back in my day we walked to school',
    'Over there we had a house once',
    'Step by step, please',
    'Take a seat belt with you',
    'Turn the page',
    'Face the facts',
    'Walk the dog before lunch',
    'Dance is my favourite hobby',
    'Wave after wave hit the boat',
    'Point taken',
    'Don’t jump to conclusions',
    'Can you keep a secret?',
    'I wish it were summer',
    'Do squats help?',
    'Peace and quiet would be nice',
    'Spin me a yarn',
    'Read between the lines',
    'Help yourself to a biscuit',
    'I told him to sit down and be quiet',
    'My knees hurt when I stand up',
    'The sign said “stop”',
    // About what is in the scenes
    'Play it by ear',
    'Light a fire under him',
    'My lamp is broken',
    'I play the radio at work',
    'The planets are aligned',
    'She broke the record in the long jump',
    'Put the brakes on that idea',
    // In somebody's own room
    'Follow me to the letter',
    'Come to the party with me on Friday',
    'Come to my place for dinner',
    'Get off the phone',
    'Sit on the fence',
    'You’re way too clever for that',
    'A lot closer to the truth'
  ],

  // Orders that were taken back before they were finished
  changesOfMind: [
    'Walk left, never mind.',
    'Come here. Actually, no.',
    'Follow me. Actually, don’t.',
    'Dance for me. I changed my mind.',
    'Take a bow, oh, forget it.',
    'Wave. On second thoughts, no.',
    'Sit down… no, cancel that.'
  ],

  // More than one breath, with an order nowhere in it
  longInput: [
    'So yesterday I was at the station, and the train was late, and a man told me to follow him to the other platform, and I said no, I would rather wait here and read, and in the end we both missed it.',
    'I want to come here again next summer with my sister and her children, sit down by the water, look around the old town, and turn the whole thing into a holiday that nobody forgets.',
    `Please ${'really '.repeat(90)}come here.`,
    'a'.repeat(700),
    'Come here. '.repeat(60)
  ],

  // Words the scripted replies know, in a sentence about something else
  unrelated: [
    'Tell me about this jacket.',
    'Where’s the conference room?',
    'Print hello world in red letters',
    'Who are you voting for in the election?',
    'How old are you supposed to be to rent a car in Spain?',
    'How do I walk a dog that pulls on the lead?',
    'Is it safe to eat raw mushrooms from the forest?',
    'Are you angry about the new parking rules in town?',
    'My sister told me a joke about a horse at dinner yesterday',
    'What is your name for this kind of cheese in France?',
    'The weather ruined our picnic and then the car broke down',
    'What can you do with stale bread and two eggs?',
    'Thanks to the rain, the match was cancelled',
    'How do I say goodbye to a colleague who is retiring?',
    'Translate good morning into Finnish for my neighbour',
    // Each has a word that is a request, a remark or a greeting when it stands alone
    'Does tea help?',
    'Help is on the way',
    'My private school',
    'The film was boring',
    'My stupid neighbour',
    'This umbrella is useless',
    'My test went well',
    'I ate a banana',
    'My dog can talk',
    'Birds sing',
    'Babies cry',
    'The soup was great',
    'That’s not cool',
    'My amazing sister',
    'The good doctor',
    'My right shoe',
    'Nothing works',
    'More cheese',
    'A random thought',
    'My morning run',
    'A surprise party',
    'I relax outdoors',
    'Gross income',
    'Count Dracula',
    'Times have changed',
    'The time flew',
    'I have a date tonight',
    'The puzzle is finished',
    'In fact she left',
    'We watched a story',
    // Each has a word that is one letter away from such a word
    'Do you sweat?',
    'Do you have menus?',
    'Are the chairs yours?'
  ],

  // Conversation, by the group of the scripted replies that should answer
  smallTalk: phrases(smallTalk),
  feelings: phrases(feelings),
  nothingHere: phrases(nothingHere),
  hostQuestions: everyPhrase(hostQuestions)
}

/**
 * Get all questions from a specific category
 */
export function getQuestionsFromCategory(category: keyof typeof questionBank): string[] {
  return questionBank[category] || []
}

/**
 * Get all questions from all categories
 */
export function getAllQuestions(): string[] {
  return Object.values(questionBank).flat()
}

/**
 * Get a random question from a category
 */
export function getRandomQuestion(category?: keyof typeof questionBank): string {
  if (category) {
    const questions = questionBank[category]
    return questions[Math.floor(Math.random() * questions.length)]
  }
  
  const allQuestions = getAllQuestions()
  return allQuestions[Math.floor(Math.random() * allQuestions.length)]
}

/**
 * Expected response patterns for validation
 */
export const expectedPatterns = {
  greetings: /hello|hi|hey|greetings|good\s+(morning|afternoon|evening)/i,
  information: /i\s+am|my\s+name|i\s+can|help|assist/i,
  technical: /ai|artificial\s+intelligence|machine\s+learning|neural|network|algorithm/i,
  conversational: /think|believe|feel|enjoy|like/i,
  // Asked to talk in sentences, the model may write a number out: "Two plus two is four."
  mathLogic: /\d+|equals|result|answer|solution|\b(?:four|five|twelve|twenty|hundred)\b/i
}
