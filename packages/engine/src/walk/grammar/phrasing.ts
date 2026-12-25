/**
 * The words around an order: how much, how it is opened, softened and closed, how it is taken back, and where
 * the next sentence starts.
 */
import type { Action } from './orders.ts'

const numbers = (
  'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen ' +
  'eighteen nineteen twenty'
).split(' ')
/** Speech is written down as "take to steps back" and "for steps", too. */
const homophones: Record<string, number> = { to: 2, too: 2, for: 4 }
export const howMany = `(half an?|another|an?|${numbers.join('|')}|(?:to|too|for)(?= )|a couple(?: of)?|a few|several|some|\\d{1,3}(?:\\.\\d+)?)`
/** "Two", "a couple of", "half a", "3". */
export const numberOf = (words: string) => {
  const word = words.toLowerCase()
  if (/^half/.test(word)) return 0.5
  if (/couple/.test(word)) return 2
  if (/few|several|some/.test(word)) return 3
  return homophones[word] ?? (numbers.includes(word) ? numbers.indexOf(word) + 1 : Number(word) || 1)
}
export const span = `${howMany} ?(seconds?|secs?|moments?|minutes?|mins?)`
export const secondsOf = (count: string, unit: string) =>
  Math.round(
    Math.max(1, Math.min(300, numberOf(count) * (/^mi/i.test(unit) ? 60 : /^mo/i.test(unit) ? 3 : 1)))
  )
/** "A bit", "just a little", "slightly". */
export const bit =
  '(?:(?:just )?(?:a )?(?:(?:little|tiny|wee) )?bit|(?:just )?a (?:little|touch|tad)|slightly)'
/** By how much: "a lot closer", "way too big". */
export const much = `(?:${bit}|a lot|lots|much|even|still|way|far)`
/** "A moment", "one second". */
export const moment = '(?:(?:just )?(?:a|one) (?:moment|minute|min|second|sec))'

/** Nothing more is said, for words that are part of many a sentence. */
export const alone = '(?=(?:,? (?:please|now|then|ok(?:ay)?|thanks|thank you))*[\\s.!?]*$)'

/** Gestures by the word for having done one. */
export const nouns = {
  wave: 'wave',
  bow: 'bow',
  curtsy: 'bow',
  nod: 'nod',
  dance: 'dance',
  jig: 'dance',
  clap: 'clap',
  cheer: 'cheer',
  shrug: 'shrug',
  salute: 'salute',
  stretch: 'stretch',
  spin: 'spin',
  twirl: 'spin',
  pirouette: 'spin',
  pose: 'pose',
  jump: 'jump',
  hop: 'jump',
  gasp: 'gasp',
  yawn: 'yawn',
  squat: 'squat'
} as const
const noun = `(?:${Object.keys(nouns).join('|')})(?:s|es)?`
/** What people ask for by its name alone, and refuse with a "no" or a "stop" before it: "no dance for me". */
const unwanted = (more: string) =>
  `(?:(?:an?|the|any|some|more|your|that|this|little|bit of) )*(?:${noun}|(?:\\w+ )?tours?|walks?|high[- ]?fives?|handshakes?${more})` +
  '(?:,? (?:please|thanks?(?: you)?|today|now|yet|again|(?:in )?here|for (?:me|us|today|now)))*(?=[\\s,.;!?]*$|[,.;!?]| (?:and|but|just)\\b)'
export const refused = new RegExp(`^${unwanted('')}`, 'i')
/** The same with what is not of its own doing: a stop does not end that, and "enough music" may be a remark. */
const none = `(?! ${unwanted('|music|lights?|help')})`
/** Praise for what people also ask for by its name: "great tour!", "nice moves". "Nice music, please" does ask. */
const praised =
  '(?!(?:\\w+ )*\\w+,? please[\\s.!]*$)' +
  unwanted('|music|songs?|tunes?|lights?|moves?|runs?|smiles?|drinks?|help')
/** Words that stop it by themselves. "No stop, please!" refuses nothing called a stop. */
const halts = '(?:stop|stay|wait|enough|freeze|halt|quiet|shush|hush)\\b'

/** Where a courtesy ends. "Thanks for that dance" and "nice to see you dance" go on, and ask for no dance. */
const over = '(?=[,;]| (?:now|and|but|please|can|could|would|will)\\b)'

/** One of these at the start, and whatever separates it from the rest. */
const opens = (words: readonly string[]) => new RegExp(`^(?:${words.join('|')})\\b[ ,.!:;-]*`, 'i')

