/**
 * What a visitor can ask the avatar's body to do, read from their finished words.
 *
 * Only final visitor input comes here: a typed message or a finished transcript. Neither a model's
 * reply nor a half-heard phrase may move the avatar. Plain TypeScript with no imports, so the browser,
 * a headset and the local voice server all read the same grammar.
 *
 * Two rules decide every case. A stop is obeyed however it is worded, because standing still is never
 * wrong. Everything else must be a whole clause: "follow me" is an order, "follow me on social media"
 * is conversation and goes to the reply engine untouched.
 */

/** Gestures that can be asked for by name. Every one works on every human avatar. */
export const MOVES = [
  'wave',
  'bow',
  'nod',
  'shake',
  'dance',
  'clap',
  'cheer',
  'shrug',
  'think',
  'salute',
  'stretch',
  'spin',
  'pose',
  'drink',
  'phone',
  'text',
  'read',
  'knock',
  'squat',
  'jump',
  'gasp',
  'whisper',
  'wish',
  'yawn',
  'guns',
  'peace',
  'loosen',
  'scan',
  'amaze'
] as const
export type Move = (typeof MOVES)[number]

/** Looks for the face that can be asked for by name. */
export const FEELINGS = [
  'happy',
  'sad',
  'angry',
  'surprised',
  'scared',
  'disgusted',
  'loving',
  'sleepy',
  'calm'
] as const
export type Feeling = (typeof FEELINGS)[number]

type Order =
  /** Stop walking, talking and gesturing at once. */
  | { do: 'stop' }
  /** Stop walking and stay on this spot. */
  | { do: 'stay' }
  /** Stop talking, and carry on with the rest. */
  | { do: 'quiet' }
  | { do: 'follow' }
  | { do: 'come' }
  /** `metres` when the visitor said how far, here and below. */
  | { do: 'closer'; metres?: number }
  | { do: 'back'; metres?: number }
  /** The way the avatar is facing. */
  | { do: 'ahead'; metres?: number }
  /** A side of the visitor, as the visitor sees it. With a distance, that far across from here. */
  | { do: 'side'; side: 'left' | 'right'; metres?: number }
  /** The avatar's own left or right, or all the way round. By `degrees` when the visitor said how far. */
  | { do: 'turn'; side: 'left' | 'right' | 'around'; degrees?: number }
  | { do: 'face' }
  /** In front of the visitor, face to face. */
  | { do: 'front' }
  /** Behind the visitor, for a picture of the two of them. */
  | { do: 'behind' }
  /** Out of the visitor's way. */
  | { do: 'aside' }
  /** Once round a thing, or in a small circle when none is named. */
  | { do: 'round'; what?: string }
  /** Once round the visitor. */
  | { do: 'orbit' }
  /** To and fro across the visitor's view. */
  | { do: 'stroll' }
  /** To a thing, or only so far toward it. `behind` it as the visitor sees it, or halfway between it and `and`. */
  | { do: 'go'; to: string; metres?: number; behind?: true; and?: string }
  | { do: 'look'; at: string }
  /**
   * Look some way for a moment: the avatar's own left and right, the spot the visitor points at, or the
   * visitor. With `arm`, point there too.
   */
  | { do: 'glance'; way: 'up' | 'down' | 'left' | 'right' | 'there' | 'me'; arm?: true }
  /** `ask` when the visitor wants to know where it is, which the reply engine answers too. */
  | { do: 'point'; at: string; ask?: true }
  /** Walk to a thing, point it out and say what it is. `ask` when the visitor also put a question. */
  | { do: 'show'; what: string; ask?: true }
  /** Walk to a thing and start it or stop it. Without `on`, whichever it is not doing now. */
  | { do: 'use'; what: string; on?: boolean }
  /** Walk to a thing and put a hand on it. */
  | { do: 'touch'; what: string }
  /** Something to be brought over. Nothing here can be carried, so the avatar says so and shows where it is. */
  | { do: 'fetch'; what: string }
  /** Show everything here, one thing after another. With `stops`, so many that have not been shown yet. */
  | { do: 'tour'; stops?: number }
  /** Carry on with the walk that a stop or a question cut short. */
  | { do: 'resume' }
  /** The spot the visitor is pointing at. */
  | { do: 'there' }
  | { do: 'explore' }
  /** On a seat, or on the one nearest to a thing. */
  | { do: 'sit'; on?: string; by?: string }
  | { do: 'stand' }
  | { do: 'perform'; move: Move }
  /** A gesture of the avatar's own choosing. */
  | { do: 'surprise' }
  /** Hold a hand out to be met by the visitor's, or put one up. */
  | { do: 'hand'; way: 'five' | 'shake' }
  | { do: 'raise'; hand: 'left' | 'right' | 'both' }
  | { do: 'feel'; feeling: Feeling }
  | { do: 'pace'; pace: 'slower' | 'faster' | 'normal' }
  | { do: 'size'; size: 'bigger' | 'smaller' | 'life' }
  /** Back to where the scene began. */
  | { do: 'home' }
  | { do: 'again' }
  /** Let so many seconds go by before the next order. */
  | { do: 'wait'; seconds: number }
  | { do: 'help' }

/** `how` when this walk, and no later one, is to be quick or slow. */
export type Action = Order & { how?: 'quickly' | 'slowly' }

/** Something in the scene that can be named. */
export interface Named {
  id: string
  /** Every way to say it, without "the". */
  words: readonly string[]
  seat?: boolean
  /** For something that can be started and stopped: the ways to ask for each. */
  use?: { on: readonly string[]; off: readonly string[] }
  /** Whether it is on now, for "turn everything off". */
  on?: boolean
}

export interface Vocabulary {
  /** The avatar's name, which may open or close any order. */
  name?: string
  things?: readonly Named[]
  /** What "it" means in "turn it on" and "sit on it": the last thing that was spoken of. */
  it?: string
  /** What "that" means: the thing the visitor is pointing at. */
  that?: string
  /** The last order that named a thing or a side, a moment ago: "no, the lamp", "the other way". */
  recent?: Action
  /** Whether the visitor has asked about something else since "it" was named. */
  moved?: boolean
  /** Whether there is a walk to carry on with. */
  paused?: boolean
  /** Whether there is a last gesture for "do that again" to repeat. */
  repeat?: boolean
}

export interface Heard {
  actions: Action[]
  /** What is left for the reply engine: the whole text when nothing in it was an order. */
  question: string
}

const LIMIT = 500
const DEPTH = 4

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const numbers = 'one two three four five six seven eight nine ten'.split(' ')
const howMany = `(half an?|an?|${numbers.join('|')}|a couple(?: of)?|a few|several|some|\\d{1,3}(?:\\.\\d+)?)`
/** "Two", "a couple of", "half a", "3". */
const numberOf = (words: string) => {
  const word = words.toLowerCase()
  if (/^half/.test(word)) return 0.5
  if (/couple/.test(word)) return 2
  if (/few|several|some/.test(word)) return 3
  return numbers.includes(word) ? numbers.indexOf(word) + 1 : Number(word) || 1
}
const span = `${howMany} ?(seconds?|secs?|moments?|minutes?|mins?)`
const secondsOf = (count: string, unit: string) =>
  Math.round(
    Math.max(1, Math.min(300, numberOf(count) * (/^mi/i.test(unit) ? 60 : /^mo/i.test(unit) ? 3 : 1)))
  )

/** One of these at the start, and whatever separates it from the rest. */
const opens = (words: readonly string[], after = '[, ]*') =>
  new RegExp(`^(?:${words.join('|')})\\b${after}`, 'i')

/** Ways to ask rather than to tell. What follows is the order. */
const politeAsk = opens([
  'shall we',
  'would you mind',
  'do you want to',
  "why don't (?:you|we)",
  '(?:do you think|i wonder if|i was wondering if|is there any (?:chance|way)|any chance) you (?:can|could|might|would)',
  'would it be (?:possible|ok(?:ay)?|all right) for you to',
  'would you be (?:so kind as|(?:kind|good) enough) to',
  'are you able to',
  'how about (?:(?:you|we)(?= \\w)|(?=\\w+ing\\b))',
  '(?:can|could|may) i ask you to',
  "(?:can|could|will|would|won't|can't|couldn't) (?:you|we)"
])
const filler = opens(
  [
    'ok(?:ay)?',
    'al ?right',
    'all right',
    'well',
    'so',
    'now',
    'then',
    'and',
    'hey',
    'hi',
    'hello',
    'yo',
    'um+',
    'uh+',
    'er+',
    'oh',
    'ah',
    'yes',
    'yeah',
    'yep',
    'sure',
    'great',
    'perfect',
    'please',
    'just',
    'kindly',
    'maybe',
    'perhaps',
    'possibly',
    'also',
    'finally',
    'first(?: of all)?',
    'after(?: that|wards?)',
    "(?:when|once|as soon as) you(?:'re| are|'ve| have) (?:done|finished|ready|(?:got )?there|arrived)",
    "if you (?:can|could|like|want|please|would|(?:do not|don't|wouldn't) mind)(?=,)",
    'go ahead and',
    'feel free to',
    "(?:remember|try|be sure|make sure|don't forget) to",
    'start(?= \\w+ing\\b)',
    'keep(?= (?:(?:danc|wav|clapp|spinn|jump)ing\\b|(?:go|walk)ing (?:to|towards?|left|right|round|around)\\b))',
    "i(?:'d| would) (?:like|love) (?:for )?you to",
    'i (?:want|need) you to',
    // "Let me see you dance" is a dance. "Let me see you again" is not a request for the last one.
    "(?:let's|(?:let me|can i|could i|i want to|i(?:'d| would) (?:like|love) to)) (?:see|watch) you(?= (?!again\\b)\\w)",
    "let(?:'s| us)",
    'show (?:me|us) how (?:you|to)',
    'you (?:can|could|should|may|might)',
    'right(?=,)',
    'next(?=, (?!please))',
    'no(?:pe)?(?=[,.!])',
    'not (?:there|here|that way|that one|like that)(?=[,.!])'
  ],
  '[, .!]*'
)

