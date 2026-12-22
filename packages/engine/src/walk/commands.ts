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

export type Action =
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
  /** The avatar's own left or right, or all the way round. */
  | { do: 'turn'; side: 'left' | 'right' | 'around' }
  | { do: 'face' }
  /** In front of the visitor, face to face. */
  | { do: 'front' }
  /** Out of the visitor's way. */
  | { do: 'aside' }
  /** Once round a thing, or in a small circle when none is named. */
  | { do: 'round'; what?: string }
  /** Once round the visitor. */
  | { do: 'orbit' }
  /** To a thing, or only so far toward it. */
  | { do: 'go'; to: string; metres?: number }
  | { do: 'look'; at: string }
  /** Look some way for a moment: the avatar's own left and right, or the spot the visitor points at. */
  | { do: 'glance'; way: 'up' | 'down' | 'left' | 'right' | 'there' }
  | { do: 'point'; at: string }
  /** Walk to a thing, point it out and say what it is. `ask` when the visitor also put a question. */
  | { do: 'show'; what: string; ask?: true }
  /** Walk to a thing and start it or stop it. Without `on`, whichever it is not doing now. */
  | { do: 'use'; what: string; on?: boolean }
  /** Walk to a thing and put a hand on it. */
  | { do: 'touch'; what: string }
  /** Show everything here, one thing after another. With `stops`, so many that have not been shown yet. */
  | { do: 'tour'; stops?: number }
  /** Carry on with the walk that a stop or a question cut short. */
  | { do: 'resume' }
  /** The spot the visitor is pointing at. */
  | { do: 'there' }
  | { do: 'explore' }
  | { do: 'sit'; on?: string }
  | { do: 'stand' }
  | { do: 'perform'; move: Move }
  | { do: 'feel'; feeling: Feeling }
  | { do: 'pace'; pace: 'slower' | 'faster' | 'normal' }
  | { do: 'size'; size: 'bigger' | 'smaller' | 'life' }
  /** Back to where the scene began. */
  | { do: 'home' }
  | { do: 'again' }
  | { do: 'help' }

/** Something in the scene that can be named. */
export interface Named {
  id: string
  /** Every way to say it, without "the". */
  words: readonly string[]
  seat?: boolean
  /** For something that can be started and stopped: the ways to ask for each. */
  use?: { on: readonly string[]; off: readonly string[] }
}