/** Ways to ask rather than to tell. What follows is the order. */
export const politeAsk = opens([
  '(?:would|do) you mind|mind(?= \\w+ing\\b)',
  'would you (?:like|care) to',
  '(?:(?:do )?you )?want to',
  "why (?:not|don't you)",
  '(?:do you think|i wonder if|i was wondering if|is there any (?:chance|way)|any chance) you (?:can|could|might|would)',
  '(?:is|would) it (?:be )?(?:possible|ok(?:ay)?|all ?right) for you to',
  'would you be (?:so kind as|(?:kind|good) enough) to',
  'are you able to',
  'how about (?:you(?= \\w)|(?=\\w+ing\\b))',
  '(?:can|could|may) i (?:ask|get) you to',
  // "Can you walk?" wants an answer.
  "(?:can|could|will|would|won't|can't|couldn't) you(?! walk[\\s.!?]*$)",
  'if you (?:can|could|would)(?: just| please)?(?= \\w)',
  // "Let's dance" is a dance. "Let's go home" and "let's move on" are about the visitor's day.
  "(?:let(?:'s| us)|(?:can|could|shall|should|will|why don't|how about) we)(?! (?:go (?:back )?home|(?:go|move) (?:forwards?|on(?! to\\b))|move(?=[\\s.!?]*$))\\b)"
])

/** What people put before an order without meaning anything by it. */
export const opener = opens([
  // "Good" by itself is praise.
  `good (?:morning|afternoon|evening)|nice to (?:meet you|see you(?=(?: too| again)?(?:[.!]|${over})))(?: too| again)?`,
  // A yes, and a word of praise. "Yes, right" agrees, and "great dance" is a compliment.
  '(?:(?:o+|a)h+|ok(?:ay)?|yes|yeah|yep|yup|sure)(?![ ,]+right[\\s.!?]*$)',
  'al(?:l )?righty?',
  'right(?: then)?(?=[ ,.!]+\\w)',
  `(?:good|great|perfect|cool|nice|fine|lovely|excellent|brilliant|awesome|wonderful|well done)(?: (?:job|one|work|${praised}))?(?! ${noun}\\b)`,
  // "Thanks!" by itself is answered.
  `(?:thanks|thank you|cheers)(?: (?:so|very) much)?(?: for(?: [\\w']+){1,5}?${over})?(?![.!?])`,
  // Links. "So you can dance" is a remark.
  'well|now|then|and|but|also|finally|first(?: of all)?|after(?: that|wards?)',
  'so(?! you\\b)',
  'next(?=, (?!please)| (?:the|that|this|to)\\b)',
  // Calls.
  '(?:hey|hi|hello|yo)(?: (?:there|you|buddy|mate|again))?|you there',
  '(?:my )?(?:dear|darling|honey|sweetheart)',
  'excuse me|pardon me|listen|look|you know what|by the way',
  '(?:come|go) on(?: then| now)?',
  // Softeners.
  "(?:pretty )?please|just|kindly|maybe|perhaps|possibly|like|actually|(?:(?:i'm|i am) )?(?:so |very )?sorry",
  'i (?:mean|meant|think|guess)',
  // "I said sit down." In "I said sit down and he sat down" somebody tells a story.
  'i said(?= (?:(?!(?:and|but|he|she|they|we|him|her|them)\\b)\\S+ ?){1,7}$)',
  "i(?: told|'m telling| am telling| asked) you to(?= (?:stop|be quiet|shut up|wait|stay)\\b[^,.;]{0,25}[.!]*$)",
  'do me a favou?r(?: and)?',
  'go ahead and|feel free to',
  "(?:remember|be sure|make sure|don't forget) to",
  '(?:start|try)(?: to\\b|(?= \\w+ing\\b))',
  'keep(?= (?:(?:danc|wav|clapp|spinn|jump)ing\\b|(?:go|walk|mov)ing (?:to|towards?|left|right|round|around|forwards?|ahead|straight)\\b))',
  "i(?:'d| would) (?:like|love)(?: it if you (?:could|would)| (?:for )?you to)",
  'i (?:want|need) you to',
  // "Let me see you dance" is a dance. "Let me see you again" is not a request for the last one.
  "(?:let me|let's|can i|could i|i want to|i(?:'d| would) (?:like|love) to) (?:see|watch) you(?= (?!again\\b)\\w)",
  '(?:show (?:me|us)|let me see) how (?:you|to)(?! stop\\b)',
  'you (?:can|could|should|may|might|must|need to|have to)',
  "(?:when|once|as soon as) you(?:'re| are|'ve| have) (?:done|finished|ready|(?:got )?there|arrived)",
  "if you (?:(?:can|could|would)(?=,)|like|want|please|(?:do not|don't|wouldn't) mind)",
  // "No tour, just follow me." "Never mind the lamp, go to the window."
  `(?:no|not|never ?mind|forget) (?:(?:an?|the|any|more|your|that|this) |(?!(?:no|way)\\b|${halts}))\\w+(?=, \\w)`,
  // What comes before a second thought. "No music please" is one thing, and the opposite of "music please".
  `no(?:pe)?(?=[,.!]| (?:(?:no|don't)\\b|${halts})|${none} (?!\\w+ (?:please|thanks|thank you|today|now)\\b)\\w+ \\w)`,
  'no (?:problem|worries)',
  'not (?:there|here|that way|that one|like that|now)|wrong one',
  `never ?mind${none}|forget (?:it|that)|scratch that|on second thoughts?`
])

