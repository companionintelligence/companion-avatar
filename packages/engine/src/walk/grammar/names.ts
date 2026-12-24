/** The scene's own things: which one a phrase names, and what can be started and stopped. */
import type { Action, Named, Vocabulary } from './orders.ts'

export const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** A label in the middle of a sentence: "the disk storage", but "the RAMAC 305" and "the Xerox Alto". */
export const inSentence = (label: string) => (/[A-Z]/.test(label.slice(1)) ? label : label.toLowerCase())

const made = new Map<string, RegExp>()
/** A pattern made from a scene's own words, built once. Never one with the visitor's words in it. */
function pattern(key: string, source: () => string) {
  let built = made.get(key)
  if (!built) made.set(key, (built = new RegExp(source(), 'i')))
  return built
}

/** Never "my": "look at my bike" is about the visitor's own. */
const articles = 'the|that|this|those|these|your|our|a|an|some|another|all|both'
export const article = new RegExp(`^(?:${articles})\\s+`, 'i')
/** "The big window", "the old kitchen table". */
const looks =
  'big|huge|giant|little|small|tiny|old|new|nice|lovely|beautiful|pretty|cute|cool|funny|strange|weird|odd|cosy|comfy|empty|other|tall|long|round|square|shiny|bright|dark|warm|wooden|brass|copper|glass|metal|red|green|blue|yellow|orange|white|black|brown|grey|gray|pink|purple|teal|golden|silver|kitchen|workshop|work|shop|room'
const describing = new RegExp(`^(?:(?:${looks}) ){1,3}(?=\\w)`, 'i')

/** The longest name at the start of a phrase, and what follows it. */
export function findNamed(phrase: string, scene: Vocabulary, seat?: boolean) {
  let text = phrase.trim()
  for (let i = 0; i < 2; i++) text = text.replace(article, '')
  const plain = text.replace(describing, '')
  // One of many comes last: "a jar" where there are jars.
  return (
    startsWith(text, scene, seat) ?? startsWith(plain, scene, seat) ?? startsWith(plain, scene, seat, true)
  )
}

function startsWith(text: string, scene: Vocabulary, seat?: boolean, one?: boolean) {
  let best: { id: string; rest: string; length: number } | undefined
  for (const { id, words, seat: sits } of scene.things ?? []) {
    if (seat && !sits) continue
    const name = pattern(`${one ? 'one' : 'name'} ${words.join('|')}`, () => {
      const names = one ? words.map((word) => word.replace(/([^s])s$/i, '$1')) : words
      const longest = [...names].sort((a, b) => b.length - a.length)
      return `^(?:${longest.map(escape).join('|')})(?:'s|s)?\\b`
    })
    const length = text.match(name)?.[0].length ?? 0
    if (length > (best?.length ?? 0)) best = { id, rest: text.slice(length), length }
  }
  return best
}

/** What a hand points at: "that", "this one here", "that big red thing over there". */
export const those = `(?:that|this|those|these)(?: (?:(?:${looks}) ){0,3}(?:one|thing)s?)?(?: (?:over )?(?:there|here))?`
const that = new RegExp(
  `^${those}(?=\\s*(?:[,.;!?]|$)|\\s+(?:and|then|please|now|for|on|off|up|down|out|over|to)\\b)`,
  'i'
)

const beside =
  /^ (?:(?:right |over )?(?:here|there)(?=\s*(?:[,.;!?]|$)|\s+(?:and|then|please|now|for)\b)|(?:next to|beside|by|near) (?:me|you)\b|(?:over |right )?(?:by|near|next to|beside|on|under|behind|opposite|in front of|against|in|at|from) (?=(?:the|your|that|this) ))/i