/** Words that end an order without changing it. */
const tail = new RegExp(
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
      'for (?:me|us|everyone|everybody|now|fun|the camera|(?:a|one) (?:bit|while))',
      `for ${span}`,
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
      "if you (?:can|could|like|want(?: to)?|please|will|would|(?:do not|don't|wouldn't) mind)",
      "when you(?:'re| are) ready",
      'but not too (?:close|far|fast|slow(?:ly)?)',
      "(?:will|would|can|could|won't|can't) you(?=\\s*[?.!]*$)",
      '(?:then|too|as well|first|(?:right |over |in )?here)(?=\\s*[?.!]*$)'
    ].join('|') +
    ')\\b',
  'i'
)
const swift = 'quick(?:ly|er)?|fast(?:er)?|briskly|in a hurry|hurry(?: up)?'
const gentle = 'slow(?:ly|er)?|carefully|gently|quietly|softly'
/** "Go to the window as fast as you can." */
const adverb = new RegExp(
  `^[, ]*\\b(?:but )?(?:(?:very|really|so|nice and|as|a (?:little )?bit|a little|more) )*(?:(${swift})|(?:${gentle}))(?: as (?:you can|possible))?\\b`,
  'i'
)
/** "Spin around three times." */
const times = new RegExp(
  `^[, ]*\\b(?:(once|twice)|${howMany} (?:more )?times|(again and again|over and over))\\b`,
  'i'
)
/** "Come here in a minute." */
const later = new RegExp(`^[, ]*\\b(?:in|after) ${span}\\b`, 'i')

/** Where a walk can go, to tell "run to me" from "run the tap". */
const somewhere =
  '(?! away with)(?= (?:to|towards?|over|back|away|here|there|around|round|with|after|in (?:a )?circles?|up|down|along|forwards?|ahead|left|right|by|behind)\\b)'
const walks = '(?:walk|go|move|come|step|head|follow)(?: (?:me|back|over))?'
const manners: readonly [RegExp, string, Action['how']][] = [
  [new RegExp(`^(?:run|dash|rush|hurry|sprint|race|jog)${somewhere}`, 'i'), 'walk', 'quickly'],
  [new RegExp(`^(?:tiptoe|sneak|creep|amble|saunter)${somewhere}`, 'i'), 'walk', 'slowly'],
  [
    new RegExp(
      `^(${walks}) (?:(?:a (?:little )?bit|a little|very|more|really) )?(?:${swift})${somewhere}`,
      'i'
    ),
    '$1',
    'quickly'
  ],
  [
    new RegExp(
      `^(${walks}) (?:(?:a (?:little )?bit|a little|very|more|really) )?(?:${gentle})${somewhere}`,
      'i'
    ),
    '$1',
    'slowly'
  ],
  [/^(?:quickly|quick)[, ]+(?=\w)/i, '', 'quickly'],
  [/^(?:slowly|carefully|gently|quietly)[, ]+(?=\w)/i, '', 'slowly']
]
/** Orders that a pace of their own makes sense for. */
const paced: readonly Action['do'][] =
  'follow come closer back ahead side front behind aside round orbit stroll go show use touch fetch tour there explore sit home'.split(
    ' '
  ) as Action['do'][]
/** Orders that can be done over again at once. */
const repeats: readonly Action['do'][] = 'perform round orbit turn stroll back closer ahead side'.split(
  ' '
) as Action['do'][]

/** "Sitting down", after "would you mind" and "while you're", is "sit down". */
const plainly = (text: string) =>
  text.replace(/^(\w{2,})ing\b/i, (_, stem: string) =>
    /^(?:danc|wav|com|mov|tak|mak|giv|pos|smil|circl|explor)$/i.test(stem)
      ? stem + 'e'
      : stem.replace(/([tpng])\1$/i, '$1')
  )

/** Thanks, or a word of praise, with nothing in it to answer or obey. */
const pleased =
  /^(?:(?:(?:that(?:'s| is| was)|you(?:'re| are)) )?(?:(?:so|very|really|just) )?(?:please|thanks?(?: you)?(?: (?:so|very) much)?|nice(?: one| work| moves)?|great(?: job)?|good(?: job| one| work)?|lovely|cool|awesome|wonderful|amazing|brilliant|beautiful|perfect|excellent|fantastic|bravo|wow|yay|well done|ok(?:ay)?)[\s,.!]*)+$/i