/** What people cry out before a stop: "God, stop!" Before anything else it is only talk: "wow, dance music". */
export const cry = opens([
  '(?:ha){2,}h?|(?:ha )+ha|lol|omg|a{2,}h+|o+w+|ouch|ugh+|e+w+|eek|yikes|wh?oops(?:ie)?|oops(?:ie)?|wow|a+r+g+h+',
  '(?:whoa+h?|woah+)(?: there)?',
  '(?:oh )?(?:my )?(?:god|gosh|goodness)(?: me)?|jesus|christ|damn(?: it)?|dammit|bloody hell|hell',
  "for (?:(?:god|heaven|goodness|christ|pete)(?:'?s)?|crying out loud|the love of god)(?: sake)?",
  "seriously|honestly|dude|man|bro|guys|enough|no more|(?:i'm|i am) (?:serious|warning you|begging you)|i beg you"
])

/** "Go and sit", "come and dance": the walk goes without saying. */
export const goAnd =
  /^(?:(?:go|come)(?: over)?(?: and)? (?=(?:sit|stand|wait|dance|turn|switch|light|play|start|put|take|get|grab|fetch|touch|stretch|jump|wave|bow|hide|join|meet|walk|point|have|find|smell|spin)\b)|go(?: over)?(?: and)? (?=say\b))/i

/** Words that end an order without changing it. */
export const tail = new RegExp(
  '^[, ]*\\b(?:' +
    [
      'please',
      'now',
      'right (?:now|away)',
      'right this (?:second|minute|instant)',
      'straight away',
      'immediately',
      'at once',
      'already',
      'any ?(?:more|longer)',
      'for (?:me|us|everyone|everybody|now|fun|the camera|(?:a|one) (?:bit|while)|(?:a|the|this|our) (?:photo|picture|selfie|video))',
      `for ${span}`,
      moment,
      'with me',
      'a (?:little )?bit',
      'a little',
      'thanks',
      'thank you',
      'ok(?:ay)?',
      'again',
      'instead',
      'over there',
      'together',
      'everyone',
      'everybody',
      '(?:my )?(?:friend|dear|darling|mate|buddy|pal)',
      '(?:my )?(?:love|honey|man|dude|you)(?=\\s*(?:[,.!?]|$))',
      'if you (?:can|could) (?:hear|see) me',
      'if you (?:understand|agree)',
      "if you (?:can|could|like|want(?: to)?|please|will|would|(?:do not|don't|wouldn't) mind)",
      "if (?:that|it)(?:'s| is) (?:ok(?:ay)?|all ?right|fine|possible)(?: with you)?",
      "when you(?:'re| are) ready",
      '(?:when|where|how)(?:ever)? you (?:can|like|want)(?=\\s*(?:[,.!?]|$))',
      'but not too (?:close|far|fast|slow(?:ly)?)',
      // "Stand there, where I'm pointing."
      "(?:right )?where i(?:'m| am) (?:pointing|standing|sitting)",
      // What it is for: "step back so I can see you", "smile while I take a photo".
      '(?:so (?:that )?(?:i|we) (?:can|could)|while (?:i|we) (?:take|film|record)) [^,.;:!?]+',
      `or (?:something|whatever)${alone}`,
      `(?:will|would|can|could|won't|can't) you${alone}`,
      `(?:then|too|as well|first|actually|though|i said|(?:right |over |in )?here|(?:right )?there)${alone}`
    ].join('|') +
    ')\\b',
  'i'
)
const swift = 'quick(?:ly|er)?|fast(?:er)?|briskly|in a hurry|hurry(?: up)?'
const gentle =
  'slow(?:ly|er)?(?: (?:and|but) (?:easy|steady|sure|gentle|careful(?:ly)?))?|carefully|gently|quietly|softly'
/** "Go to the window as fast as you can." Not "come here, slow down", nor "come here, quick question". */
export const adverb = new RegExp(
  '^[, ]*\\b(?:but )?(?:(?:very|really|real|super|so|nice and|as|a (?:little )?bit|a little|more) )*' +
    '(?!(?:quick|fast|slow) (?:question|one|thing|word|note|favou?r|chat|story|joke|dance|song|check)\\b)' +
    `(?:(${swift})|(?:${gentle}))(?: as (?:you can|possible))?\\b(?! down\\b)`,
  'i'
)
/** "Spin around three times." */
export const times = new RegExp(
  `^[, ]*\\b(?:(once|twice)|${howMany} (?:more )?times|(again and again|over and over))\\b`,
  'i'
)
/** "Come here in a minute." */
export const later = new RegExp(`^[, ]*\\b(?:in|after) ${span}\\b`, 'i')