const spots = new RegExp(
  `^(?:the|your|that|this) (?:(?:${looks}) )*(?:wall|door|corner|floor|room|left|right|back|front|middle|end|kitchen|workshop|shop|studio|observatory)\\b`,
  'i'
)
/** "The chair by the window", "the jars on the shelf": which one is meant, and nothing more to do. */
export function placed(rest: string, scene: Vocabulary) {
  const near = rest.match(beside)?.[0]
  if (!near) return rest
  const place = rest.slice(near.length)
  if (!near.endsWith(' ')) return place
  const spot = place.match(spots)
  // "The lamp in the car" is somewhere else.
  return spot ? place.slice(spot[0].length) : (findNamed(place, scene)?.rest ?? rest)
}

/** Whether the scene itself calls one thing the other: "tape drives" and "other tape drives". */
const isOther = (one: Named, two: Named) => two.words.some((name) => one.words.includes(`other ${name}`))
const alike = (one: Named, two: Named) => (one.seat ? two.seat : isOther(one, two) || isOther(two, one))

const others = /^(?:(?:the|that|your) )?other\b(?: ones?\b)?/i
/** "The other one", which is clear only where there are two of a kind and one of them was spoken of. */
function theOther(phrase: string, scene: Vocabulary, seat?: boolean) {
  const other = phrase.match(others)
  const last = other && scene.things?.find(({ id }) => id === scene.it)
  if (!last) return undefined
  const rest = phrase.slice(other[0].length)
  // "The other chair" is not the same chair, and may well be a bench.
  const named = findNamed(rest, scene, seat)
  if (named && named.id !== last.id) return named
  const [one, more] = scene.things!.filter((thing) => thing !== last && alike(last, thing))
  return one && !more && (!seat || one.seat) ? { id: one.id, rest: named?.rest ?? rest } : undefined
}

/**
 * What a phrase points to: something with a name, "that" for what the visitor points at, or "it" for the last
 * thing that was spoken of.
 */