/** A change of mind. It can come after the question too, in the same final transcript. */
const retraction = new RegExp(
  '(?:^|[.!?;,]\\s*)(?:(?:actually|please|wait|sorry|oops|but|oh|on second thoughts?)[,\\s.!?]+){0,3}(' +
    [
      'no\\b(?! (?:one|body|problem|worries|matter|way|doubt)\\b)',
      "(?:do not|don't)(?=\\s*(?:[.!?,]|$)|\\s+(?:do|move|come|walk|go|follow|bother|sit|stand|wave|dance|stop)\\b)",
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
/** A slip put right: "to the window, sorry, the stove". On their own these words take nothing back. */
const slip =
  /^(?:(?:no|oh|wait|sorry|oops|actually|rather|or rather|i meant?|i meant to say|make (?:that|it)|correction)\b[, .!]*)+/i
/** The few things that take a stop back. "Stop! Don't move." is a stop said twice. */
const unstop =
  /\b(?:never ?mind|scratch that|cancel that|forget (?:it|that)|(?:i|i've|i have) changed my mind|keep going|carry on)\b/i

/** Starts of a question or a request, to tell "take a walk and tell me" from "take a walk, that's my advice". */
const asks =
  /^(?:what|why|how|when|where|who|whom|whose|which|is|are|am|was|were|do|does|did|can|could|will|would|should|may|might|has|have|had|tell|show|explain|describe|let|give|sing|say|read|help|teach|remind|make|find|play|talk|introduce|name|list|compare|i|i'm|i've|i'd|we|you)\b/i

/** An order, any that come with it, and the words that are left when that is not simply what follows. */
interface Found {
  action: Action
  others?: readonly Action[]
  rest?: string
}

interface Kind {
  /** A stop: obeyed before anything else and never taken for a change of mind. */
  stop?: true
  /** Words people also use in conversation: what follows must be a question or a request. */
  strict?: true
  /** It means something only when another order follows: "wait a minute, then come here". */
  before?: true
  /** The words are answered as well: "say hello". */
  keep?: true
}

interface Rule extends Kind {
  re: RegExp
  /** The order, or nothing when the words that follow are not something in this scene. */
  to: (hit: RegExpMatchArray, scene: Vocabulary) => Found | undefined
}

const say = (action: Action) => () => ({ action })
const flip = { left: 'right', right: 'left', up: 'down', down: 'up' } as const
type Side = 'left' | 'right'
const side = (text: string) => text.toLowerCase() as Side

const article = /^(?:the|that|this|those|these|your|my|our|a|an|some)\s+/i

/** One easy step of the avatar's, metres. */
const pace = 0.65
const amount =
  howMany +
  '(?: (small|little|tiny|short|big|large|long|giant|more))? ?(steps?|paces?|met(?:er|re)s?|m|feet|foot|ft|yards?)'
const directions =
  '((?:to )?(?:(?:my|the|your) )?(?:left|right)(?: of me)?|forwards?|(?:straight )?ahead|backwards?|back|away(?: from me)?|(?:closer|nearer)(?: to me)?|towards? me)'

const metres = (count: string, size: string | undefined, unit: string) => {
  const each = /^(?:s|p)/i.test(unit) ? pace : /^y/i.test(unit) ? 0.91 : /^f/i.test(unit) ? 0.305 : 1
  const by = !size || /more/i.test(size) ? 1 : /big|large|long|giant/i.test(size) ? 1.5 : 0.5
  return Math.round(Math.max(0.2, Math.min(8, numberOf(count) * each * by)) * 100) / 100
}

/** "Three steps back", "two metres to my left". */
const toward = (direction: string, length: number): Action => {
  const hand = direction.match(/\b(your )?(left|right)\b/i)
  // Facing the visitor, the avatar's own left is the visitor's right.
  if (hand) return { do: 'side', side: hand[1] ? flip[side(hand[2])] : side(hand[2]), metres: length }
  if (/^(?:forward|straight|ahead)/i.test(direction)) return { do: 'ahead', metres: length }
  if (/^(?:back|away)/i.test(direction)) return { do: 'back', metres: length }
  return { do: 'closer', metres: length }
}

/** The longest name at the start of a phrase, and what follows it. */
export function findNamed(phrase: string, scene: Vocabulary, seat?: boolean) {
  let text = phrase.trim()
  for (let i = 0; i < 2; i++) text = text.replace(article, '')
  return startsWith(text, scene, seat) ?? startsWith(text.replace(describing, ''), scene, seat)
}

/** "The big window", "the old kitchen table". */
const describing =
  /^(?:(?:big|little|small|old|new|nice|lovely|beautiful|pretty|cosy|comfy|empty|other|tall|long|shiny|bright|dark|warm|wooden|brass|glass|metal|red|green|blue|yellow|orange|white|black|brown|teal|golden|kitchen|workshop|shop|room) ){1,3}(?=\w)/i

function startsWith(text: string, scene: Vocabulary, seat?: boolean) {
  let best: { id: string; rest: string; length: number } | undefined
  for (const thing of scene.things ?? []) {
    if (seat && !thing.seat) continue
    for (const word of thing.words) {
      const hit = text.match(new RegExp('^' + escape(word) + "(?:'s|s)?\\b", 'i'))
      if (hit && hit[0].length > (best?.length ?? 0))
        best = { id: thing.id, rest: text.slice(hit[0].length), length: hit[0].length }
    }
  }
  return best
}

const that =
  /^(?:that|this|those|these)(?: (?:one|thing))?(?: (?:over )?there| (?:over )?here)?(?=\s*(?:[,.;!?]|$)|\s+(?:and|then|please|now|for|on|off|up|down|out|over|to)\b)/i

/**
 * What a phrase points to: something with a name, "that" for what the visitor points at, or "it" for the last
 * thing that was spoken of.
 */
function which(phrase: string, scene: Vocabulary, seat?: boolean, it = /^(?:it|them)\b/i) {
  const found = findNamed(phrase, scene, seat)
  if (found) return found
  for (const [words, id] of [
    [that, scene.that],
    [it, scene.it]
  ] as const) {
    const hit = id ? phrase.match(words) : null
    const thing = hit && scene.things?.find((thing) => thing.id === id)
    if (thing && (!seat || thing.seat)) return { id: thing.id, rest: phrase.slice(hit[0].length) }
  }
  return undefined
}

/** "The chair by the window", "the jars on the shelf": which one is meant, and nothing more to do. */
const whereabouts =
  /^ (?:(?:over |right )?(?:by|near|next to|beside|on|under|behind|opposite|in front of|against|in|at|from) (?:the|your|that|this|my|our) [a-z-]+(?: [a-z-]+)?|(?:right |over )?(?:here|there)|(?:next to|beside|near) (?:me|you))(?=\s*(?:[,.;!?]|$)|\s+(?:and|then|please|now|for)\b)/i

const articles = /^(?:the|that|this|those|these|your|my|our|a|an|some)$/i
/** "Play a record" also hears "play the record" and "play that record". */
const loosely = (phrase: string) =>
  phrase
    .split(' ')
    .filter((word) => !articles.test(word))
    .map(escape)
    .join(' (?:(?:the|that|this|those|these|your|my|our|a|an|some) )*')

/** Something to start or stop: in the scene's own words for it, or as "turn on the lamp" and "turn it off". */
function findUse(text: string, scene: Vocabulary) {
  const usable = (scene.things ?? []).filter((thing) => thing.use)
  let best: { what: string; on: boolean; rest: string } | undefined
  for (const { id, words, use } of usable)
    for (const on of [true, false])
      for (const phrase of use![on ? 'on' : 'off']) {
        // "Light the lamp" is also "light it", once the lamp has been spoken of.
        const own = new RegExp(`\\b(?:(?:the|a|an|your|my) )?(?:${words.map(escape).join('|')})\\b`, 'i')
        const ways = [loosely(phrase), ...(scene.it === id ? [escape(phrase.replace(own, 'it'))] : [])]
        const hit = text.match(new RegExp(`^(?:${ways.join('|')})\\b`, 'i'))
        const rest = hit && text.slice(hit[0].length)
        if (rest != null && rest.length < (best?.rest.length ?? Infinity)) best = { what: id, on, rest }
      }
  if (best) return best

  const verb = text.match(
    /^(?:((?:turn|switch|put) on|start(?: up)?|use|try(?: out)?|run)|((?:turn|switch|shut|put) (?:off|out|down)|stop|pause)|turn|switch|put|shut) (.+)$/i
  )
  // "Radio off."
  const bare = !verb && findNamed(text, { things: usable })
  const change = bare && bare.rest.match(/^ (?:(on)|off)(?=\s*(?:[,.;!?]|$)| please\b)/i)
  if (bare && change) return { what: bare.id, on: !!change[1], rest: bare.rest.slice(change[0].length) }

  const found = verb && which(verb[3], scene, false, /^(?:it|that|this|them)\b/i)
  if (!found || !usable.some(({ id }) => id === found.id)) return undefined
  if (verb[1] || verb[2]) return { what: found.id, on: !!verb[1], rest: found.rest }
  // "Turn the lamp on."
  const way = found.rest.match(/^ (?:(on)|off|out|down)\b/i)
  return way ? { what: found.id, on: !!way[1], rest: found.rest.slice(way[0].length) } : undefined
}

const named =
  (action: (id: string) => Action, seat?: boolean): Rule['to'] =>
  (hit, scene) => {
    const found = which(hit[1], scene, seat)
    return found && { action: action(found.id), rest: found.rest.replace(whereabouts, '') }
  }

/** After "go to the chair", "it" is the chair. */
const spokenOf = (action: Action, scene: Vocabulary): Vocabulary => {
  const it =
    'what' in action
      ? action.what
      : 'to' in action
        ? action.to
        : 'at' in action
          ? action.at
          : action.do === 'sit'
            ? (action.on ?? action.by)
            : undefined
  return it ? { ...scene, it, moved: false } : scene
}

/** Rooms as people call them, for "walk around the shop". */
const room =
  '(?:room|place|space|house|home|garden|shop|store|kitchen|workshop|garage|studio|lab|hall|study|terrace|observatory|bay)'
const here = '(?: (?:here|in here|there|around here))?'

const feelings: Record<Feeling, string> = {
  happy: 'happy|cheerful|pleased|delighted|friendly',
  sad: 'sad|unhappy|upset|miserable|disappointed',
  angry: 'angry|cross|mad|furious|annoyed|grumpy',
  surprised: 'surprised|shocked|amazed|astonished|startled',
  scared: 'scared|afraid|frightened|worried|nervous|terrified',
  disgusted: 'disgusted',
  loving: 'in love|loving|lovestruck|smitten',
  sleepy: 'sleepy|tired|drowsy',
  calm: 'calm|normal|neutral|relaxed|serious'
}
/** "Smile", or "look surprised" and "pull a surprised face". */
const feel = (feeling: Feeling, pattern?: string): Rule => ({
  re: new RegExp(
    `^(?:${pattern ? pattern + '|' : ''}(?:look|act|(?:pretend|try) to (?:be|look)|(?:make|pull|do|show (?:me|us)) (?:an?|your)) (?:very |really |a (?:bit|little) )?(?:${feelings[feeling]})(?: (?:face|look|expression))?)\\b`,
    'i'
  ),
  to: say({ do: 'feel', feeling }),
  strict: true
})

/** A side as the visitor sees it. Facing them, the avatar's own left is their right. */
const handOf = (whose: string | undefined, hand: string) =>
  /^your$/i.test(whose ?? '') ? flip[side(hand)] : side(hand)
/** For its head, its arms and a turn on the spot: the avatar's own side, unless the visitor means theirs. */
const ownSide = (whose: string | undefined, hand: string) =>
  /^my$/i.test(whose ?? '') ? flip[side(hand)] : side(hand)
const nudge = (whose: string | undefined, hand: string): Action => ({
  do: 'side',
  side: handOf(whose, hand),
  metres: pace
})

/** Gestures by the word for having done one. */
const nouns: Record<string, Move> = {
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
}

const perform = (move: Move, pattern: string): Rule => ({
  re: new RegExp('^(?:' + pattern + ')\\b', 'i'),
  to: say({ do: 'perform', move }),
  strict: true
})

/** Whether there is anything here to be shown. */
const sights = (scene: Vocabulary) => !!scene.things?.some((thing) => !thing.seat)

/** The thing at hand, shown and spoken about in the avatar's own words: a reply engine cannot know what "it" is. */
const aboutIt: Rule['to'] = (hit, scene) => {
  const found = scene.things?.find((thing) => thing.id === scene.it)
  return found && { action: { do: 'show', what: found.id }, rest: hit[2] }
}

// The first match wins, so stops come first and longer phrases come before the shorter ones they contain.
const rules: Rule[] = [
  // "Wait a minute" by itself is a stop. With something to do afterwards it is only a wait.
  {
    re: new RegExp(
      `^(?:(?:wait|hold on|pause|give (?:me|it))(?: (?:right )?(?:here|there))?(?: for)?|in|after) ${span}\\b`,
      'i'
    ),
    to: (hit) => ({ action: { do: 'wait', seconds: secondsOf(hit[1], hit[2]) } }),
    before: true
  },
  {
    re: /^(?:stop (?:talking|speaking)|be quiet|quiet(?: down| please)?|shush|sh+|hush|shut up|silence|enough talking|no (?:more )?talking|(?:do not|don't) (?:talk|speak|say (?:anything|a word)))\b/i,
    to: say({ do: 'quiet' }),
    stop: true
  },
  {
    re: /^(?:stop (?:walking|moving|following(?: me)?|exploring|wandering|there|here|right (?:there|here)|where you are)|stay(?: (?:right )?(?:here|there)| put| still| where you are| in place| as you are| (?:sitting|seated)(?: down)?| in your (?:seat|chair))?|wait (?:right )?(?:here|there)|wait (?:up|for me)|(?:stand|hold|keep|sit) still|(?:do not|don't) (?:follow(?: me)?|move|walk(?: away)?|come (?:any )?(?:closer|nearer|here)|go(?: (?:anywhere|away|there))?|leave(?: me)?|sit(?: down| there)?|(?:stand|get) up|dance|jump|spin|bow|clap|wave|turn (?:around|round)|do (?:that|it|this)|touch (?:it|that|this|anything|them)|look away)(?=\s*(?:[,.;!?]|$)| (?:please|now|yet|again|any ?more)\b)|that(?:'s| is) (?:close|near|far) enough|(?:close enough|far enough|right there)(?=\s*[.!]*$))\b/i,
    to: say({ do: 'stay' }),
    stop: true
  },
  {
    re: /^(?:wait(?! over there)(?: a (?:moment|minute|second|sec|bit))?|hold (?:on|it)|hang on|pause|one moment|just a (?:moment|second|sec))\b/i,
    to: say({ do: 'stay' }),
    stop: true
  },
  {
    re: /^(?:stop(?:[,!. ]+stop)*(?: (?:it|that|this|everything|now|right now|at once|immediately|dancing|waving|clapping|doing that|what you're doing))?|freeze|halt|whoa|enough|that's enough|cancel(?: that| it)?|knock it off|cut it out|quit (?:it|that)|that(?:'ll| will) do|cut(?=\s*[.!]*$)|no more(?: dancing| waving| walking)?(?=\s*[.!]*$))\b/i,
    to: say({ do: 'stop' }),
    stop: true
  },
  {
    re: /^(?:turn|switch|shut|put) (?:(on|off|out|down) )?(?:everything(?: here)?|it all|all of (?:it|them)|them all|both(?: of them)?)(?: (on|off|out|down))?\b/i,
    to: (hit, scene) => {
      const way = hit[1] ?? hit[2]
      if (!way) return undefined
      const on = /^on$/i.test(way)
      const usable = (scene.things ?? []).filter((thing) => thing.use)
      const left = usable.filter((thing) => !!thing.on !== on)
      const [action, ...others] = (left.length ? left : usable.slice(0, 1)).map(
        ({ id }): Action => ({ do: 'use', what: id, on })
      )
      return action && { action, others }
    }
  },
  // "Music, please." "Lights!"
  {
    re: /^(?:some |a (?:little|bit of) )?(music|lights?)\b/i,
    to: (hit, scene) => {
      const found = findNamed(hit[1], { things: scene.things?.filter(({ use }) => use) })
      return found && { action: { do: 'use', what: found.id, on: true } }
    },
    strict: true
  },
  // What the things here do comes before gestures, so "spin the wheel" is not a pirouette.
  {
    re: /^(.+)$/,
    to: (hit, scene) => {
      const found = findUse(hit[1], scene)
      return found && { action: { do: 'use', what: found.what, on: found.on }, rest: found.rest }
    }
  },
  // A guide's round of the place, and whatever is left of it.
  {
    re: new RegExp(
      `^(?:(?:(?:give|show|take) (?:me|us)(?: on)?|do|start) (?:a|the|your) (?:(?:quick|little|short|full|grand|guided) )*tour(?: (?:of|around|round) (?:the|this|your) ${room})?|show (?:me|us) (?:around|round|everything|what you(?:'ve got| have))(?: (?:the|this|your) ${room})?${here}|what(?:'s| is) there to see${here})\\b`,
      'i'
    ),
    to: (_, scene) => (sights(scene) ? { action: { do: 'tour' } } : undefined),
    strict: true
  },
  {
    re: new RegExp(
      `^(?:what else (?:is (?:here|there|in here)|have you got|do you have|can (?:you show me|i see))${here}|show (?:me|us) (?:something|anything) else${here}|(?:show (?:me|us) )?(?:the )?next (?:one|thing|stop)|next(?=(?:,? please)?[.! ]*$))\\b`,
      'i'
    ),
    // A bare "next" is about the round only while there is one: something here has just been spoken of.
    to: (hit, scene) =>
      sights(scene) && (scene.it || !/^next$/i.test(hit[0]))
        ? { action: { do: 'tour', stops: 1 } }
        : undefined,
    strict: true
  },
  {
    re: /^(?:go(?=\s*[.!]*$)|(?:keep (?:going|walking|moving|exploring)|carry on|go on|continue|resume)(?: (?:walking|exploring|(?:with )?(?:the|your) (?:tour|walk)|where (?:we|you) (?:left off|were)))?(?: then)?|(?:(?:go|get) )?back to (?:the|your) tour|finish (?:the|your) (?:tour|walk))\b/i,
    // Once the talk has moved on, "go on" is about the talk. "Go on with the tour" never is.
    to: (hit, scene) =>
      scene.paused && (!scene.moved || /tour|walk|explor|mov|^go$/i.test(hit[0]))
        ? { action: { do: 'resume' } }
        : undefined,
    strict: true
  },
  { re: /^show (?:me )?(it|them)(?: to (?:me|us))?\b(.*)$/i, to: aboutIt },
  {
    re: /^(?:tell me (?:more |something )?about|explain|describe|what(?:'s| is| are)) (it|them|they)( for)?(?: to (?:me|us))?\b(.*)$/i,
    to: (hit, scene) =>
      // "What is it?" can be about anything, and so can the rest once the visitor has asked about something else.
      scene.moved || (/^what/i.test(hit[0]) && !hit[2])
        ? undefined
        : aboutIt([hit[0], hit[1], hit[3]] as never, scene)
  },
  // "Do a little wave", "show me your best bow", "one more spin". Before the things, because a green screen may
  // be called "the wave" as well.
  {
    re: new RegExp(
      `^(?:(?:do|have|take|make|perform|try|give (?:me|us)|show (?:me|us)|let me see|i(?:'d| would) like|i want) (?:to see )?(?:an?|your|some|another|one more)|(?:do|perform|try) the|another|one more)(?: (?:little|big|quick|nice|small|happy|silly|funny|good|lovely|proper|deep|long|new|different|best|fancy|slow|fast))* (${Object.keys(nouns).join('|')})(?:s|es)?\\b`,
      'i'
    ),
    to: (hit) => ({ action: { do: 'perform', move: nouns[hit[1].toLowerCase()] } }),
    strict: true
  },
  {
    re: /^what(?:'s| is) (?:that|this|it)?(?: ?(?:over |right )?there| over here)\b/i,
    to: (_, scene) => (scene.that ? { action: { do: 'show', what: scene.that } } : undefined)
  },
  // Places and things come before sides, so "the right terminal" is a terminal and not a direction.
  {
    re: /^(?:(?:take|lead|bring|walk|guide) me (?:over )?to|(?:go |come )?(?:and )?(?:check out|have a look at|take a look at|visit)|(?:go|come) (?:and )?(?:see|look at|explain|show me)|show me(?: to)?|let me see|let's (?:see|look at)|introduce me to|i(?:'d| would) like to see|i want to see) (.+)$/i,
    to: named((what) => ({ do: 'show', what }))
  },
  {
    re: /^(?:tell me (?:more |something )?about|talk (?:to me )?about|explain|describe|what(?:'s| is| are)|what do) (.+)$/i,
    to: (hit, scene) => {
      const found = which(hit[1], { ...scene, it: undefined })
      // "What are the tape drives for?" is still about them. The question goes on to the reply engine.
      return found && /^[^,.;!?]{0,40}[.!?]*$/.test(found.rest)
        ? { action: { do: 'show', what: found.id, ask: true }, rest: '' }
        : undefined
    }
  },
  {
    re: /^where(?:'s| is| are) (.+)$/i,
    to: (hit, scene) => {
      const found = findNamed(hit[1], scene)
      // "Where are the jars from?" is not about where they are.
      return found && /^[\s.!?]*$/.test(found.rest)
        ? { action: { do: 'point', at: found.id, ask: true } }
        : undefined
    }
  },
  {
    re: new RegExp(
      `^(?:(?:take|walk|go|move|step|come) )?${amount} (?:closer |nearer )?(?:to|towards?) (.+)$`,
      'i'
    ),
    to: (hit, scene) => {
      const found = which(hit[4], scene)
      return (
        found && {
          action: { do: 'go', to: found.id, metres: metres(hit[1], hit[2], hit[3]) },
          rest: found.rest
        }
      )
    }
  },
  {
    re: /^(?:go|walk|stand|hide|get|move|come|wait|step|duck)(?: (?:and )?(?:stand|hide|wait))?(?: (?:over|round|around|right))* behind (.+)$/i,
    to: named((to) => ({ do: 'go', to, behind: true }))
  },
  {
    re: /^(?:go|walk|stand|get|move|come|step)(?: and stand)?(?: (?:over|right))*(?: in)? between (.+)$/i,
    to: (hit, scene) => {
      const one = which(hit[1], scene)
      const more = one && one.rest.match(/^ and (.+)$/i)
      const two = more && which(more[1], scene)
      return two ? { action: { do: 'go', to: one!.id, and: two.id }, rest: two.rest } : undefined
    }
  },
  {
    re: /^(?:(?:go|walk|head|move|come|step|wander|stroll|run|get|return|march|proceed|make your way|(?:take|get) yourself)(?: (?:back|on|right|straight|over|across|up|down|along|closer|nearer))*(?: and stand)? (?:to|towards?|by|near|next to|beside|in front of|over to|at)|stand (?:over )?(?:by|near|next to|beside|in front of|at)|(?:meet(?: me)?|wait(?: for me)?) (?:over )?(?:at|by|near|next to|beside)|(?:go |come )(?:and )?look (?:out(?: of)?|through|in|into|inside)|approach) (.+)$/i,
    to: named((to) => ({ do: 'go', to }))
  },
  { re: /^follow me (?:over |back )?to (.+)$/i, to: named(() => ({ do: 'follow' })) },
  {
    re: /^(?:(?:walk|go|run|stroll|wander|head)(?: (?:all the way|right|once))? (?:around|round)|circle(?: around| round)?) (.+)$/i,
    to: named((what) => ({ do: 'round', what }))
  },
  {
    re: /^(?:touch|tap|pat|stroke|feel|poke|press|push|smell|sniff|taste|stir|dust|polish|knock (?:on|at)(?! (?:the|that|a) (?:door|wall)\b)|spin|rotate|turn(?! (?:to|towards?|around|round|about|left|right)\b)|(?:flip|leaf|browse|rummage) through|lean (?:on|against)|(?:have|take) a (?:sniff|smell|taste) (?:of|at)|(?:put|lay|rest) (?:your|a) hand on|reach (?:out )?(?:for|to)) (.+)$/i,
    to: named((what) => ({ do: 'touch', what }))
  },
  {
    re: /^(?:look|glance|gaze|turn|stare|peek)(?: over| back)? (?:at|towards?|to face|to|out(?: of)?|through|into|inside) (.+)$/i,
    to: named((at) => ({ do: 'look', at }))
  },
  { re: /^face (.+)$/i, to: named((at) => ({ do: 'look', at })) },
  { re: /^point (?:over )?(?:at|to|towards?|out) (.+)$/i, to: named((at) => ({ do: 'point', at })) },
  {
    re: /^point (?:(?:over |out )?(there|that way)|(?:(?:to|at|towards?) )?(me|us|the camera)|(?:(?:to|at) the )?(up|ceiling|sky|stars|down|floor|ground)(?:wards?)?|(?:to )?(?:(my|your|the) )?(left|right))\b/i,
    to: (hit) => {
      const way = hit[1]
        ? 'there'
        : hit[2]
          ? 'me'
          : hit[3]
            ? /^(?:down|floor|ground)/i.test(hit[3])
              ? 'down'
              : 'up'
            : /^my$/i.test(hit[4] ?? '')
              ? flip[side(hit[5])]
              : side(hit[5])
      return { action: { do: 'glance', way, arm: true } }
    }
  },
  {
    re: /^(?:pick up|grab|carry|lift(?: up)?|hold|take|(?:bring|give|hand|pass|get|fetch|throw)(?: (?:me|us))?) ((?:one of )?(?:the|that|this|those|these|an?|it|them)\b.*)$/i,
    to: (hit, scene) => {
      const found = which(hit[1].replace(/^one of /i, ''), scene)
      return found && !scene.things?.some(({ id, seat }) => seat && id === found.id)
        ? {
            action: { do: 'fetch', what: found.id },
            rest: found.rest.replace(/^(?: (?:up|here|over(?: here)?|to (?:me|us)|back))+(?!\w)/i, '')
          }
        : undefined
    }
  },
  // How far, before the same directions without a distance.
  {
    re: new RegExp(`^(?:(?:take|walk|go|move|step|come|make) )?${amount} ${directions}\\b`, 'i'),
    to: (hit) => ({ action: toward(hit[4], metres(hit[1], hit[2], hit[3])) }),
    strict: true
  },
  {
    re: new RegExp(
      `^(?:walk|go|move|step|come|scoot|back)(?: up| over)? ${directions}(?: by)? ${amount}\\b`,
      'i'
    ),
    to: (hit) => ({ action: toward(hit[1], metres(hit[2], hit[3], hit[4])) }),
    strict: true
  },
  {
    re: new RegExp(`^back (?:up|off|away)(?: by)? ${amount}\\b`, 'i'),
    to: (hit) => ({ action: { do: 'back', metres: metres(hit[1], hit[2], hit[3]) } }),
    strict: true
  },
  // A nudge: "left a bit", "a little further to the right", "back a bit".
  {
    re: /^(?:(?:walk|go|move|step|come|stand|shuffle|scoot|slide|shift|hop) )?(?:over )?(?:a (?:little )?(?:bit|further|more)|a little|slightly|a touch|more|further)(?: (?:more|further|over))?(?: (?:to|on))?(?: (my|the|your))? (left|right)\b/i,
    to: (hit) => ({ action: nudge(hit[1], hit[2]) }),
    strict: true
  },
  {
    re: /^(?:(?:walk|go|move|step|come|shuffle|scoot|slide|shift|hop) )?(?:(?:to|on) )?(?:(my|the|your) )?(left|right)(?: (?:a (?:little )?(?:bit|further|more)|a little|slightly|a touch|some more))\b/i,
    to: (hit) => ({ action: nudge(hit[1], hit[2]) }),
    strict: true
  },
  {
    re: /^(?:(?:a (?:little )?(?:bit|further|more)|a little|slightly|further|more) (?:(forwards?)|back(?:wards?)?)|(?:(forwards?)|back(?:wards?)?) (?:a (?:little )?(?:bit|further|more)|a little|slightly|some more))\b/i,
    to: (hit) => ({ action: { do: hit[1] || hit[2] ? 'ahead' : 'back', metres: pace } }),
    strict: true
  },
  // Left and right are easily mixed up between two who face each other.
  {
    re: /^(?:(?:(?:go|walk|turn|look|move|face|step|come)(?: back)? )?(?:(?:to|on|in) )?(?:the |your )?(?:other|opposite) (?:way|side|direction|left|right)(?: (?:round|around))?|(?:that(?:'s| is) )?(?:the )?wrong (?:way|side|direction)|not that way)\b/i,
    to: (_, scene) => {
      const action = scene.recent && opposite(scene.recent)
      return action && { action }
    }
  },
  // Round the visitor, in front of them, and out of their way.
  {
    re: /^(?:(?:walk|go|run|dance)(?: (?:all the way|right|once))? (?:around|round) me|circle me|do a lap (?:around|of) me)\b/i,
    to: say({ do: 'orbit' })
  },
  {
    re: /^(?:(?:walk|go|pace|march|stroll|run)(?: (?:up and down|back and forth|to and fro|backwards and forwards|from side to side|there and back))|pace(?: (?:around|about))?(?: the (?:room|floor))?|(?:do|show (?:me|us)) (?:a|your) (?:cat)?walk|walk for (?:me|us))\b/i,
    to: say({ do: 'stroll' })
  },
  {
    re: /^(?:(?:walk|go|run) (?:around )?in (?:a )?circles?|(?:walk|do|make) a (?:circle|lap)|do laps)\b/i,
    to: say({ do: 'round' })
  },
  {
    re: /^(?:(?:(?:come|go|get|walk|move|step|stand|wait)(?: (?:over|round|around|right|back|and stand))* )?(?:(?:in front of|opposite|across from) me|where i can see you|in front(?=\s*[.!]*$)|face to face(?: with me)?)|(?:let me|can i) (?:see|have a look at) you|i (?:can't|cannot) (?:see|find) you|i(?:'ve| have)? lost you|where (?:did you go|have you gone|are you hiding)|show yourself|come into view)\b/i,
    to: say({ do: 'front' })
  },
  {
    re: /^(?:go|get|stand|walk|move|come|step|wait)(?: (?:and )?stand)?(?: (?:over|round|around|right))* behind me\b/i,
    to: say({ do: 'behind' })
  },
  {
    re: /^(?:(?:(?:get|move|step|stand|go) )?(?:out of (?:the|my) (?:way|road)|aside|to one side)|(?:move|scoot|shift|slide|shove) over|budge up|move(?: it)?(?=\s*[.!]*$)|make way|(?:let me|i need to|can i) get (?:past|through|by)|let me (?:past|through|by|pass)|you(?:'re| are) (?:standing )?in (?:the|my) way|you(?:'re| are) blocking (?:me|my view|the (?:view|way|door)))\b/i,
    to: say({ do: 'aside' })
  },
  {
    re: /^(?:(?:walk|move|step)(?: straight)? (?:forwards?|ahead)|(?:go|keep going|come) forwards?|(?:go|walk|keep going) straight (?:ahead|on)|straight ahead)\b/i,
    to: say({ do: 'ahead' })
  },
  {
    re: /^(?:follow (?:me|along)(?: around)?|follow behind me|keep following(?: me)?|keep up with me|come along(?: with me)?|(?:walk|come|stay|move) (?:along )?with me|(?:walk|stay) (?:beside|alongside|next to|close to|near) me|(?:go for|take) a walk with me|(?:come|walk|run) after me)\b/i,
    to: say({ do: 'follow' })
  },
  {
    re: /^(?:(?:come|move|step|get|walk|stand)(?: in)?(?: a (?:little )?bit| a little| even| much)? (?:closer|nearer)(?: to me)?|(?:(?:a (?:little )?bit|a little|even|much|still) )?(?:closer|nearer)(?: to me)?|step in|(?:you(?:'re| are)|that(?:'s| is)) too far(?: away)?(?: from me)?)\b/i,
    to: say({ do: 'closer' })
  },
  {
    re: /^(?:(?:step|move|stand|walk|scoot)(?: a (?:little )?bit| a little| a step| one step)? (?:back|backwards?|further away|away(?: from me)?)(?: a (?:little )?bit| a little| a step)?|back (?:up|off|away)(?: a (?:little )?bit| a little| a step)?|(?:give me|i need) (?:some|a (?:little|bit of|little bit of)|(?:a (?:little|bit) )?more) (?:space|room)|(?:(?:you're|you are|that's) )?too close(?: to me)?|you(?:'re| are) in my (?:space|face)|(?:(?:a (?:little )?bit|a little|much|even|still) )?(?:further|farther) (?:away|back)(?: from me)?)\b/i,
    to: say({ do: 'back' })
  },
  {
    re: /^(?:go away(?: from me)?|leave me alone|get (?:away(?: from me)?|lost)|get out(?: of here)?(?=\s*[.!]*$))\b/i,
    to: say({ do: 'back', metres: 2.5 })
  },
  {
    re: /^(?:go (?:back )?home|go back(?: to (?:your (?:place|spot|mark|start(?:ing)? (?:point|place|position|spot))|where you (?:were|started|began)|the (?:start|beginning|middle)))?|return(?: to (?:your (?:place|spot)|the start))?|back to your (?:place|spot|mark)|reset(?: (?:your )?position)?)\b/i,
    to: say({ do: 'home' })
  },
  {
    re: /^(?:come (?:over )?(?:and )?)?stand (?:right )?(?:here )?(?:next to|beside|by|near|alongside|with) me\b/i,
    to: say({ do: 'come' })
  },
  {
    re: /^(?:(?:come|walk|go|get|move)(?: (?:right|back|over|up))* to (?:where i(?:'m| am)(?! (?:pointing|looking))(?: (?:standing|sitting|at))?|my side)|come (?:(?:right|straight|back|on) )?(?:over )?(?:here|hear|to me|back)|come (?:on )?(?:over|in(?:side)?|(?:round|around)(?: (?:to )?this side)?)|come (?:and )?(?:have a )?look(?: at (?:this|that))?|(?:walk|get|move|bring yourself) (?:right |back |over )*(?:here|to me)|(?:come |go |walk |over )?this way|(?:come (?:and )?)?join (?:me|us)|come next to me|over here|come(?! again\b))\b/i,
    to: say({ do: 'come' })
  },
  {
    re: /^(?:walk|go|move|step|come|stand|shuffle|scoot|slide|shift|hop)(?: over)?(?: to| on| by)?(?: (my|the|your))? (left|right)(?:(?: hand)? side(?: of me)?| of me)?\b/i,
    to: (hit) => ({ action: { do: 'side', side: handOf(hit[1], hit[2]) } })
  },
  {
    re: /^(?:(?:to|on) )?(?:(my|the|your) )?(left|right)(?=(?:,? please)?[.! ]*$)/i,
    // "Right" is also a way to say yes. It is a direction only when the last thing said was one.
    to: (hit, scene) =>
      (scene.recent && opposite(scene.recent)) || !/^right$/i.test(hit[0])
        ? { action: { do: 'side', side: handOf(hit[1], hit[2]) } }
        : undefined
  },
  {
    re: /^(?:face me|turn (?:(?:back )?(?:to|towards?) (?:me|face me)|back)|look (?:right |straight |back )?(?:at|towards?) (?:me|the camera|my (?:face|eyes))|look (?:over )?here|look this way|look (?:me )?in(?:to)? (?:the|my) eyes?|eyes on me|(?:let me see|show (?:me|us)) your (?:face|front)|(?:make|keep) eye contact(?: with me)?|face (?:the camera|this way|front)|watch me(?=\s*[,.!]*$))\b/i,
    to: say({ do: 'face' })
  },
  {
    re: /^turn(?: around)?(?: by)? (\d{2,3}) ?(?:degrees|°)(?: (?:(?:to )?(?:(my|the|your) )?(left|right)|(anti|counter)?-? ?clockwise))?/i,
    to: (hit) => {
      const degrees = Math.min(360, Number(hit[1]))
      if (degrees === 360) return { action: { do: 'perform', move: 'spin' } }
      if (degrees === 180) return { action: { do: 'turn', side: 'around' } }
      const way = hit[3] ? ownSide(hit[2], hit[3]) : hit[4] ? 'left' : 'right'
      return { action: { do: 'turn', side: way, degrees } }
    }
  },
  {
    re: /^(?:turn (?:all the way |right )?(?:around|round|about)|turn the other way(?: (?:round|around))?|about (?:turn|face)|(?:show (?:me|us)|let me see|turn) your back(?: (?:on|to) me)?|face (?:away|the other way)|look (?:behind you|over your shoulder|the other way))\b/i,
    to: say({ do: 'turn', side: 'around' })
  },
  {
    re: /^turn (?:(a (?:little )?bit|a little|slightly) )?(?:to )?(?:(my|the|your) )?(left|right)(?: (a (?:little )?bit|a little|slightly))?\b/i,
    to: (hit) => {
      const way = ownSide(hit[2], hit[3])
      return { action: { do: 'turn', side: way, ...(hit[1] || hit[4] ? { degrees: 45 } : {}) } }
    }
  },
  { re: /^(?:turn sideways|show (?:me|us) your (?:side|profile))\b/i, to: say({ do: 'turn', side: 'left' }) },
  {
    re: /^look (?:(?:over |up |down )?there|that way|(?:at )?(?:where|what) i(?:'m| am) pointing(?: (?:at|to))?)\b/i,
    to: say({ do: 'glance', way: 'there' })
  },
  {
    re: /^(?:look away|(?:stop|quit) (?:looking|staring)(?: at me)?|(?:do not|don't) (?:look|stare)(?: at me)?)\b/i,
    to: say({ do: 'glance', way: 'left' })
  },
  {
    re: /^turn your head(?: (?:to )?(?:(my|the|your) )?(left|right))?\b/i,
    to: (hit) => ({
      action: {
        do: 'glance',
        way: hit[2] ? (/^my$/i.test(hit[1] ?? '') ? flip[side(hit[2])] : side(hit[2])) : 'left'
      }
    })
  },
  {
    re: /^look both ways\b/i,
    to: () => ({ action: { do: 'glance', way: 'left' }, others: [{ do: 'glance', way: 'right' }] })
  },
  {
    re: /^look (?:down )?at your (?:feet|shoes|boots|toes)\b/i,
    to: say({ do: 'glance', way: 'down' })
  },
  {
    re: /^look (?:(up|down)(?: (?:at|to) the (?:sky|stars|ceiling|floor|ground))?|(?:over )?(?:to )?(?:(my|your|the) )?(left|right)|at the (?:(sky|stars|ceiling)|floor|ground))\b/i,
    to: (hit) => {
      const hand = hit[3] && side(hit[3])
      // Facing the visitor, their left is the avatar's right.
      const way = hand
        ? hit[2]?.toLowerCase() === 'my'
          ? flip[hand]
          : hand
        : (hit[1]?.toLowerCase() ?? (hit[4] ? 'up' : 'down'))
      return { action: { do: 'glance', way: way as 'up' } }
    },
    strict: true
  },
  // Seats: a named one, or the nearest.
  {
    re: /^(?:sit(?: back)?(?: down)?|have a seat|take a seat|be seated)(?: over)? (?:on|in|at|by|next to|near) (.+)$/i,
    to: named((on) => ({ do: 'sit', on }), true)
  },
  {
    re: /^(?:sit(?: back)?(?: down)?|have a seat|take a seat|be seated)(?: over)? (?:at|by|next to|near|beside|in front of|under) (.+)$/i,
    to: named((by) => ({ do: 'sit', by }))
  },
  {
    re: /^(?:sit (?:back )?down(?: (?:here|there|with me|next to me))?|sit (?:here|there|with me|next to me|beside me)|sit yourself down|(?:have|take|grab|find|pull up) a (?:seat|chair)|(?:have|take) a rest|rest your (?:legs|feet)|be seated|(?:make yourself|get) comfortable|sit)\b/i,
    to: say({ do: 'sit' })
  },
  {
    re: /^(?:(?:stand|get) (?:back )?up(?: (?:from|off|out of) (?:the|your|that) (?:\w+ )?(?:chair|seat|bench|stool|sofa|couch|armchair|cushion))?|get (?:off|out of) (?:the|your|that) (?:\w+ )?(?:chair|seat|bench|stool|sofa|couch|armchair|cushion)|up you get|get (?:back )?(?:to|on) your feet|on your feet|stand(?=\s*[.!]*$))\b/i,
    to: say({ do: 'stand' })
  },
  {
    re: /^(?:(?:go|walk|move|stand|come|head|get|run)(?: over| right| and stand| and wait| to)* (?:there|that (?:spot|place|point|way)|this (?:spot|place|point)|where i(?:'m| am) (?:pointing|looking))|stand (?:right |over )*here|(?:wait )?over there|that way)\b/i,
    to: say({ do: 'there' })
  },
  {
    re: new RegExp(
      `^(?:(?:walk|wander|look|roam|stroll|move) (?:around|about)(?: (?:the|this) ${room})?|(?:take|have) a (?:walk|stroll|wander|look around)(?: around)?|go for a (?:walk|stroll|wander)|(?:go )?(?:and )?explore(?: (?:the|this) ${room})?|(?:go )?(?:and )?wander(?: off)?|stretch your legs|walk(?=\\s*[.!]*$))\\b`,
      'i'
    ),
    to: say({ do: 'explore' }),
    strict: true
  },
  // Pace and size.
  {
    re: /^(?:(?:(?:walk|go|move) )?(?:a (?:little )?bit |a little |much |even )?(?:(faster|quicker|more quickly)|(?:slower|more slowly))|(?:walk|go|move) (?:(quickly|fast|briskly)|slowly|slow)|(quickly)|slowly)\b/i,
    to: (hit) => ({ action: { do: 'pace', pace: hit[1] || hit[2] || hit[3] ? 'faster' : 'slower' } }),
    strict: true
  },
  {
    re: /^(?:speed up|hurry up|hurry|pick up the pace|run(?: faster)?|jog)\b/i,
    to: say({ do: 'pace', pace: 'faster' }),
    strict: true
  },
  {
    re: /^(?:slow down|not so fast|take your time)\b/i,
    to: say({ do: 'pace', pace: 'slower' }),
    strict: true
  },
  {
    re: /^(?:(?:walk|go) (?:normally|at (?:a )?normal (?:speed|pace))|normal (?:speed|pace))\b/i,
    to: say({ do: 'pace', pace: 'normal' }),
    strict: true
  },
  {
    re: /^(?:(?:get|grow|be|become|make yourself) )?(?:a (?:little )?bit |a little |much |even )?(?:(bigger|larger|taller)|(smaller|tiny|shorter)|(life[- ]?sized?|(?:normal|full|real|actual) size))\b/i,
    to: (hit) => ({ action: { do: 'size', size: hit[1] ? 'bigger' : hit[2] ? 'smaller' : 'life' } }),
    strict: true
  },
  {
    re: /^(?:grow(?: (?:up|taller|bigger))?|double your size|be (?:big|tall|huge|giant))\b/i,
    to: say({ do: 'size', size: 'bigger' }),
    strict: true
  },
  {
    re: /^(?:shrink|be (?:small|little))\b/i,
    to: say({ do: 'size', size: 'smaller' }),
    strict: true
  },
  // The face.
  feel(
    'happy',
    "(?:smile(?! for the)|grin|beam)(?: (?:at|for) (?:me|us))?|give (?:me|us) a (?:(?:big|little|nice) )?(?:smile|grin|laugh)|(?:laugh|giggle|chuckle)(?: (?:at|for) (?:me|us))?|be happy|cheer up|(?:do not|don't) be (?:so )?(?:sad|gloomy|upset)"
  ),
  feel('angry', 'frown|scowl'),
  feel('sad', 'pout|cry(?: for (?:me|us))?'),
  feel('surprised', '(?:make|pull) a (?:funny|silly) face'),
  feel(
    'sleepy',
    '(?:go to|pretend to) sleep|(?:act|pretend to be) asleep|close your eyes|(?:have|take) a nap|(?:doze|nod) off'
  ),
  feel(
    'calm',
    "wake up|open your eyes|relax|calm down|(?:do not|don't) be (?:so )?(?:angry|cross|mad|worried|scared)"
  ),
  ...FEELINGS.filter((feeling) => !['happy', 'angry', 'sad', 'sleepy', 'calm'].includes(feeling)).map(
    (feeling) => feel(feeling)
  ),
  // Gestures.
  perform(
    'wave',
    'wave(?: (?:hello|hi|goodbye|bye|(?:to|at) (?:me|us|them|everyone|everybody|the (?:camera|crowd|audience))|(?:your|both|with both|with your) (?:hands?|arms?)|back))*|give (?:me|us) a wave'
  ),
  {
    re: /^say (?:hello|hi|hey|goodbye|bye(?: bye)?)(?: to (?:me|us|them|everyone|everybody|the (?:camera|crowd|audience)|my \w+))?\b/i,
    to: say({ do: 'perform', move: 'wave' }),
    keep: true
  },
  perform('bow', '(?:take|do) a (?:little )?bow|give (?:me|us) a bow|bow(?: down| to me)?|curtsy'),
  perform('nod', '(?:do|give (?:me|us)) a nod|nod(?: your head)?(?: yes)?'),
  perform('shake', 'shake your head(?: no)?'),
  perform(
    'dance',
    "dance(?: (?:for|with) (?:me|us)| to (?:the|this|that|some) (?:music|song|tune|beat|radio|record)| a (?:little|bit)| (?:some|once) more)?|(?:do )?another dance|do (?:a|your|the|some|a little)(?: (?:little|happy|silly|funny|new|different))? danc(?:e|ing)|show (?:me|us) (?:your|some) (?:dance )?moves|start dancing|bust a move|boogie|(?:(?:how|what) about|fancy|may i have) (?:a|another|this|the next) dance|(?:it's )?time to dance"
  ),
  perform(
    'clap',
    '(?:clap|applaud)(?: your hands)?(?: for (?:me|us|them))?|give (?:me|us|them|yourself) a (?:round of applause|clap|big hand)'
  ),
  perform(
    'cheer',
    'cheer(?: for (?:me|us))?|celebrate|do a (?:victory|happy) (?:pose|cheer)|throw your (?:hands|arms) (?:up )?in the air|punch the air'
  ),
  perform('shrug', 'shrug(?: your shoulders)?|give (?:me|us) a shrug'),
  perform(
    'think',
    '(?:do|strike|make) a thinking (?:pose|face)|look thoughtful|pretend to think|have a think'
  ),
  perform('salute', 'salute(?: me)?|give (?:me|us) a salute'),
  perform('stretch', '(?:have|do|take) a (?:good |big )?stretch|stretch(?: (?:out|your arms|your back))?'),
  perform(
    'spin',
    '(?:do|give (?:me|us)) a (?:little )?(?:spin|twirl|pirouette)|spin(?: around)?|twirl(?: around)?'
  ),
  perform(
    'pose',
    '(?:strike|do) a pose|pose(?: for (?:me|us|a (?:photo|picture|selfie)|the camera))?|smile for the camera'
  ),
  perform(
    'drink',
    '(?:have|take|grab) (?:a|some|your) (?:drink|sip|coffee|tea|water|cup of (?:tea|coffee))|drink(?: (?:something|some water|your (?:coffee|tea|drink)))?'
  ),
  perform(
    'phone',
    '(?:answer|pick up) (?:the|your) phone|(?:take|make) (?:a|the|that) (?:phone )?call|pretend to be on the phone'
  ),
  perform('text', '(?:check|look at|get out|play with) your phone'),
  perform('read', 'read (?:(?:the|a|your) (?:paper|newspaper|book)|something)'),
  perform('knock', 'knock(?: (?:on|at) (?:the|that|a) (?:door|wall))?'),
  // "Do squats help?" is a question, so there is a word for how many.
  perform(
    'squat',
    '(?:do|give (?:me|us)|show (?:me|us)) (?:a|some|your|a few|a couple of|two|three|five|ten|another)(?: (?:quick|deep))? squats?|squat(?: down)?|crouch(?: down)?|bend your knees'
  ),
  perform(
    'jump',
    'jump(?: up(?: and down)?| (?:for|with) joy| in the air)?|(?:do|give (?:me|us)) a (?:(?:little|big|happy) )?(?:jump|hop|leap)|hop|leap(?: (?:for joy|in the air))?'
  ),
  perform('gasp', 'gasp(?: (?:in|with) (?:surprise|shock|amazement))?|(?:do|give (?:me|us)) a (?:big )?gasp'),
  perform(
    'whisper',
    '(?:tell|whisper) (?:me|us) (?:a|your|the) (?:little )?secret|share a secret(?: with (?:me|us))?|let me in on a secret|whisper(?: (?:something|a secret))?(?: (?:to (?:me|us)|in my ear))?'
  ),
  // Never "pray for me", which is no request for a gesture.
  perform('wish', 'make a wish|say a (?:little )?prayer|(?:put|press|hold) your (?:palms|hands) together'),
  perform('yawn', 'yawn|(?:do|have|give (?:me|us)) a (?:(?:big|little|long) )?yawn'),
  perform('guns', '(?:(?:do|make|give (?:me|us)|show (?:me|us)) (?:some |the |your )?)?finger guns'),
  perform(
    'peace',
    '(?:(?:do|make|flash|give (?:me|us)|show (?:me|us)) (?:a |the |your )?)?(?:peace|victory|v) sign'
  ),
  perform(
    'loosen',
    'shake it (?:off|out)|(?:loosen|limber|warm) up|shake (?:yourself|your (?:arms|legs|hands)) (?:out|loose)|shake out your (?:arms|legs|hands)'
  ),
  perform(
    'scan',
    '(?:scan|search|watch) the (?:horizon|distance|skyline)|(?:look|gaze|stare|peer) (?:off |out )?(?:into|in) the distance|shade your eyes|keep a look-?out'
  ),
  perform(
    'amaze',
    '(?:act|look|pretend) (?:like|as if) your (?:mind|head) (?:is|was|got|just got) blown|(?:do|show (?:me|us)) (?:a |the |your )?mind[- ]blown(?: (?:move|gesture|thing|face))?|blow your (?:own )?mind'
  ),
  {
    re: /^(?:surprise (?:me|us)|entertain (?:me|us)|do (?:a trick|anything|something(?: (?:else|cool|fun|funny|silly|different|interesting))?)|show (?:me|us) (?:a trick|something (?:cool|fun|funny|silly))|(?:do not|don't) just stand there)\b/i,
    to: say({ do: 'surprise' }),
    strict: true
  },
  // Hands.
  {
    re: /^(?:(?:give|do|gimme)(?: (?:me|us))? (?:a |another )?)?high[- ]?(?:five|5)\b|^(?:give|gimme)(?: me)? (?:five|5)\b/i,
    to: say({ do: 'hand', way: 'five' })
  },
  {
    re: /^(?:shake (?:my hand|hands)|(?:give me|hold out|put out) your hand|(?:hold|take) my hand|hold hands)\b/i,
    to: say({ do: 'hand', way: 'shake' })
  },
  {
    re: /^(?:(?:raise|lift(?: up)?) (?:(your|both|a) )?(?:(left|right) )?(hands?|arms?)(?: up)?|(?:put|hold|stick)(?: up)? (?:(your|both|a) )?(?:(left|right) )?(hands?|arms?) up|(hands|arms) up|reach for the (?:sky|ceiling))(?: (?:high|in the air|(?:over|above) your head))?\b/i,
    to: (hit) => {
      const one = hit[2] ?? hit[5]
      const single = /^(?:hand|arm)$/i.test(hit[3] ?? hit[6] ?? '') && !/^both$/i.test(hit[1] ?? hit[4] ?? '')
      return { action: { do: 'raise', hand: one ? side(one) : single ? 'right' : 'both' } }
    },
    strict: true
  },
  {
    re: /^(?:do (?:it|that) (?:again|one more time|once more)|again|one more time|once more|encore)\b/i,
    to: (_, scene) => (scene.repeat ? { action: { do: 'again' } } : undefined),
    strict: true
  },
  {
    re: /^(?:help|what (?:commands|moves|tricks) (?:can you do|do you know|are there|can i use)|what can i (?:say|ask you to do)|what can (?:i|we) do (?:in )?here|what can you show (?:me|us)|(?:show(?: me)?|list)(?: me)? (?:the |your |all )?(?:commands|moves|tricks))\b/i,
    to: say({ do: 'help' }),
    strict: true
  }
]

interface Clause {
  actions: Action[]
  question: string
}

/** What a clause is read with. */
interface Reading {
  text: string
  scene: Vocabulary
  vocative?: RegExp
  /** How many more orders may follow. */
  depth: number
  /** Whether it was put as a question: "can you sit down?" */
  asked: boolean
}

/** The order at the heart of a clause: without the name, the politeness and the "go and" before it. */
function heart(text: string, vocative: RegExp | undefined) {
  let s = text
  let asked = false
  for (let i = 0; i < 8; i++) {
    const before = s
    if (vocative) s = s.replace(vocative, '')
    const polite = s.match(politeAsk)
    if (polite) {
      asked = true
      s = plainly(s.slice(polite[0].length))
    }
    const start = s.match(/^(?:start|keep) /i)
    s = s.replace(filler, '')
    if (start && s !== before) s = plainly(s)
    if (s === before) break
  }
  s = s.replace(
    /^(?:go|come)(?: over)?(?: and)? (?=(?:sit|stand|wait|dance|turn|switch|light|play|start|put|take|get|grab|fetch|touch|stretch|jump|wave|bow|hide|join|meet|walk|point)\b)/i,
    ''
  )
  return { s, asked }
}

/** Read one clause and whatever follows it. Undefined when it is not an order. */
function read(
  text: string,
  scene: Vocabulary,
  vocative: RegExp | undefined,
  depth: number
): Clause | undefined {
  const { s, asked } = heart(text, vocative)
  const reading = { text, scene, vocative, depth, asked }
  // "Run to the window" is "walk to the window", quickly. "Run the tap" is not.
  const manner = manners.find(([words]) => words.test(s))
  const ways: [string, Action['how']][] = [[s, undefined]]
  if (manner) ways.unshift([s.replace(manner[0], manner[1]), manner[2]])
  for (const [words, how] of ways)
    for (const rule of rules) {
      // "No, stop!" and "Oh no, wait" are stops.
      const from = rule.stop ? words.replace(/^(?:(?:no|nope|hey|please|just)[,.! ]+)+/i, '') : words
      const hit = from.match(rule.re)
      const order = hit && rule.to(hit, scene)
      if (!order) continue
      const clause = finish(order, order.rest ?? from.slice(hit[0].length), rule, how, reading)
      if (clause) return clause
      if (clause === false) return undefined
    }
  // "No, the lamp." "And now the radio." "What about the window?"
  const about = s.match(/^(?:what|how) about (.+)$/i)
  const lead = text.slice(0, text.length - s.length)
  return scene.recent && (about || /\b(?:and|now|no|nope|not|sorry|next|then|also)\b/i.test(lead))
    ? likewise(scene.recent, about ? about[1] : s, { ...reading, depth: 1 })
    : undefined
}

/**
 * Read what follows an order. Undefined when the words go on, so that this was not the order: "follow me on
 * social media". False when they show that there was none at all: "come here, never mind".
 */
function finish(
  order: Found,
  rest: string,
  kind: Kind,
  how: Action['how'],
  reading: Reading
): Clause | false | undefined {
  const { text, scene, vocative, depth, asked } = reading
  const whole = rest
  let addressed = false
  let copies = 1
  let delay = 0
  for (let i = 0; i < 8; i++) {
    const before = rest
    const cut = rest.match(tail)
    if (cut) {
      const left = rest.slice(cut[0].length)
      // In "come here, now turn around" the "now" belongs to what comes next.
      const next = /^\s*,/.test(cut[0]) && /^ +(?!and\b|then\b)\w/i.test(left)
      if (!next || [tail, adverb, times, later].some((words) => words.test(left))) rest = left
    }
    rest = rest.replace(adverb, (_, quick) => ((how = quick ? 'quickly' : 'slowly'), ''))
    rest = rest.replace(times, (_, word, count) => {
      copies = word ? (/once/i.test(word) ? 1 : 2) : count ? numberOf(count) : 3
      return ''
    })
    rest = rest.replace(later, (_, count, unit) => ((delay = secondsOf(count, unit)), ''))
    if (scene.name)
      rest = rest.replace(
        new RegExp('^[, ]*' + escape(scene.name) + '\\b', 'i'),
        () => ((addressed = true), '')
      )
    if (rest === before) break
  }

  const action = how && paced.includes(order.action.do) ? { ...order.action, how } : order.action
  if (kind.stop) return halt(action, rest, addressed, reading)
  if (kind.before) {
    const more = read(
      rest.replace(/^[\s,.;:!?-]*(?:(?:and|then|so)\b[, ]*)*/i, ''),
      scene,
      vocative,
      depth - 1
    )
    if (!more) return undefined
    return isStop(more.actions[0]) ? more : { actions: [action, ...more.actions], question: more.question }
  }

  const actions = [...repeated(action, copies), ...(order.others ?? [])]
  if (delay) actions.unshift({ do: 'wait', seconds: delay })
  if ('ask' in action && action.ask) return { actions, question: text.trim() }
  const said = kind.keep ? text.slice(0, text.length - whole.length).trim() : ''
  if (/^[\s,.!?]*$/.test(rest)) return { actions, question: said && text.trim() }
  // Require a clause boundary. "Follow me on social media", "walk right through the door" and
  // "explore the market" are conversation.
  const clause =
    rest.match(/^(?:\s*([,;.!?]+)\s*| +(?:and|then|(while)|so) +)(?:(?:and|then|so) +)?(.+)$/i) ??
    (addressed ? rest.match(/^( )()\s*(.+)$/) : null)
  if (!clause) return undefined
  // "Dance while you tell me a story."
  const next = clause[2] ? plainly(clause[3].replace(/^you(?:'re| are)? /i, '')) : clause[3].trim()
  if (!next) return false
  if (pleased.test(next)) return { actions, question: said }

  const instead = (words: string): Clause | undefined => {
    const left = words.replace(/^[\s,.;:!?-]+/, '').replace(slip, '')
    return left ? (read(left, scene, vocative, depth - 1) ?? likewise(action, left, reading)) : undefined
  }
  const taken = next.match(retraction)
  if (taken) {
    const from = taken.index! + taken[0].length
    // "Follow me. Stop!" is a stop. "Go left, no, right" is right.
    const stop = read(next.slice(from - taken[1].length), scene, vocative, 0)
    if (stop && !stop.question && stop.actions.every(isStop)) return stop
    return instead(next.slice(from)) ?? false
  }
  const slipped = next.match(slip)
  const better = slipped && instead(next.slice(slipped[0].length))
  if (better) return better
  // "Explore? What does that mean?" asks about the word.
  if (clause[1]?.includes('?') && !asked) return false

  // "Go to the window and tell me about it" is one request.
  if (
    action.do === 'go' &&
    /^(?:tell me (?:more )?about|show me|explain|describe) (?:it|them|that|this|those)\b[\s.!?]*$/i.test(next)
  )
    return {
      actions: [{ do: 'show', what: action.to, ...(action.how && { how: action.how }) }],
      question: ''
    }
  if (depth > 0) {
    const then = spokenOf(action, scene)
    const more = read(next, then, vocative, depth - 1) ?? likewise(action, next, { ...reading, scene: then })
    if (more)
      return {
        // "Say hello and wave" is one wave.
        actions: [...actions, ...more.actions.filter((one, i) => i || !same(one, actions.at(-1)!))],
        question: [said, more.question].filter(Boolean).join('. ')
      }
  }
  if (kind.strict && !asks.test(heart(next, vocative).s)) return false
  return { actions, question: said ? text.trim() : next }
}

const same = (one: Action, other: Action) => JSON.stringify(one) === JSON.stringify(other)

/** "Spin three times". Turning right round more than once is a spin. */
function repeated(action: Action, copies: number): Action[] {
  if (copies < 2 || !repeats.includes(action.do)) return [action]
  const one: Action =
    action.do === 'turn' && action.side === 'around' ? { do: 'perform', move: 'spin' } : action
  return Array.from({ length: Math.min(5, Math.round(copies)) }, () => one)
}

/** A stop, and what the visitor wants after it. */
function halt(
  action: Action,
  rest: string,
  addressed: boolean,
  reading: Reading
): Clause | false | undefined {
  const { scene, vocative, depth } = reading
  if (unstop.test(rest)) return false
  if (/^[\s,.;:!?-]*$/.test(rest)) return { actions: [action], question: '' }
  // "Stop by the shop" and "wait until tomorrow" are not stops: a real one ends its clause.
  const apart = rest.match(/^\s*[,.;:!?-]+\s*(.+)$/) ?? (addressed ? rest.match(/^\s*(.+)$/) : null)
  const next = (apart ?? rest.match(/^ (?:and then|and|then) (.+)$/i))?.[1].trim()
  if (!next) return undefined
  const more = read(next, scene, vocative, depth - 1)
  if (more) {
    // A second stop says the same thing louder.
    const first = more.actions.findIndex((one) => !isStop(one))
    const stops = first < 0 ? more.actions : more.actions.slice(0, first)
    const others = first < 0 ? [] : more.actions.slice(first)
    return { actions: [...strongest(action, stops), ...others], question: more.question }
  }
  // "Stop and think about it" is advice.
  return apart || asks.test(next) ? { actions: [action], question: next } : undefined
}

/** "Go left, then right" and "show me the radio and the lamp": the same again with something else. */
function likewise(action: Action, text: string, reading: Reading): Clause | undefined {
  const { scene, depth } = reading
  const words = text.replace(/^(?:(?:and|then|now|next|also|please|to|at|on|by|over|towards?)\b[, ]*)+/i, '')
  let found: Found | undefined
  const way = words.match(/^(?:(my|the|your) )?(left|right|up|down)\b(?!\s*\?)/i)
  if (way && action.do === 'side' && /t$/i.test(way[2]))
    found = { action: { ...action, side: handOf(way[1], way[2]) }, rest: words.slice(way[0].length) }
  else if (way && action.do === 'turn' && /t$/i.test(way[2]))
    found = { action: { ...action, side: side(way[2]) }, rest: words.slice(way[0].length) }
  else if (way && action.do === 'glance')
    found = { action: { ...action, way: way[2].toLowerCase() as 'up' }, rest: words.slice(way[0].length) }
  else {
    const thing = which(words, scene, action.do === 'sit')
    const usable = scene.things?.some(({ id, use }) => use && id === thing?.id)
    const key = (['to', 'at', 'what', 'on'] as const).find((key) => key in action && key !== 'on')
    if (thing && action.do === 'sit') found = { action: { do: 'sit', on: thing.id }, rest: thing.rest }
    else if (thing && key && (action.do !== 'use' || usable))
      found = { action: { ...action, [key]: thing.id } as Action, rest: thing.rest.replace(whereabouts, '') }
  }
  if (!found) return undefined
  return finish(found, found.rest!, {}, undefined, { ...reading, text: words, depth: depth - 1 }) || undefined
}

/** One action for a stop said several ways. */
function strongest(first: Action, others: Action[]): Action[] {
  const all = [first, ...others]
  if (all.some((action) => action.do === 'stop')) return [{ do: 'stop' }]
  return all.filter((action, i) => all.findIndex((other) => other.do === action.do) === i)
}

/** Something to say, which can be done along with something to do. */
const telling =
  /^(?:(?:tell|read|sing|give) (?:me|us)|sing|say (?:hello|hi|hey|goodbye|bye|cheese|something)|talk|introduce yourself|explain|describe|teach (?:me|us))\b/i

/** Text about words rather than an order: a quotation, a title, something somebody said. */
const quoting =
  /["“”]|\b(?:say|says|said|told|tells|sign|song|lyric|lyrics|title|called|word|words|phrase|spell|translate|mean|means)\b/i

/**
 * Split a visitor's finished words into what the body should do and what is left to answer.
 * Text that holds no order comes back whole as the question.
 */
export function hear(text: string, scene: Vocabulary = {}): Heard {
  const question = typeof text === 'string' ? text.trim() : ''
  if (!question || question.length > LIMIT) return { actions: [], question }
  const plain = question.replace(/[’‘`]/g, "'").replace(/\s+/g, ' ')
  const vocative = scene.name
    ? new RegExp('^(?:(?:hey|hi|hello|ok|okay|yo)[, ]+)?' + escape(scene.name) + '(?:[,.!?:;-]+ *| +|$)', 'i')
    : undefined

  const whole = read(plain, scene, vocative, DEPTH)
  if (whole) return whole

  // "I like it here. Can you sit down?" ends in an order. The rest is still answered.
  const last = plain.match(/^(.{2,160}?[.!?])\s+([^.!?]+[.!?]*)$/)
  if (last && !quoting.test(last[1]) && !retraction.test(last[2])) {
    const order = read(last[2], scene, vocative, DEPTH)
    if (order && !order.question) return { actions: order.actions, question: last[1].trim() }
  }
  // "Tell me a story while you walk around" and "tell me a joke and sit down".
  const along =
    plain.match(/^(.{3,160}?),? (?:while|as) (?:you(?:'re| are)? )?(.+)$/i) ??
    plain.match(/^((?:(?!\b(?:how|to|who|that|when|about)\b).){3,80}?),? and (?:then )?(.+)$/i)
  if (along && !/["“”]/.test(plain) && telling.test(heart(along[1], vocative).s)) {
    const order = read(plainly(along[2]), scene, vocative, DEPTH)
    if (order && !order.question) return { actions: order.actions, question: along[1].trim() }
  }
  return { actions: [], question }
}

/** What "no, the other way" means after an order. */
export function opposite(action: Action): Action | undefined {
  switch (action.do) {
    case 'side':
      return { ...action, side: flip[action.side] }
    case 'turn':
      return action.side === 'around' ? undefined : { do: 'turn', side: 'around' }
    case 'glance':
      return action.way in flip ? { ...action, way: flip[action.way as keyof typeof flip] } : undefined
    case 'back':
      return { ...action, do: 'closer' }
    case 'closer':
    case 'ahead':
      return { ...action, do: 'back' }
    default:
      return undefined
  }
}

/** Orders that end a walk, a gesture or a reply rather than begin one. */
export const isStop = (action: Action) =>
  action.do === 'stop' || action.do === 'stay' || action.do === 'quiet'