export interface Vocabulary {
  /** The avatar's name, which may open or close any order. */
  name?: string
  things?: readonly Named[]
  /** What "it" means in "turn it on" and "sit on it": the last thing that was spoken of. */
  it?: string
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

const politeAsk =
  /^(?:(?:can|could|will|would|won't|can't) (?:you|we)|would you mind|do you want to|why don't (?:you|we))\b[, ]*/i
const filler =
  /^(?:(?:ok(?:ay)?|al ?right|all right|well|so|now|then|and|hey|hi|hello|yo|um+|uh+|er+|oh|ah|yes|yeah|yep|sure|great|perfect|please|just|kindly|maybe|go ahead and|let(?: me|'s) see you(?= \w)|let's|let us|i(?:'d| would) like you to|i (?:want|need) you to|you (?:can|should|may)|try to)\b|right(?=,))[, .!]*/i

/** Words that end an order without changing it. */
const tail =
  /^[, ]*\b(?:please|now|right now|right away|for (?:me|us|(?:a|one) (?:moment|minute|second|sec|bit|while))|with me|a (?:little )?bit|a little|thanks|thank you|okay|ok|again|instead|quickly|slowly|over there|together|everyone|my friend)\b/i

/** A change of mind. It can come after the question too, in the same final transcript. */
const retraction = new RegExp(
  '(?:^|[.!?;,]\\s*)(?:(?:actually|please|wait|sorry|oops|but|on second thoughts?)[,\\s.!?]+){0,3}(?:' +
    [
      'no(?! (?:one|body|problem|worries|matter|way|doubt)\\b)',
      "(?:do not|don't)(?=\\s*(?:[.!?,]|$)|\\s+(?:do|move|come|walk|go|follow|bother|sit|stand|wave|dance|stop)\\b)",
      'never ?mind',
      'never(?=\\s*(?:[.!?,]|$))',
      'instead(?! of\\b)',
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
/** The few things that take a stop back. "Stop! Don't move." is a stop said twice. */
const unstop =
  /\b(?:never ?mind|scratch that|cancel that|forget (?:it|that)|(?:i|i've|i have) changed my mind|keep going|carry on)\b/i

/** Starts of a question or a request, to tell "take a walk and tell me" from "take a walk, that's my advice". */
const asks =
  /^(?:what|why|how|when|where|who|whom|whose|which|is|are|am|was|were|do|does|did|can|could|will|would|should|may|might|has|have|had|tell|show|explain|describe|let|give|sing|say|read|help|teach|remind|make|find|play|talk|introduce|name|list|compare|i|i'm|i've|i'd|we|you)\b/i

interface Rule {
  re: RegExp
  /** The order, or nothing when the words that follow are not something in this scene. */
  to: (hit: RegExpMatchArray, scene: Vocabulary) => { action: Action; rest?: string } | undefined
  /** A stop: obeyed before anything else and never taken for a change of mind. */
  stop?: true
  /** Words people also use in conversation: what follows must be a question or a request. */
  strict?: true
}

const say = (action: Action) => () => ({ action })
const flip = { left: 'right', right: 'left' } as const
type Side = keyof typeof flip
const side = (text: string) => text.toLowerCase() as Side

const article = /^(?:the|that|this|those|these|your|my|our|a|an|some)\s+/i

/** One easy step of the avatar's, metres. */
const pace = 0.65
const numbers = 'one two three four five six seven eight nine ten'.split(' ')
const amount =
  '(half an?|an?|' +
  numbers.join('|') +
  '|a couple(?: of)?|a few|some|\\d{1,2}(?:\\.\\d+)?)(?: (small|little|tiny|short|big|large|long|giant|more))? ?(steps?|paces?|met(?:er|re)s?|m|feet|foot|ft|yards?)'
const directions =
  '((?:to )?(?:(?:my|the|your) )?(?:left|right)(?: of me)?|forwards?|(?:straight )?ahead|backwards?|back|away(?: from me)?|(?:closer|nearer)(?: to me)?|towards? me)'

const metres = (count: string, size: string | undefined, unit: string) => {
  const word = count.toLowerCase()
  const many = /^half/.test(word)
    ? 0.5
    : /couple/.test(word)
      ? 2
      : /few|some/.test(word)
        ? 3
        : numbers.includes(word)
          ? numbers.indexOf(word) + 1
          : Number(word) || 1
  const each = /^(?:s|p)/i.test(unit) ? pace : /^y/i.test(unit) ? 0.91 : /^f/i.test(unit) ? 0.305 : 1
  const by = !size || /more/i.test(size) ? 1 : /big|large|long|giant/i.test(size) ? 1.5 : 0.5
  return Math.round(Math.max(0.2, Math.min(8, many * each * by)) * 100) / 100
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

/** What a phrase points to: something with a name, or "it" for the last thing that was spoken of. */
function which(phrase: string, scene: Vocabulary, seat?: boolean, it = /^(?:it|them)\b/i) {
  const found = findNamed(phrase, scene, seat)
  if (found) return found
  const hit = phrase.match(it)
  const last = hit && scene.things?.find((thing) => thing.id === scene.it)
  return last && (!seat || last.seat) ? { id: last.id, rest: phrase.slice(hit![0].length) } : undefined
}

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
    return found && { action: action(found.id), rest: found.rest }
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
            ? action.on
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
  {
    re: /^(?:stop (?:talking|speaking)|be quiet|quiet(?: down| please)?|shush|sh+|hush|shut up|silence|enough talking)\b/i,
    to: say({ do: 'quiet' }),
    stop: true
  },
  {
    re: /^(?:stop (?:walking|moving|following(?: me)?|exploring|wandering|there|here|right (?:there|here)|where you are)|stay(?: (?:right )?(?:here|there)| put| still| where you are| in place)?|wait (?:right )?(?:here|there)|wait for me|(?:stand|hold|keep|sit) still|(?:do not|don't) (?:follow(?: me)?|move|walk(?: away)?|come (?:any )?(?:closer|nearer|here)|go(?: (?:anywhere|away))?|leave))\b/i,
    to: say({ do: 'stay' }),
    stop: true
  },
  {
    re: /^(?:wait(?: a (?:moment|minute|second|sec|bit))?|hold (?:on|it)|hang on|pause|one moment|just a (?:moment|second|sec))\b/i,
    to: say({ do: 'stay' }),
    stop: true
  },
  {
    re: /^(?:stop(?:[,!. ]+stop)*(?: (?:it|that|this|everything|now|right now|at once|immediately|dancing|waving|clapping|doing that|what you're doing))?|freeze|halt|whoa|enough|that's enough|cancel(?: that| it)?)\b/i,
    to: say({ do: 'stop' }),
    stop: true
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
      `^(?:(?:(?:give|show|take) (?:me|us)(?: on)?|do|start) (?:a|the|your) (?:(?:quick|little|short|full|grand|guided) )*tour(?: (?:of|around|round) (?:the|this|your) ${room})?|show (?:me|us) (?:around|round|everything|what you(?:'ve got| have))(?: (?:the|this|your) ${room})?${here})\\b`,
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
    re: /^(?:(?:keep (?:going|walking|moving|exploring)|carry on|go on|continue|resume)(?: (?:walking|exploring|(?:with )?(?:the|your) (?:tour|walk)|where (?:we|you) (?:left off|were)))?(?: then)?|(?:(?:go|get) )?back to (?:the|your) tour|finish (?:the|your) (?:tour|walk))\b/i,
    // Once the talk has moved on, "go on" is about the talk. "Go on with the tour" never is.
    to: (hit, scene) =>
      scene.paused && (!scene.moved || /tour|walk|explor|mov/i.test(hit[0]))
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
  // Places and things come before sides, so "the right terminal" is a terminal and not a direction.
  {
    re: /^(?:(?:take|lead|bring|walk|guide) me (?:over )?to|(?:go |come )?(?:and )?(?:check out|have a look at|take a look at|visit)|(?:go|come) (?:and )?(?:see|look at|explain|show me)|show me(?: to)?|let me see|let's (?:see|look at)|introduce me to|i(?:'d| would) like to see|i want to see) (.+)$/i,
    to: named((what) => ({ do: 'show', what }))
  },
  {
    re: /^(?:tell me (?:more |something )?about|talk (?:to me )?about|explain|describe|what(?:'s| is| are)|what do) (.+)$/i,
    to: (hit, scene) => {
      const found = findNamed(hit[1], scene)
      // "What are the tape drives for?" is still about them. The question goes on to the reply engine.
      return found && /^[^,.;!?]{0,40}[.!?]*$/.test(found.rest)
        ? { action: { do: 'show', what: found.id, ask: true }, rest: '' }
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
    re: /^(?:(?:go|walk|head|move|come|step|wander|stroll|run|get|return)(?: (?:back|on|right|straight|over|across|up|down|along|closer|nearer))*(?: and stand)? (?:to|towards?|by|near|next to|beside|in front of|over to|at)|stand (?:over )?(?:by|near|next to|beside|in front of|at)|(?:meet me|wait(?: for me)?) (?:over )?(?:at|by|near|next to|beside)|(?:go |come )(?:and )?look (?:out(?: of)?|through|in|into|inside)|approach) (.+)$/i,
    to: named((to) => ({ do: 'go', to }))
  },
  { re: /^follow me (?:over |back )?to (.+)$/i, to: named(() => ({ do: 'follow' })) },
  {
    re: /^(?:(?:walk|go|run|stroll|wander|head)(?: (?:all the way|right|once))? (?:around|round)|circle(?: around| round)?) (.+)$/i,
    to: named((what) => ({ do: 'round', what }))
  },
  {
    re: /^(?:touch|tap|pat|stroke|feel|(?:put|lay|rest) (?:your|a) hand on|reach (?:out )?(?:for|to)) (.+)$/i,
    to: named((what) => ({ do: 'touch', what }))
  },
  {
    re: /^(?:look|glance|gaze|turn|stare|peek)(?: over| back)? (?:at|towards?|to face|to|out(?: of)?|through|into|inside) (.+)$/i,
    to: named((at) => ({ do: 'look', at }))
  },
  { re: /^face (.+)$/i, to: named((at) => ({ do: 'look', at })) },
  { re: /^point (?:over )?(?:at|to|towards?|out) (.+)$/i, to: named((at) => ({ do: 'point', at })) },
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
  // Round the visitor, in front of them, and out of their way.
  {
    re: /^(?:(?:walk|go|run|dance)(?: (?:all the way|right|once))? (?:around|round) me|circle me|do a lap (?:around|of) me)\b/i,
    to: say({ do: 'orbit' })
  },
  {
    re: /^(?:(?:walk|go|run) (?:around )?in (?:a )?circles?|(?:walk|do|make) a (?:circle|lap)|do laps)\b/i,
    to: say({ do: 'round' })
  },
  {
    re: /^(?:(?:(?:come|go|get|walk|move|step|stand|wait)(?: (?:over|round|around|right|back|and stand))* )?(?:(?:in front of|opposite|across from) me|where i can see you|face to face(?: with me)?)|let me (?:see|have a look at) you|i (?:can't|cannot) see you)\b/i,
    to: say({ do: 'front' })
  },
  {
    re: /^(?:(?:(?:get|move|step|stand|go) )?(?:out of (?:the|my) (?:way|road)|aside|to one side)|make way|(?:let me|i need to|can i) get (?:past|through|by)|let me (?:past|through|by|pass)|you(?:'re| are) (?:standing )?in (?:the|my) way|you(?:'re| are) blocking (?:me|my view|the (?:view|way|door)))\b/i,
    to: say({ do: 'aside' })
  },
  {
    re: /^(?:(?:walk|move|step)(?: straight)? (?:forwards?|ahead)|(?:go|keep going|come) forwards?|(?:go|walk|keep going) straight (?:ahead|on)|straight ahead)\b/i,
    to: say({ do: 'ahead' })
  },
  {
    re: /^(?:follow (?:me|along)(?: around)?|follow behind me|keep following(?: me)?|keep up with me|come along(?: with me)?|(?:walk|come|stay|move) (?:along )?with me|(?:walk|stay) (?:beside|alongside|next to|close to|near) me|(?:go for|take) a walk with me)\b/i,
    to: say({ do: 'follow' })
  },
  {
    re: /^(?:(?:come|move|step|get|walk|stand)(?: in)?(?: a (?:little )?bit| a little| even| much)? (?:closer|nearer)(?: to me)?|closer|step in)\b/i,
    to: say({ do: 'closer' })
  },
  {
    re: /^(?:(?:step|move|stand|walk|scoot)(?: a (?:little )?bit| a little| a step| one step)? (?:back|backwards?|further away|away(?: from me)?)(?: a (?:little )?bit| a little| a step)?|back (?:up|off|away)(?: a (?:little )?bit| a little| a step)?|give me (?:some|a (?:little|bit of|little bit of)|more) (?:space|room)|(?:(?:you're|you are|that's) )?too close(?: to me)?)\b/i,
    to: say({ do: 'back' })
  },
  { re: /^go away(?: from me)?\b/i, to: say({ do: 'back', metres: 2.5 }) },
  {
    re: /^(?:go (?:back )?home|go back(?: to (?:your (?:place|spot|mark|start(?:ing)? (?:point|place|position|spot))|where you (?:were|started|began)|the (?:start|beginning|middle)))?|return(?: to (?:your (?:place|spot)|the start))?|back to your (?:place|spot|mark)|reset(?: (?:your )?position)?)\b/i,
    to: say({ do: 'home' })
  },
  {
    re: /^(?:come (?:over )?(?:and )?)?stand (?:right )?(?:here )?(?:next to|beside|by|near|alongside|with) me\b/i,
    to: say({ do: 'come' })
  },
  {
    re: /^(?:come (?:(?:right|straight|back|on) )?(?:over )?(?:here|to me|back)|come (?:on )?over|(?:walk|get|move) (?:right |back |over )*(?:here|to me)|get over here|over here|come)\b/i,
    to: say({ do: 'come' })
  },
  {
    re: /^(?:walk|go|move|step|come|stand)(?: over)?(?: to| on| by)?(?: (my|the|your))? (left|right)(?:(?: hand)? side(?: of me)?| of me)?\b/i,
    to: (hit) => ({
      // Facing the visitor, the avatar's own left is the visitor's right.
      action: { do: 'side', side: hit[1]?.toLowerCase() === 'your' ? flip[side(hit[2])] : side(hit[2]) }
    })
  },
  {
    re: /^(?:face me|turn (?:(?:back )?(?:to|towards?) (?:me|face me)|back)|look (?:right |straight |back )?(?:at|towards?) (?:me|the camera)|look (?:over )?here|eyes on me)\b/i,
    to: say({ do: 'face' })
  },
  {
    re: /^(?:turn (?:all the way |right )?(?:around|round|about)|(?:show me|turn) your back(?: (?:on|to) me)?|face (?:away|the other way)|look (?:behind you|over your shoulder|the other way))\b/i,
    to: say({ do: 'turn', side: 'around' })
  },
  {
    re: /^turn (?:to )?(?:the |your )?(left|right)\b/i,
    to: (hit) => ({ action: { do: 'turn', side: side(hit[1]) } })
  },
  {
    re: /^look (?:over |up |down )?there\b/i,
    to: say({ do: 'glance', way: 'there' })
  },
  {
    re: /^look (?:down )?at your (?:feet|shoes|boots|toes)\b/i,
    to: say({ do: 'glance', way: 'down' })
  },
  {
    re: /^look (?:(up|down)(?: (?:at|to) the (?:sky|stars|ceiling|floor|ground))?|(?:over )?(?:to )?(?:(my|your|the) )?(left|right))\b/i,
    to: (hit) => {
      const hand = hit[3] && side(hit[3])
      // Facing the visitor, their left is the avatar's right.
      const way = hand ? (hit[2]?.toLowerCase() === 'my' ? flip[hand] : hand) : hit[1].toLowerCase()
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
    re: /^(?:sit (?:back )?down(?: (?:here|there|with me|next to me))?|sit (?:here|there|with me|next to me|beside me)|sit yourself down|(?:have|take|grab|find|pull up) a (?:seat|chair)|be seated|(?:make yourself|get) comfortable|sit)\b/i,
    to: say({ do: 'sit' })
  },
  {
    re: /^(?:stand (?:back )?up|get (?:back )?up|get (?:back )?(?:to|on) your feet|on your feet)\b/i,
    to: say({ do: 'stand' })
  },
  {
    re: /^(?:(?:go|walk|move|stand|come|head)(?: over| right| and stand| to)* (?:there|that (?:spot|place|point)|this (?:spot|place|point)|where i(?:'m| am) (?:pointing|looking))|stand (?:right |over )*here|over there)\b/i,
    to: say({ do: 'there' })
  },
  {
    re: new RegExp(
      `^(?:(?:walk|wander|look|roam|stroll|move) (?:around|about)(?: (?:the|this) ${room})?|(?:take|have) a (?:walk|stroll|wander|look around)(?: around)?|go for a (?:walk|stroll|wander)|explore(?: (?:the|this) ${room})?|stretch your legs)\\b`,
      'i'
    ),
    to: say({ do: 'explore' }),
    strict: true
  },
  // Pace and size.
  {
    re: /^(?:(?:walk|go|move) )?(?:a (?:little )?bit |a little |much |even )?(?:(faster|quicker|more quickly)|(slower|more slowly))\b/i,
    to: (hit) => ({ action: { do: 'pace', pace: hit[1] ? 'faster' : 'slower' } }),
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
  { re: /^grow\b/i, to: say({ do: 'size', size: 'bigger' }), strict: true },
  { re: /^shrink\b/i, to: say({ do: 'size', size: 'smaller' }), strict: true },
  // The face.
  feel(
    'happy',
    '(?:smile(?! for the)|grin|beam)(?: (?:at|for) (?:me|us))?|give (?:me|us) a (?:(?:big|little|nice) )?(?:smile|grin)'
  ),
  feel('angry', 'frown|scowl'),
  feel('sad', 'pout'),
  ...FEELINGS.filter((feeling) => !['happy', 'angry', 'sad'].includes(feeling)).map((feeling) =>
    feel(feeling)
  ),
  // Gestures.
  perform(
    'wave',
    'wave(?: (?:hello|hi|goodbye|bye|to me|at me|to the camera|your hand|your arm|back))*|give (?:me|us) a wave'
  ),
  perform('bow', '(?:take|do) a (?:little )?bow|give (?:me|us) a bow|bow(?: down| to me)?|curtsy'),
  perform('nod', '(?:do|give (?:me|us)) a nod|nod(?: your head)?(?: yes)?'),
  perform('shake', 'shake your head(?: no)?'),
  perform(
    'dance',
    'dance(?: (?:for|with) (?:me|us)| a (?:little|bit)| (?:some|once) more)?|(?:do )?another dance|do (?:a|your|the|some|a little)(?: (?:little|happy|silly|funny|new|different))? danc(?:e|ing)|show (?:me|us) (?:your|some) (?:dance )?moves|start dancing|bust a move|boogie'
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
    '(?:do|give (?:me|us)|show (?:me|us)) (?:a|some|your|a few|a couple of|two|three|five|ten|another)(?: (?:quick|deep))? squats?|squat(?: down)?|bend your knees'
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

/** Read one clause and whatever follows it. Undefined when it is not an order. */
function read(
  text: string,
  scene: Vocabulary,
  vocative: RegExp | undefined,
  depth: number
): Clause | undefined {
  let s = text
  let asked = false
  for (let i = 0; i < 8; i++) {
    const before = s
    if (vocative) s = s.replace(vocative, '')
    const polite = s.match(politeAsk)
    if (polite) {
      asked = true
      s = s.slice(polite[0].length)
    }
    s = s.replace(filler, '')
    if (s === before) break
  }

  for (const rule of rules) {
    // "No, stop!" and "Oh no, wait" are stops. Elsewhere "no" is an answer.
    const from = rule.stop ? s.replace(/^(?:(?:no|nope|hey|please|just)[,.! ]+)+/i, '') : s
    const hit = from.match(rule.re)
    const order = hit && rule.to(hit, scene)
    if (!order) continue

    let rest = order.rest ?? from.slice(hit[0].length)
    let addressed = false
    for (let i = 0; i < 6; i++) {
      const before = rest
      rest = rest.replace(tail, '')
      if (scene.name)
        rest = rest.replace(
          new RegExp('^[, ]*' + escape(scene.name) + '\\b', 'i'),
          () => ((addressed = true), '')
        )
      if (rest === before) break
    }

    if (rule.stop) {
      if (unstop.test(rest)) return undefined
      if (/^[\s,.;:!?-]*$/.test(rest)) return { actions: [order.action], question: '' }
      // "Stop by the shop" and "wait until tomorrow" are not stops: a real one ends its clause.
      const next = rest.match(/^\s*[,.;:!?-]+\s*(.+)$/) ?? (addressed ? rest.match(/^\s*(.+)$/) : null)
      if (!next) continue
      const more = read(next[1], scene, vocative, 0)
      // A second stop says the same thing louder.
      if (more && more.actions.every((action) => ['stop', 'stay', 'quiet'].includes(action.do)))
        return { actions: strongest(order.action, more.actions), question: more.question }
      return { actions: [order.action], question: next[1].trim() }
    }

    if (order.action.do === 'show' && order.action.ask)
      return { actions: [order.action], question: text.trim() }
    if (/^[\s,.!?]*$/.test(rest)) return { actions: [order.action], question: '' }
    // Require a clause boundary. "Follow me on social media", "walk right through the door" and
    // "explore the market" are conversation.
    const clause =
      rest.match(/^(?:\s*([,;.!?]+)\s*| +(?:and|then|while|so) +)(?:(?:and|then|so) +)?(.+)$/i) ??
      (addressed ? rest.match(/^( )\s*(.+)$/) : null)
    if (!clause) return undefined
    const next = clause[2].trim()
    if (!next || retraction.test(next)) return undefined
    // "Explore? What does that mean?" asks about the word.
    if (clause[1]?.includes('?') && !asked) return undefined

    // "Go to the window and tell me about it" is one request.
    if (
      order.action.do === 'go' &&
      /^(?:tell me (?:more )?about|show me|explain|describe) (?:it|them|that|this|those)\b[\s.!?]*$/i.test(
        next
      )
    )
      return { actions: [{ do: 'show', what: order.action.to }], question: '' }
    if (depth > 0) {
      const more = read(next, spokenOf(order.action, scene), vocative, depth - 1)
      if (more) return { actions: [order.action, ...more.actions], question: more.question }
    }
    if (rule.strict && !asks.test(next)) return undefined
    return { actions: [order.action], question: next }
  }
  return undefined
}

/** One action for a stop said several ways. */
function strongest(first: Action, others: Action[]): Action[] {
  const all = [first, ...others]
  if (all.some((action) => action.do === 'stop')) return [{ do: 'stop' }]
  return all.filter((action, i) => all.findIndex((other) => other.do === action.do) === i)
}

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
  return { actions: [], question }
}

/** Orders that end a walk, a gesture or a reply rather than begin one. */
export const isStop = (action: Action) =>
  action.do === 'stop' || action.do === 'stay' || action.do === 'quiet'