/** Where a walk can go, to tell "run to me" from "run the tap". */
const somewhere =
  '(?! away with)(?= (?:to|towards?|over|back|away|here|there|around|round|with|after|in (?:a )?circles?|up|down|along|forwards?|ahead|left|right|by|behind)\\b)'
const walks = '(?:walk|go|move|come|step|head|follow)(?: (?:me|back|over))?'
const some = '(?:(?:a (?:little )?bit|a little|very|more|really) )?'
/** "Run to the window" is "walk to the window", quickly. */
export const manners: readonly [RegExp, string, Action['how']][] = [
  [new RegExp(`^(?:run|dash|rush|hurry|sprint|race|jog)${somewhere}`, 'i'), 'walk', 'quickly'],
  [new RegExp(`^(?:tiptoe|sneak|creep|amble|saunter)${somewhere}`, 'i'), 'walk', 'slowly'],
  [new RegExp(`^(${walks}) ${some}(?:${swift})${somewhere}`, 'i'), '$1', 'quickly'],
  [new RegExp(`^(${walks}) ${some}(?:${gentle})${somewhere}`, 'i'), '$1', 'slowly'],
  [/^(?:quickly|quick)[, ]+(?=\w)/i, '', 'quickly'],
  [/^(?:slowly|carefully|gently|quietly)[, ]+(?=\w)/i, '', 'slowly']
]

/** "Sitting down", after "would you mind" and "while you're", is "sit down". */
export const plainly = (text: string) =>
  text.replace(/^(\w{2,})ing\b/i, (_, stem: string) =>
    /^(?:danc|wav|com|mov|tak|mak|giv|pos|smil|circl|explor|fac|rais|us)$/i.test(stem)
      ? stem + 'e'
      : stem.replace(/([tpngbdm])\1$/i, '$1')
  )