export function which(phrase: string, scene: Vocabulary, seat?: boolean, it = /^(?:it|them)\b/i) {
  const found = theOther(phrase, scene, seat) ?? findNamed(phrase, scene, seat)
  // "The other window", where there is only the one that was spoken of.
  if (found && found.id === scene.it && others.test(phrase)) return undefined
  if (found) return { id: found.id, rest: placed(found.rest, scene) }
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

/** What plays music here, or gives light. */
export const source = (kind: string, scene: Vocabulary) => {
  const things = scene.things?.filter(({ use }) => use)
  return /^light/i.test(kind)
    ? findNamed('light', { things })?.id
    : things?.find(({ use }) => use!.on.some((way) => /\bmusic\b/i.test(way)))?.id
}

/** What can be switched, at the start of a phrase: by its name, or "the music" for whatever plays it here. */
export function switchable(phrase: string, scene: Vocabulary) {
  const music = phrase.match(/^(?:(?:the|that|this|your) )?(?:music|song|tune)\b/i)
  const player = music && source('music', scene)
  if (player) return { id: player, rest: phrase.slice(music[0].length) }
  const found = which(phrase, scene, false, /^(?:it|that|this|them)\b/i)
  return found && scene.things!.some(({ id, use }) => use && id === found.id) ? found : undefined
}

/** Where something goes, after "on": "put it on the table" switches nothing. */
export const isPlace = (rest: string, scene: Vocabulary) =>
  article.test(rest.trim()) && !!findNamed(rest, scene)

/** What "it" means once a thing has been spoken of. */
export function speaking(it: string | undefined, scene: Vocabulary): Vocabulary {
  const thing = scene.things?.find(({ id }) => id === it)
  return thing ? { ...scene, it, moved: false, ...(thing.use && { switched: it }) } : scene
}

/** After "go to the chair", "it" is the chair. After "follow me" the avatar comes along. */
export const spokenOf = (action: Action, scene: Vocabulary): Vocabulary => ({
  ...speaking(
    'what' in action
      ? action.what
      : 'to' in action
        ? action.to
        : 'at' in action
          ? action.at
          : action.do === 'sit'
            ? (action.on ?? action.by)
            : undefined,
    scene
  ),
  following: action.do === 'follow'
})

/** The thing that a remark names last: "the lamp" in "the lamp is too bright". Nobody means one from long before. */
export function namedIn(remark: string, scene: Vocabulary): string | undefined {
  const words = remark.trim().split(' ').slice(-30)
  for (let from = words.length - 1; from >= 0; from--) {
    const found = findNamed(words.slice(from).join(' '), scene)
    if (found) return found.id
  }
  return undefined
}

/** "Play a record" also hears "play the record" and "play that old record", and "light the lamp" "light up the lamp". */
const loosely = (phrase: string) => {
  const [verb, ...words] = phrase.split(' ').map(escape)
  return [`${verb}(?: up)?`, ...words]
    .filter((word) => !new RegExp(`^(?:${articles})$`, 'i').test(word))
    .join(` (?:(?:${articles}|${looks}) )*`)
}

/** A scene's ways to start or stop something that begin with this word, however their little words are put. */
function waysToSay({ words, use, on }: Named, start: boolean, verb: string, it: boolean, that: boolean) {
  // Not its first word, which is what to do: "light the light".
  const name = new RegExp(` (?:(?:the|a|an|your) )?(?:${words.map(escape).join('|')})\\b`, 'i')
  // What can be turned off can be turned on.
  const other = use![start ? 'off' : 'on']
    .filter((way) => /^(?:turn|switch) o(?:n|ff)\b/i.test(way))
    .map((way) => way.replace(/ o(?:n|ff)\b/i, start ? ' on' : ' off'))
  const ways = [...use![start ? 'on' : 'off'], ...other]
    .filter((way) => way.split(' ')[0].toLowerCase() === verb)
    // "Stop spinning" is about the wheel while it spins, and otherwise about the avatar.
    .filter((way) => start || on || !/^stop (?:spinning|turning|playing)$/i.test(way))
    .flatMap((way) => [way, way.replace(/^(turn|switch|put) (on|off|out) (.+)$/i, '$1 $3 $2')])
  return [
    ...ways.map(loosely),
    // "Light the lamp" is also "light it", once the lamp has been spoken of.
    ...(it ? ways.map((way) => escape(way).replace(name, ' it')) : []),
    ...(that ? ways.map((way) => escape(way).replace(name, ' (?:that|this)(?: one)?')) : [])
  ]
}

const moving = '(?:spin(?:ning)?|turn(?:ing)?|mov(?:e|ing)|go(?:ing)?|play(?:ing)?|run(?:ning)?)'
/** "Make the wheel spin", "get the radio going", "give it a spin". */
const setGoing = new RegExp(
  `^(?:(?:make|set|get|let me see) (.+?) ${moving}(?: round| around)?|give (.+?) (?:a|another) (?:\\w+ )?(?:spin|turn|push|whirl))\\b(.*)$`,
  'i'
)
const starting = '(?:turn|switch|put) (?:back )?on|start(?: up)?|use|try(?: out)?|run'
/** "Turn down the radio" is about how loud it plays, and it plays on. */
const stopping =
  `(?:turn|switch|shut|put) (?:back )?(?:off?|out)|shut down|(?:stop|pause)(?: ${moving})?|kill|dim|mute|silence|` +
  // "Cut the onions" is work for a knife.
  'cut(?= (?:it|(?:the|that) (?:music|radio|tune|song|sound|lights?|lamp|lantern|drive))\\b)'
/** "Make the music stop", and "no more music" while there is some. */
const setStill =
  /^(?:make (.+?) stop|(?:no more|no|enough(?: of)?) (.+?))(?=,? (?:please|now|thanks|thank you)\b|[\s.!]*$)(.*)$/i
/** What starts some things and not others: a sign is lit, and a record is played. */
const fitting = '(light|play|spin)(?: up)?'
const change = new RegExp(`^(?:(${starting})|(${stopping})|${fitting}|turn|switch|put|shut|have) (.+)$`, 'i')

const stillMoving = /^ (?:from )?(?:spinn|turn|mov|go|play|runn)ing\b/i

interface Use {
  what: string
  on: boolean
  rest: string
}

/** Something to start or stop: in the scene's own words for it, or as "turn on the lamp" and "turn it off". */
export function findUse(text: string, scene: Vocabulary): Use | undefined {
  const things = (scene.things ?? []).filter((thing) => thing.use)
  if (!things.length) return undefined
  const spoken = { ...scene, it: scene.switched ?? scene.it }
  const ways = [...inItsWords(text, things, spoken), byName(text, things, spoken)]
  // The one that says the most: "turn it on" is no turn of the wheel.
  const best = ways.reduce(
    (best, way) => (way && way.rest.length < (best?.rest.length ?? Infinity) ? way : best),
    undefined
  )
  if (!best) return undefined
  // "Light it up."
  const rest = /^(?:start|light|fire)\b/i.test(text) ? best.rest.replace(/^ up\b/i, '') : best.rest
  // "Turn it over in your mind" says nothing of where it is.
  const named = !/\b(?:it|that|this|one)$/i.test(text.slice(0, text.length - best.rest.length))
  return { ...best, rest: named ? placed(rest, scene) : rest }
}

function* inItsWords(text: string, things: readonly Named[], scene: Vocabulary): Generator<Use> {
  const verb = text.split(' ')[0].toLowerCase()
  for (const thing of things)
    for (const start of [true, false]) {
      if (![...thing.use!.on, ...thing.use!.off].some((way) => way.toLowerCase().startsWith(`${verb} `)))
        continue
      const [it, that] = [scene.it === thing.id, scene.that === thing.id]
      const key = [verb, start, thing.on, it, that, ...thing.words, ...thing.use!.on, ...thing.use!.off].join(
        '|'
      )
      const ways = pattern(key, () => {
        // The longest first, because the first that fits wins.
        const longest = waysToSay(thing, start, verb, it, that).sort(
          (a, b) => b.split(' ').length - a.split(' ').length
        )
        return longest.length ? `^(?:${longest.join('|')})\\b` : '(?!)'
      })
      const hit = text.match(ways)
      if (hit) yield { what: thing.id, on: start, rest: text.slice(hit[0].length) }
    }
}

function byName(text: string, things: readonly Named[], scene: Vocabulary): Use | undefined {
  const find = (phrase: string) => switchable(phrase, scene)
  const going = text.match(setGoing)
  const set = going && find(going[1] ?? going[2])
  if (set && !set.rest) return { what: set.id, on: true, rest: going[3] }
  const ending = text.match(setStill)
  const over = ending && find(ending[1] ?? ending[2])
  if (over && !over.rest && (ending[1] || things.find(({ id }) => id === over.id)!.on))
    return { what: over.id, on: false, rest: ending[3] }

  const [, start, stop, fits, phrase] = text.match(change) ?? []
  const found = phrase ? find(phrase) : undefined
  const suits = (way: string) => way.toLowerCase().startsWith(`${fits.toLowerCase()} `)
  if (found && (start || (fits && things.find(({ id }) => id === found.id)!.use!.on.some(suits))))
    return { what: found.id, on: true, rest: found.rest }
  // "Stop the wheel spinning."
  if (found && stop) return { what: found.id, on: false, rest: found.rest.replace(stillMoving, '') }
  // "Turn the lamp on." "Radio off."
  const said = found ?? findNamed(text, { things })
  const way = said?.rest.match(/^shut/i.test(text) ? /^ (?:off|down)\b/i : /^ (?:back )?(?:(on)|off|out)\b/i)
  const rest = way ? said!.rest.slice(way[0].length) : ''
  return said && way && !(way[1] && isPlace(rest, scene)) ? { what: said.id, on: !!way[1], rest } : undefined
}