/** Thanks, a word of praise, "now!" or "don't stop!", with nothing in it to answer or obey. */
export const pleased =
  /^(?:(?:(?:that(?:'s| is| was)|you(?:'re| are)) )?(?:(?:so|very|really|just) )?(?:please|thanks?(?: you)?(?: (?:so|very) much)?|nice(?: one| work| moves)?|great(?: job)?|good(?: job| one| work)?|lovely|cool|awesome|wonderful|amazing|brilliant|beautiful|perfect|excellent|fantastic|bravo|wow|yay|well done|ok(?:ay)?|(?:right )?now|at once|(?:do not|don't) stop)[\s,.!]*)+$/i

/** A change of mind. It can come after the question too, in the same final transcript. */
export const retraction = new RegExp(
  '(?:^|[.!?;,]\\s*)(?:(?:actually|please|wait|sorry|oops|but|oh|on second thoughts?)[,\\s.!?]+){0,3}(' +
    [
      'no\\b(?! (?:one|body|problem|worries|matter|way|doubt|need|hurry|rush)\\b)',
      "(?:do not|don't)(?=\\s*(?:[.!?,]|$)|\\s+(?:do|move|come|walk|go|follow|bother|sit|stand|wave|dance)\\b)",
      'never ?mind\\b',
      'never(?=\\s*(?:[.!?,]|$))',
      'instead(?! of\\b)\\b',
      'cancel(?=\\s*(?:[.!?,]|$)| (?:that|it)\\b)',
      'stop\\b',
      'hold on\\b',
      'forget (?:it|that)\\b',
      'scratch that\\b',
      "(?:i|i have|i've) changed my mind\\b"
    ].join('|') +
    ')',
  'i'
)
/** What is left of the change of mind before its new order: "never mind, the lamp". */
export const takenBack =
  /^(?:[\s,.;:!?-]+|(?:never ?mind|scratch that|cancel (?:that|it)|forget (?:it|that)|(?:i|i've|i have) changed my mind)\b)+/i
/** A slip put right: "to the window, sorry, the stove". On their own these words take nothing back. */
export const slip =
  /^(?:no|oh|wait|sorry|oops|actually|(?:or )?rather|i meant? to say|i meant?|make (?:that|it)|correction)\b[, .!]*/i
/** The few things that take a stop back. "Stop! Don't move." is a stop said twice. */
export const unstop =
  /\b(?:never ?mind|scratch that|cancel that|forget (?:it|that)|(?:i|i've|i have) changed my mind|keep going|carry on)\b/i

/** What was not meant, next to what was: "go to the window, not the stove", "go left, not right". */
const notIt =
  '(?:(?:and|but) )?(?:not|instead of|rather than) (?:(?:to|at|on|in|by|near|beside|behind|next to) )?' +
  "(?:(?:the|that|this|my|your) (?!only\\b)[\\w'-]+(?: (?!(?:and|then|but)\\b)[\\w'-]+){0,2}|left|right|there|here|me)" +
  '(?=\\s*(?:[.!?,;]|$)| (?:and|then|but)\\b)'
export const notThat = new RegExp(`^[, ]*${notIt}`, 'i')
/** "The chair, not the bench!", to somebody on the way to the bench. */
export const thisNotThat = new RegExp(
  `^((?:(?:to|at|on|by) )?(?:the|that|this|my|your) [\\w' -]+?),? ${notIt}[\\s.!]*$`,
  'i'
)
/** Before an order that is refused: "don't go to the stove". "Don't stop the music" wants more of it. */
export const never = /^(?:do not|don't)(?: you)?(?: (?:dare|ever))? (?!stop\b)/i
/** For how long it is refused: "don't light the stove yet". */
export const notYet =
  /,? (?:yet|again|any ?more|for now|right now|just now|please)(?=\s*(?:[.!?,;]|$)| (?:but|just)\b)/i
/** Where what is wanted instead begins: "don't sit down, come here". "Don't sit down and wait" refuses both. */
export const rather = /(?:[,.;:!?-]|\b(?:but|just))\s*$/i

/** "Stop talking and listen to me" is all one wish. */
export const listening =
  /^(?:just |please )*listen(?: (?:up|to me|for (?:once|a (?:bit|while|(?:moment|minute|second|sec)))|please|now|instead))*[\s.!]*$/i

/** Where a clause ends: at a comma, a full stop, or a word that joins two of them. */
export const boundary =
  /^(?:\s*([,;:.!?]+|-+(?= ))\s*| +(?:and|then|(while)|so(?= (?:that )?(?:i|we|you|he|she|they|it)\b)) +)(?:(?:and|then|so) +)?(.+)$/i

/**
 * How a new sentence starts, for speech that is written down without commas: "sit down you look tired". "I" and
 * "she" can only begin one. "You", "it" and "what" may still belong to what came before, so they need their verb.
 */
export const sentence = new RegExp(
  '^(?:' +
    [
      '(?:i|we|he|she|they)\\b',
      "(?:you|it|that|this|there|here|what|who|where|why|how|when)(?:'(?:s|re|ve|d)| (?:is|are|was|were|do|does|did|has|have|had|can|could|will|would|should|must|might|may|looks?|seem|need|know|want|always|never|really|just|(?:don|can|won|didn|isn|aren)'t))\\b",
      '(?:is|are|am|was|were|do|does|did|can|could|will|would|should|have|has) (?:i|you|we|he|she|it|they|that|this|there)\\b',
      "(?:tell|give|let|help) (?:me|us)\\b|let's\\b"
    ].join('|') +
    ')',
  'i'
)
/** "Turn left and you'll see it" is how to get to the station. */
export const consequence = /^you(?:'ll| will| can't miss| cannot miss)\b/i
const others = '(?:him|her|them|everyone|everybody|(?:the|my|his|her|our|their) \\w+)'
const speaker = `(?:he|she|they|we|people|somebody|someone|(?:the|my|his|her|our|their) \\w+ \\w+|${others})`
const saidSo =
  '(?:said|says?|shouted|yelled|cried|whispered|told (?:me|him|her|us|them)|ke(?:eps|pt) (?:saying|shouting|yelling|repeating))'
/** Nothing more to it: "he said", and not "he said it was late". */
const said = `${saidSo}(?=[\\s.!?]*$|[.!?,] | (?:(?:to|at) (?:me|us|${others})|up|down|from|with|again|loudly|softly)\\b)`
/** "Come here, he said." "Sit, said the king." In "tell me what he said" nobody is quoted. */
export const reported = new RegExp(
  `(?:^|[,.!?] *|\\b(?!(?:what|that|which|who|how|where|when|why|if|something|anything|everything|nothing|things?|words?|like|as|all)\\b)[\\w']+ )${speaker} ${said}|` +
    `^(?!(?:i|you|we|as|like|what)\\b)\\w+ ${said}|^(?!say\\b)${saidSo} (?:${speaker}\\b|\\w+[\\s.!?]*$)|` +
    `^i (?:suppose|told ${others})[\\s.!?]*$`,
  'i'
)

/** "Sit, I say, and he sits", in the middle of a story. "Come here, I said!" insists. */
export const retold = /^i (?:say[,.]|(?:said|thought|shouted|yelled|cried|whispered),) \w/i

/** Starts of a question or a request, to tell "take a walk and tell me" from "take a walk, that's my advice". */
export const asks =
  /^(?:what|why|how|when|where|who|whom|whose|which|is|are|am|was|were|do|does|did|can|could|will|would|should|may|might|has|have|had|tell|show|explain|describe|let|give|sing|say|read|help|teach|remind|make|find|play|talk|introduce|name|list|compare|count|i|i'm|i've|i'd|we|you)\b/i

const auxiliary =
  "(?:is|are|am|was|were|do|does|did|has|have|had|can|could|will|would|should|may|might)(?:n't)?"
const verb = `(?:${auxiliary}|can't|won't|needs?|wants?|likes?|loves?|looks?|sounds?|feels?|hurts?|makes?|takes?|comes?|came|keeps?|just)`
/**
 * A statement of its own: "dinner is ready", "my mum is watching", "that looks fun", and as good as one: "don't be
 * shy". Not "that way", and not the rest of a list: "dance, music and art are my life".
 */
export const states = new RegExp(
  '^(?:(?:and|but|because|so|oh|well|sorry)[, ]+)*' +
    `(?![\\w']+ (?:and|or)\\b)(?:(?:i|we|you|he|she|it|they|there|don't be)\\b|(?:(?:my|our|the) )?[\\w']+'(?:s|re)\\b|(?:[\\w']+ ){1,4}?${verb}\\b)`,
  'i'
)
/** Why an order is given, whatever it is: "that's too fast", "it's for my mum", "my son wants to see it". */
export const reason = /\btoo \w|\bfor my\b|\bwants? to (?:see|watch|film)\b/i
/** No mere word: "dance, please", "wave once more". "Again" by itself may be one. */
export const wished = /\bplease\b|\w,? (?:again|(?:one|once) more)\b/i
const itIs = (tense: string) => `^(?:that|it|this)(?:${tense})(?: (?:just|only|also|really|still))? `
/** What a moment is, and not a word: "it's my birthday", "this is a photo", "that's an order". */
const occasion =
  '(?!.*\\b(?:\\w*day|first|last|favou?rite|party|wedding|pity|photo|picture|video|selfie|order)\\b)'
/**
 * What is said about the words rather than about the order: "dance. It's my life", "relax. It was only a joke".
 * "Relax, it's only a mouse" says why.
 */
export const comment = new RegExp(
  `${itIs("'s| is| was")}(?:(?:my|your|his|her|their|our|the)\\b${occasion}|what|how|why|all\\b)|` +
    `${itIs(' was')}an?\\b${occasion}`,
  'i'
)
/**
 * What people ask for by its name alone they also talk about: "music. It keeps me young", "dance, everybody needs
 * it", "a tour. It's a French word". Only how things are now is a reason there: "light. It's dark in here".
 */
export const topic = new RegExp(`^${unwanted('|music|lights?|laughs?|smiles?')}$`, 'i')
export const ofTopic = new RegExp(
  '^it (?!(?:is|looks?|sounds?|feels?|gets?|hurts?|needs?|has|will)\\b)\\w|\\bit[\\s.!]*$|' +
    `${itIs("'s| is")}an?\\b${occasion}`,
  'i'
)

/** Something to say, which can be done along with something to do. */
export const telling =
  /^(?:(?:tell|read|sing|give) (?:me|us)|sing|say (?:hello|hi|hey|goodbye|bye|cheese|something)|talk|introduce yourself|explain|describe|teach (?:me|us))\b/i
/** What people say to the avatar next to an order: a question, or a request. "Add the rice" is part of a recipe. */
export const talks = new RegExp(
  '^(?:(?:and|but|so|oh|well|ok(?:ay)?)[, ]+)*' +
    `(?:what|why|how|when|where|who|which|${auxiliary} (?:i|we|you|he|she|it|they|there|that|this|any(?:one|body))|` +
    '(?:is|are|was|were|does|did|can|could|will|would|should) (?:the|my|our|your|his|her|their)|' +
    '(?:tell|show|give|help|let|teach|remind) (?:me|us)|look|listen|guess|remember|say|sing|talk|explain|describe|introduce)\\b',
  'i'
)

/** A question that wants more than a yes, at the end of what was said. */
export const wondering = /\b(?:what|which|how|where|who|when)\b[^.!]*\?["')]*$/i
/** Its answer, guessed by whoever asked: "what makes you happy? Music?" Not "what's that noise? Can you stop it?" */
export const guess = /^(?![^.!?]*\b(?:(?:can|could|will|would|may|shall) (?:you|we|i)|please)\b)[^.!?]*\?/i

const theySay =
  '(?:sa(?:id|ys|ying)|t(?:old|ells|elling)|ask(?:ed|s)|shout(?:ed|s)|yell(?:ed|s)|whisper(?:ed|s)|repl(?:ied|ies)|' +
  "answer(?:ed|s)|warn(?:ed|s)|wr(?:ote|ites)|goes like|(?:it|is|was|are|were|'s) called|(?:they|people|always|used to) say)" +
  `(?: (?:(?:to|at) )?(?:me|us|you|${others}))?` +
  '(?: (?:it|this|one|two|three|several|the|same|following|something|things?|words?|loudly|again|always|once|every|all|day|time))*' +
  '[.,:;!?]*$'
/**
 * What leads up to somebody else's words: "then he told me", "my sister was like", "what does the sign say?", "she
 * had one rule", "my advice is", or a quotation that is not closed yet. After "he said he likes it" it is the visitor
 * who goes on, and "I told you" is no quotation at all.
 */
export const quoting = new RegExp(
  '^[^"]*"(?:[^"]*"[^"]*")*[^"]*$|“[^”]*$|' +
    '\\b(?:do|does|did|would) (?:(?!(?:i|you|we)\\b)(?:\\w+ ){1,4}say|(?!(?:i|you|we|it|that|this)\\b)(?:\\w+ ){1,4}mean)\\b[^.!?]*\\?$|' +
    '\\b(?:rules?|motto|saying|lyrics|title|chorus|one step forwards?|\\w+ (?:one|two|three|the|this|his|her|last|first|famous) (?:lines?|words?))[.:!?]*$|' +
    `\\b(?:told|(?:keep|kept|always) tell(?:ing)?|asked|said to|(?:shouted|yelled|whispered) (?:at|to)|(?:one thing|words?)(?: to say)? (?:to|for)) (?:myself|${others})[.,:;!?]*$|` +
    '\\b(?:was|were) (?:shouting|yelling)[.,:;!?]*$|' +
    '(?:^|[,.!?] |\\b(?:and|then|so) )(?:i (?:thought|shouted|yelled|cried|whispered)|(?:he|she)(?: just)? goes)[,:]*$|' +
    "\\b(?:there|it|that)(?:'s| is| was) an? (?:\\w+ )?(?:sign|button|notice|label)[.,:;!?]*$|" +
    '(?:^|\\s)(?!(?:i|you|we|they|he|she|it|that|this|there) )\\S+ (?:is|are|was|were)[,:]*$|' +
    "(?:\\b(?:am|is|are|was|were)|'(?:m|s|re)) (?:(?:just|all|so) )?like[,:]*$|" +
    "\\b(?:i|he|she|we|they)(?: (?:am|is|are|was|were)|'(?:m|s|re)) all[,:]*$|" +
    `^(?!(?:.*\\W)?(?:i|you|we)(?:'\\w+)? (?:\\w+ )?${theySay}).*\\b${theySay}`,
  'i'
)

const openly = '^(?:(?:oh|ah|well|ok(?:ay)?|hey|hi|hello|sorry|but|and|so|now|wow|yes|no)[, ]+)*'
const thing = '(?:some|every|any|no)(?:one|body|thing)'
/** A remark before an order, up to its comma: "I can't hear you, come closer". It says how something is. */
export const remark = new RegExp(
  `${openly}(?:i|you|we|they|he|she|it|that|this|there|here|${thing}|` +
    '(?:my|your|our|the|that|this) (?:\\w+ ){0,2}?\\w+)' +
    "(?:'(?:m|re|s|ve)|'ll be| (?:am|are|is|was|were|will be|(?:ca|do|did|does|have|has|is|are|was|were|could|wo)n't|cannot|" +
    'have|has|need|want|love|like|hate|feel|think|know|looks?|sounds?|seems?|smells?|hurts?))\\b' +
    '(?!.*\\bto (?!(?:show|tell|ask|see|hear|talk|be|know|me|you|us|the|my|your|this|that|a)\\b)\\w)',
  'i'
)
/**
 * Any other statement: "dinner's ready, come here", "I dropped my glasses, don't move". Its verb may belong together
 * with those after the comma: "I get up, stretch and look outside", "I like to sit, stand and walk".
 */
export const statement = new RegExp(
  `${openly}(?:(?:i|you|we|they|he|she|it|that|this|there|here|${thing}|let me)\\b|` +
    "(?:my|your|our|his|her|their|the|that|this|an?) (?:[\\w']+ )+[\\w']+|" +
    "(?!(?:what|who|where|when|why|how|which)\\b)(?:[\\w']+ ){0,2}[\\w']+(?:'s| (?:is|are|was|were|has|have|will))\\b|" +
    "don't (?:be|worry|cry)\\b|what an? |(?:what|where|why|how) .*\\byou\\b)",
  'i'
)
/** An order that is only for some other time: "when it gets dark, turn on the lamp". */
export const unfinished = /\b(?:if|when(?:ever)?|until|unless|before|after|while|once|than|as soon as) /i
/** What somebody else does or says, which may be a story: "she looked at me, come here". */
export const theirs = new RegExp(
  `${openly}(?:they|he|she)\\b|(?:^|(?:^|\\s)(?!(?:i|you|we) )\\S+ )(?:sa(?:id|ys|ying)|t(?:old|ells|elling)|ask(?:ed|s)|remind(?:ed|s))\\b`,
  'i'
)
/**
 * A remark that what follows belongs to, because it says what that is: "that's all we did, sit and wait", "the idea
 * is simple, stand up and walk away", "I hate that phrase, calm down", "my dog knows two tricks, sit and stay".
 */
export const explained = new RegExp(
  "\\b(?:that|this|it)(?:'s| is| was) (?:all|what|how|why|the \\w+ (?:thing|way|part|trick)) (?=\\w)|" +
    '\\bcalled (?:the|an?)\\b|\\bhow it (?:is|was|goes|works)$|\\b(?:simple|easy|clear|like (?:this|that)|say|kidding|joking)$|' +
    '\\b(?:that|this|the|my|his|her) (?:\\w+ )?(?:word|phrase|expression|line|saying|trick|joke|answer|advice)s?\\b|' +
    "\\b(?:there|it)(?:'s| is| was) an? (?:\\w+ )?(?:song|dance|game|move|trick|joke)\\b|" +
    '\\b(?:one|two|three|four|five|same) (?!(?:minute|second|hour|day|week|month|year)s?\\b)\\w+(?: (?:i|you|we) \\w+)?$',
  'i'
)
/** A stop at the very end, and all that was said before it. */
export const atLast =
  /^(.+?)[,;:!]+ ((?:(?:please|just|now) )*(?:stop|freeze|halt|shut up|quiet|(?:be|keep) quiet|(?:hold|hang) on|hold (?:it|still)|wait(?= \w)|stay (?:t?here|put|where you are)|(?:don't|do not) move)\b.*)$/i
/** "It's dark in here can you light the lamp", up to its request. In "how fast can you run" there is none. */
export const lead =
  /^(?!(?:how|what|where|when|why|who|which|if)\b).{2,160}?\b(?!(?:how|what|where|when|why|who|which|that|if|whether|and|or|than|as|is|was|the|an?)\b)[\w']+ (?=(?:(?:can|could|would|will) you|please) .)/i
const hold = '(?:wait|hold on|hang on|just a \\w+|one (?:moment|second|sec|minute))(?: a \\w+)?'
/** "It was in May. No, wait, in June" and "No, stop, eleven": a slip put right. "Wait, I'm coming" is a stop. */
export const pausing = new RegExp(
  `^(?:(?:(?:no|oh|well|but|and|ah|actually|sorry)\\b[, ]*)+${hold}[.,]|${hold},) ` +
    "(?!(?:i'm|i am|i need|i want|i can't|let me|don't|please|for me)\\b)" +
    `|^(?:no,? )?(?:stop|${hold})[.,] (?:${numbers.join('|')}|\\d+)[\\s.!?]*$`,
  'i'
)

/** Short ways to write, and the apostrophes that people leave out. */
const longhand: Record<string, string> = {
  u: 'you',
  ur: 'your',
  pls: 'please',
  plz: 'please',
  thx: 'thanks',
  gimme: 'give me',
  lemme: 'let me',
  wanna: 'want to',
  cmon: 'come on',
  "c'mon": 'come on',
  "c'mere": 'come here',
  dont: "don't",
  cant: "can't",
  wont: "won't",
  im: "i'm",
  ive: "i've",
  youre: "you're",
  thats: "that's",
  whats: "what's",
  wheres: "where's",
  lets: "let's"
}
const short = new RegExp(`\\b(?:${Object.keys(longhand).join('|')})\\b(?!')`, 'gi')
/** "Its so dark in here", "ill be right back". Without what follows these are words of their own. */
const clipped =
  /\b(?:it(?=s (?:so|too|very|really|just|not|an?|my|the|been|getting|dark|cold|late|loud|time to)\b)|i(?=ll (?:be|go|come|get|see|show|take|tell|have|wait)\b))/gi

const hesitation = /(,?)\s*\b(?:u+[hm]+|e+r+m*|h+m+|mm+)\b(,?)\s*/gi
/** What somebody says twice while they look for the next word: "turn turn it on". "Knock knock" is a joke. */
export const twice = /\b(?!knock\b)([\w']+(?: [\w']+){0,3})(?:,? \1)+\b/gi

/** The words themselves: straight quotes, full words, and no smileys, marks or hesitation around them. */
export const tidy = (text: string) =>
  text
    .replace(/[’‘`]/g, "'")
    // "Can you, um, sit down" has two commas for the "um". One belongs to the sentence.
    .replace(hesitation, (_, before, after) => (before === after ? ' ' : ', '))
    .replace(/^[\s,]+/, '')
    .replace(/…/g, '...')
    .replace(/\p{Extended_Pictographic}|\u200d|\ufe0f|[*_~]/gu, ' ')
    .replace(/(^|\s)(?:[:;]-?[()DPp|/]|<3)(?=\s|$)/g, ' ')
    .replace(/^[\s>]*(["'“(])([^"“”()]+)["'”)]\s*$/, '$2')
    .replace(/ +[-–—/|]+ +/g, ', ')
    .replace(/ +[&+] +/g, ' and ')
    .replace(short, (word) => longhand[word.toLowerCase()])
    .replace(clipped, "$&'")
    .replace(/\s+/g, ' ')
    .trim()
