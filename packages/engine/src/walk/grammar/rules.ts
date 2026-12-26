/** Every order, by the words it is given in. */
import { FEELINGS, flip, opposite, type Action, type Feeling, type Move, type Vocabulary } from './orders.ts'
import { article, findNamed, findUse, isPlace, placed, source, switchable, those, which } from './names.ts'
import { alone, bit, howMany, moment, much, nouns, numberOf, secondsOf, span } from './phrasing.ts'

/** An order, any that come with it, and the words that are left when that is not simply what follows. */
export interface Found {
  action: Action
  others?: readonly Action[]
  rest?: string
}

export interface Kind {
  /** A stop: obeyed before anything else and never taken for a change of mind. */
  stop?: true
  /** Words people also use in conversation: what follows must be a question or a request. */
  strict?: true
  /** A saying when "and" follows, unless that is an order or a question too: "stand up and be counted". */
  saying?: true
  /** It means something only when another order follows: "wait a minute, then come here". */
  before?: true
  /** The words are answered as well: "say hello". */
  keep?: true
  /** Never after "can you" or "I want you to", which make a question or a wish of it: "I want you to be happy". */
  direct?: true
  /** Obeyed after an outcry too, as every stop is: "whoa, slow down". */
  cried?: true
}

interface Rule extends Kind {
  re: RegExp
  /** The order, or nothing when the words that follow are not something in this scene. */
  to: (hit: RegExpMatchArray, scene: Vocabulary) => Found | undefined
}

const say = (action: Action) => () => ({ action })
/** Any of these at the start of a clause, as whole words. */
const from = (...ways: string[]) => new RegExp(`^(?:${ways.join('|')})\\b`, 'i')

type Side = 'left' | 'right'
const side = (text: string) => text.toLowerCase() as Side
/** A side as the visitor sees it. Facing them, the avatar's own left is their right. */
export const handOf = (whose: string | undefined, hand: string) =>
  /^your$/i.test(whose ?? '') ? flip[side(hand)] : side(hand)
/** For its head, its arms and a turn on the spot: the avatar's own side, unless the visitor means theirs. */
const ownSide = (whose: string | undefined, hand: string) =>
  /^my$/i.test(whose ?? '') ? flip[side(hand)] : side(hand)

/** The same order to the side that is named after it: "turn right. No, left." */
export function sideways(action: Action, whose: string | undefined, way: string): Action | undefined {
  const upright = !/t$/i.test(way)
  if (action.do === 'glance')
    return { ...action, way: upright ? (way.toLowerCase() as 'up') : ownSide(whose, way) }
  if (upright) return undefined
  if (action.do === 'side') return { ...action, side: handOf(whose, way) }
  if (action.do === 'turn') return { ...action, side: ownSide(whose, way) }
  return action.do === 'raise' ? { ...action, hand: ownSide(whose, way) } : undefined
}

/** "Right now" and "right here" are no side. */
const leftRight = '(left|right(?! (?:now|away|here|there|where)\\b))'

/** One easy step of the avatar's, metres. */
const pace = 0.65
const amount =
  '(?:(?:about|around|roughly|maybe) )?' +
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
  if (hand) return { do: 'side', side: handOf(hand[1]?.trim(), hand[2]), metres: length }
  if (/^(?:forward|straight|ahead)/i.test(direction)) return { do: 'ahead', metres: length }
  if (/^(?:back|away)/i.test(direction)) return { do: 'back', metres: length }
  return { do: 'closer', metres: length }
}
const nudge = (whose: string | undefined, hand: string): Action => ({
  do: 'side',
  side: handOf(whose, hand),
  metres: pace
})

const named =
  (action: (id: string) => Action): Rule['to'] =>
  (hit, scene) => {
    const found = which(hit[1], scene)
    return found && { action: action(found.id), rest: found.rest }
  }

/** Where a seat is: "sit across from me", "sit down, right in front of me". No second order, to stand there. */
const facingMe =
  ',?(?: (?:right|directly|just))? ' +
  '(?:(?:opposite|across(?: the table)? from|in front of|facing|face to face with) (?:me|the camera)|where i can see you)'

/** On a seat, or by a thing. "The chair opposite me" is the one across, of all that have the name. */
const sit =
  (where: 'on' | 'by'): Rule['to'] =>
  (hit, scene) => {
    const on = where === 'on'
    const found = which(hit[1], scene, on)
    if (!found) return undefined
    const across = found.rest.match(from(facingMe))
    return {
      action: { do: 'sit', ...(on ? { on: found.id } : { by: found.id }), ...(across && { across: true }) },
      rest: found.rest.slice(across?.[0].length)
    }
  }

const determiner = '(?:the|this|that|my|our|your)'
/** Rooms as people call them, for "walk around the shop" and "come to the kitchen". */
const aRoom =
  `${determiner} (?:\\w+ )?(?:(?:bed|bath)?room|place|space|house|home|flat|apartment|garden|yard|balcony|` +
  'shop|store|kitchen|workshop|garage|office|studio|lab|hall(?:way)?|study|terrace|observatory|bay)'
const seats = '(?:(?:arm)?chair|seat|bench|stool|sofa|couch|settee|cushion)'
/** What stands in most homes. In the visitor's own the avatar knows none of it by name. */
const furniture =
  '(?:table|desk|bed|counter|cupboard|wardrobe|shel(?:f|ves)|bookcase|tv|telly|television|fire ?place|fridge|piano|plant|wall)'
const aSpot = `${determiner} (?:\\w+ )?(?:${seats}|${furniture}|window|door(?:way)?|corner|stairs)`
/**
 * Where the visitor is going or stands already, which needs no name when the avatar only comes along. "Come to my
 * place" is an invitation.
 */
const along =
  '(?: (?:(?:back|over|up|down|out) )*(?:(?:in)?to|through) ' +
  `(?:(?!(?:my|our) (?:place|space|house|home|flat|apartment)\\b)${aRoom}|${aSpot})` +
  '| (?:back )?(?:upstairs|downstairs|outside|inside|next door))'
/** What comes before the thing that the avatar hides, or stands too near to. */
const inTheWay =
  "(?:you(?:'re| are) (?:blocking|hiding|(?:standing )?(?:right )?in (?:front|the way) of)|" +
  "(?:do not|don't) (?:block|hide|stand (?:right )?in (?:front|the way) of)|get out of the way of|" +
  '(?:get|move|step|come|back|stand) (?:(?:away|back) from|clear of))'
/** Whoever else is there: "wave to grandma", "dance with my daughter". */
const somebody =
  '(?:me|us|him|her|them|everyone|everybody|(?:my|our) (?:(?:little|big|best|old|baby) )?\\w+|the (?:camera|crowd|audience|kids|children|family|baby|queen|king)|grand(?:ma|pa|mother|father|dad)|gran(?:ny)?|nana?|m[uo]m(?:my)?|dad(?:dy)?)'
const here = '(?: (?:here|in here|there|around here))?'
/** The rooms there are, for "show me your kitchen". */
const place = '(?:the|this|your) (?:room|place|shop|store|kitchen|workshop|studio|lab|observatory|bay)'
const tour = '(?:(?:quick|little|short|full|grand|guided) )*tour'

/** Whether there is anything here to be shown. */
const sights = (scene: Vocabulary) => !!scene.things?.some((thing) => !thing.seat)

/** The thing at hand, shown and spoken about in the avatar's own words: a reply engine cannot know what "it" is. */
const aboutIt: Rule['to'] = (hit, scene) => {
  const found = scene.things?.find((thing) => thing.id === scene.it)
  return found && { action: { do: 'show', what: found.id }, rest: hit[2] }
}

/** Where a question ends. "What's that noise?" and "what's that supposed to mean?" are others. */
const ended = '(?=\\s*(?:[,.;!?]|$)| (?:and|then|please|now)\\b)'

const sounds: Rule['to'] = (hit, scene) => {
  const what = source(hit[1], scene)
  return what ? { action: { do: 'use', what, on: true } } : undefined
}
const melody =
  /^(?:(?:something|anything)(?: (?:good|nice|else|fun|cool|slow|happy|soft|different))?|(?:(?:some|a|another|the|that|your)(?: (?!broken|sad)\w+)? )?(?:music|tunes?|songs?|records?|vinyl|jazz))\b/i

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
const feel = (feeling: Feeling, ...ways: string[]): Rule => ({
  re: from(
    ...ways,
    `(?:look|act|get|(?:pretend|try) to (?:be|look)|pretend (?:that )?you(?:'re| are)|(?:make|pull|do) (?:an?|your)|show (?:me|us)(?: (?:an?|your))?) (?:very |really |(?:a (?:bit|little) )?(?:more )?)(?:${feelings[feeling]})(?: (?:face|look|expression))?`
  ),
  to: say({ do: 'feel', feeling }),
  strict: true
})

const perform = (move: Move, ...ways: string[]): Rule => ({
  re: from(...ways),
  to: say({ do: 'perform', move }),
  strict: true
})

/** Doing a gesture, for "stop waving". */
const doing =
  '(?:danc|wav|clapp|jump|hopp|bow|nodd|shak|cheer|point|laugh|smil|cry|yawn|stretch|salut|pos|read|think|whisper|squatt|shrugg|gasp)ing'
const never = "(?:do not|don't)(?: you)?(?: (?:dare|ever))?"
/** "Stop talking so much." */
const tooMuch = '(?: (?:so (?:much|loud(?:ly)?)|all the time|like that))?'
/** What the avatar is in the middle of, by its name. */
const act = `(?:(?:the|this|that|your|our|a) )?(?:${tour}s?|touring|walk|danc(?:e|ing)|show|performance)`
/** Where it ends. "Stop the tour of Paris" is about another one. */
const ending = '(?: (?:right )?here| at once)?(?! (?:of|through|to|in|on|with|for|from)\\b)'

// The first match wins, so stops come first and longer phrases come before the shorter ones they contain.
export const rules: readonly Rule[] = [
  // "Don't walk so fast" is no stop, and neither is "don't run".
  {
    re: from(
      "(?:not|(?:do not|don't) (?:walk|go|move|run)) (?:so|too) (?:(slow(?:ly)?)|(?:fast|quick(?:ly)?))",
      `(?:do not|don't) run(?:[,.!]* (?:just )?walk)?${alone}`
    ),
    to: (hit) => ({ action: { do: 'pace', pace: hit[1] ? 'faster' : 'slower' } }),
    strict: true
  },
  // "Wait a minute" by itself is a stop. With something to do afterwards it is only a wait.
  {
    re: from(
      `(?:(?:wait|hold on|pause|give (?:me|it))(?: (?:right )?(?:here|there))?(?: for)?|in|after) ${span}`
    ),
    to: (hit) => ({ action: { do: 'wait', seconds: secondsOf(hit[1], hit[2]) } }),
    before: true
  },
  {
    re: from(
      `(?:(?:i want|i(?:'d| would) like|let us) to |(?:let's|(?:can|shall|could) (?:we|i)|we can) )?(?:stop|quit|end|cancel|pause|skip|leave|interrupt) ${act}${ending}`,
      '(?:stop|quit) (?:guiding(?: (?:me|us))?|(?:showing|taking|walking|leading) (?:me|us) (?:around|round|things|everything))',
      `(?:no more|(?:(?:that(?:'s| is)|i(?:'ve| have) had) )?enough)(?: of)? (?:(?:the|this|that|your) )?(?:${tour}s?|touring)(?: for (?:me|us|now|today))?(?! of\\b)`
    ),
    to: say({ do: 'stop' }),
    stop: true
  },
  {
    re: from(
      `stop (?:talking|speaking|chatting|explaining|lecturing|rambling|babbling)${tooMuch}`,
      '(?:be|keep) (?:quiet|quite|silent)|quite please',
      'quiet(?: down| please)?|shush|sh+|hush|shut up|silence',
      '(?:enough|no(?: more)?) talking',
      "(?:do not|don't) (?:talk|speak|say (?:anything|a(?:nother)? word))"
    ),
    to: say({ do: 'quiet' }),
    stop: true
  },
  // "Don't touch anything" halts an avatar on its way. One that comes along is only told how, and follows on.
  {
    re: from(
      `${never} (?:walk (?:away|off|around)|go(?: (?:anywhere|away|there))?|leave(?: me)?|sit(?: down| there)?|(?:stand|get) up|dance|jump|spin|bow|clap|wave(?: at me)?|turn (?:around|round)|touch (?:it|that|this|anything|them)|look away)`
    ),
    to: (_, { following }) => ({ action: { do: following ? 'follow' : 'stay' } }),
    stop: true
  },
  {
    re: from(
      `(?:stop|quit) (?:walking|moving|running|exploring|wandering)(?: (?:around|about|off|away))?${tooMuch}`,
      '(?:stop|quit) follow(?:ing)?(?: me)?(?: around)?',
      '(?:stop|hold it) (?:right )?(?:there|here)|stop where you are',
      '(?:stay|wait|remain) (?:(?:right|just) )?(?:here|there)(?: (?:until|till|while) (?:i|we)\\b[^,.;!?]*)?',
      '(?:stay|remain) (?:(?:(?:right|exactly|just) )?where you are|put|still|in place|as you are|like that|(?:sitting|seated|standing)(?: down)?|in your (?:seat|chair))',
      'stay(?! with me\\b)',
      'wait (?:up|for me)',
      '(?:stand|hold|keep|sit|be) still',
      `${never} (?:follow(?: me)?(?: around)?|move(?: (?:an inch|a muscle|at all))?|walk|come (?:any )?(?:closer|nearer|here)|do (?:that|it|this))`,
      "that(?:'s| is) (?:close|near|far) enough",
      `(?:close enough|far enough|right there)${alone}`
    ),
    to: say({ do: 'stay' }),
    stop: true
  },
  {
    re: from(
      `(?:wait(?! over there)|hold (?:on|it|up)|hang on|pause)(?: (?:${moment}|a bit|(?:for )?${span}))?`,
      `(?:give me )?${moment}${alone}|give me ${span}${alone}`,
      'hold your horses'
    ),
    to: say({ do: 'stay' }),
    stop: true
  },
  {
    re: from(
      `(?:stop|quit) ${doing}(?: (?:at me|around))?${tooMuch}`,
      "stop(?:[,!. ]+stop)*(?: (?:it|that|this(?: (?:instant|second|minute))?|now|right now|at once|immediately|(?:doing|saying) (?:that|this|it)|(?:what|everything) you(?:'re| are) (?:doing|saying)|everything))?",
      `freeze|halt|abort|cease|make it stop|(?:that's )?enough(?: (?:${doing}|of that))?`,
      // "Whoa!" to somebody who walks up. "Whoa, nice kitchen!" is delight.
      `(?:whoah?|woah)(?:[ ,!]+(?:whoah?|woah))*(?: there)?${alone}`,
      `no more(?: (?:${doing}|walking|of that))?${alone}`,
      "cancel(?: that| it)?|knock it off|cut it out|pack it in|quit (?:it|that)|that(?:'ll| will) do",
      `(?:cut|quit)${alone}`,
      // A raised hand comes down.
      '(?:put|take|get) your (?:hands?|arms?) down|(?:lower|drop) your (?:hands?|arms?)',
      `(?:hands|arms) down${alone}`
    ),
    to: say({ do: 'stop' }),
    stop: true
  },
  {
    re: /^(?:turn|switch|shut|put) (?:(on|off|out|down) )?(?:everything(?: here)?|it all|all of (?:it|them)|them all|both(?: of them)?(?! (?:the|your|those|these)\b))(?: (on|off|out|down))?\b/i,
    to: (hit, scene) => {
      const way = hit[1] ?? hit[2]
      // "Turn everything down" is about how loud it is.
      if (!way || (/^down$/i.test(way) && !/^shut/i.test(hit[0]))) return undefined
      const on = /^on$/i.test(way)
      if (on && isPlace(hit.input!.slice(hit[0].length), scene)) return undefined
      const usable = (scene.things ?? []).filter((thing) => thing.use)
      const left = usable.filter((thing) => !!thing.on !== on)
      const [action, ...others] = (left.length ? left : usable.slice(0, 1)).map(
        ({ id }): Action => ({ do: 'use', what: id, on })
      )
      return action && { action, others }
    }
  },
  // "Turn the lamp and the radio off." "Lights and music on, please."
  {
    re: /^(turn |switch |shut |put )?(?!(?:on|off|out|down|back)\b)(.+)$/i,
    to: (hit, scene) => {
      const all: string[] = []
      let left = hit[2]
      for (;;) {
        const thing = switchable(left, scene)
        if (!thing) return undefined
        all.push(thing.id)
        const and = thing.rest.match(/^(?:,? and|,) /i)
        left = thing.rest.slice(and?.[0].length)
        if (!and) break
      }
      const way = all.length > 1 && left.match(/^ (?:back )?(?:(on)|off|out)\b/i)
      const rest = way ? left.slice(way[0].length) : ''
      // "Put the lamp and the radio on the shelf." "The lamp and the radio on that side are old."
      if (
        !way ||
        (way[1] && article.test(rest.trim())) ||
        !(hit[1] || /^(?:,? (?:please|now|and|then)\b|[ .!,]*$)/i.test(rest))
      )
        return undefined
      const [action, ...others] = all.map((what): Action => ({ do: 'use', what, on: !!way[1] }))
      return { action, others, rest }
    }
  },
  // "Music, please." "Lights!" "Can we have some light?" "How about a record?"
  { re: from('(?:some |a (?:little|bit of) )?(music|lights?)'), to: sounds, strict: true, direct: true },
  {
    re: from(
      "(?:have|let me have|(?:can|could|may) i have|i(?:'d| would) like|i want|how about|make|give (?:me|us)) (?:a|another|some|a (?:little|bit of)) (music|tunes?|songs?|records?|lights?)"
    ),
    to: sounds,
    strict: true
  },
  // "Play something nice." "Let's hear a record." "I want to listen to the radio."
  {
    re: /^(?:(?:let me|let's|(?:can|could|may|shall) (?:i|we)|i want to|i(?:'d| would) (?:like|love) to) (?:hear|listen to)|(?:play|put on|spin)(?: me| us)?|(?=put .+ on\b)put) (.+)$/i,
    to: (hit, scene) => {
      const words = hit[1].match(melody)
      const what = words && source(words[0], scene)
      if (what)
        return {
          action: { do: 'use', what, on: true },
          rest: placed(hit[1].slice(words[0].length).replace(/^ on\b(?! the\b)/i, ''), scene)
        }
      const found = /^(?:put|play|spin)/i.test(hit[0]) ? undefined : findNamed(hit[1], scene)
      return found && scene.things?.some(({ id, use }) => use && id === found.id)
        ? { action: { do: 'use', what: found.id, on: true }, rest: found.rest }
        : undefined
    }
  },
  // What the things here do comes before gestures, so "spin the wheel" is not a pirouette.
  {
    re: /^(.+)$/,
    to: (hit, scene) => {
      const found = findUse(hit[1], scene)
      if (!found) return undefined
      const use = (on: boolean): Action => ({ do: 'use', what: found.what, on })
      // "Turn it off and on again." Not "and on the radio", nor "and off you go".
      const back = found.rest.match(
        /^,? (?:(?:and|then) )+(?:back )?(on|off)\b(?! (?:the|that|your|you|we)\b)/i
      )
      return {
        action: use(found.on),
        others: back ? [use(/^on$/i.test(back[1]))] : [],
        rest: found.rest.slice(back?.[0].length)
      }
    }
  },
  { re: from('(?:stop|quit) (?:spinning|turning|playing|singing)'), to: say({ do: 'stop' }), stop: true },
  // A guide's round of the place, and whatever is left of it.
  {
    re: from(
      `(?:(?:(?:give|show|take) (?:me|us)(?: on)?|have|do|start|begin|i(?:'d| would) like|i want|(?:can|could|may) i (?:have|get)|how about) )?(?:a|the|your) ${tour}(?: (?:of|around|round) ${aRoom}|(?: over| again)? from the (?:beginning|start|top)| over)?`,
      `(?:(?:let's|(?:i(?:'d| would) like|i want) to|(?:can|could|may|shall) (?:i|we)) )?(?:take|go on|see|join|get|restart) (?:a|the|your|another) ${tour}(?: (?:of|around|round) ${aRoom})?(?! of\\b)`,
      `(?:do you (?:do|give|have|offer)|is there|are there) (?:a |any )?${tour}s?${alone}`,
      `another ${tour}${alone}|(?:quick )?tour(?: (?:of )?${aRoom})?(?:${alone}|(?=,? please\\b))`,
      `(?:show|take|walk) (?:me|us) (?:around|round)(?: ${aRoom})?${here}`,
      `show (?:me|us) (?:everything|what you(?:'ve got| have)|${place})${here}`,
      `(?:what(?:'s| is) (?:t?here)|is there anything) to (?:see|look at)${here}`,
      `what (?:have you got|do you have|(?:can|should) (?:i|we) see) (?:in )?here`,
      `(?:what(?:'s| is) (?:in |around )?here|what can (?:i|we) see|guide (?:me|us)|lead the way)${alone}`
    ),
    to: (_, scene) => (sights(scene) ? { action: { do: 'tour' } } : undefined),
    strict: true
  },
  {
    re: from(
      `what else (?:is (?:here|there|in here)(?: to see)?|have you got|do you have|can (?:you show me|i see))${here}`,
      `show (?:me|us) (?:something|anything)(?: (?:else|interesting|nice))?${here}`,
      "(?:show (?:me|us) |let me see |see |(?:let's )?(?:(?:go|move|(?:take|bring) (?:me|us)) )?(?:on )?to )?(?:the )?next (?:one|thing|stop)",
      `what (?:should|shall|do) (?:i|we) (?:look at|see|visit)(?: first| next)?${here}`,
      `(?:next|what else|what(?:'s| is| comes)? next|(?:is there )?anything else(?: to see)?|show (?:me|us) (?:more|another(?: one)?))${alone}`,
      `skip(?: (?:it|ahead|(?:this|that)(?: (?:one|bit|part))?|to the next(?: one)?))?${alone}`
    ),
    // The short ones are about the round only while there is one: something here has just been spoken of.
    to: (hit, scene) =>
      sights(scene) &&
      ((scene.it && !scene.moved) ||
        !/^skip|(?:next|else|to see|more|another(?: one)?)$/i.test(hit[0]) ||
        /me \w+ else$/i.test(hit[0]))
        ? { action: { do: 'tour', stops: 1 } }
        : undefined,
    strict: true
  },
  {
    re: from(
      'go(?=\\s*[.!]*$)',
      "(?:keep (?:going|walking|moving|exploring)|(?:let's )?(?:carry on|go on|move on|keep going|continue)|resume)(?: (?:walking|exploring|(?:with )?(?:the|your) (?:tour|walk)|where (?:we|you) (?:left off|were)))?(?: then)?",
      '(?:(?:go|get) )?back to (?:the|your) tour|finish (?:the|your) (?:tour|walk)'
    ),
    // Once the talk has moved on, "go on" is about the talk. "Go on with the tour" never is.
    to: (hit, scene) =>
      (scene.paused || scene.touring) && (!scene.moved || /tour|walk|explor|mov|^go$/i.test(hit[0]))
        ? { action: { do: 'resume' } }
        : undefined,
    strict: true
  },
  { re: /^show (?:me )?(it|them)(?: to (?:me|us))?\b(.*)$/i, to: aboutIt },
  {
    re: /^(?:tell me (?:more |something )?about|explain|describe|what(?:'s| is| are| does| do)) (it|them|they)( for| do)?(?: to (?:me|us))?\b(.*)$/i,
    to: (hit, scene) =>
      // "What is it?" can be about anything, and so can the rest once the visitor has asked about something else.
      scene.moved || (/^what/i.test(hit[0]) && !hit[2])
        ? undefined
        : aboutIt([hit[0], hit[1], hit[3]] as never, scene)
  },
  // "Do a little wave", "show me your best bow", "one more spin". Before the things, because a green screen may
  // be called "the wave" as well.
  {
    re: from(
      `(?:(?:do|have|take|make|perform|try|give (?:me|us)|show (?:me|us)|let me see|i(?:'d| would) like|i want) (?:to see )?(?:an?|your|some|another|one more)|(?:do|perform|try) the|another|one more)(?: (?:little|big|quick|nice|small|happy|silly|funny|good|lovely|proper|deep|long|new|different|best|fancy|slow|fast))* (${Object.keys(nouns).join('|')})(?:s|es)?`
    ),
    to: (hit) => ({
      action: { do: 'perform', move: nouns[hit[1].toLowerCase() as keyof typeof nouns] }
    }),
    strict: true
  },
  // What the visitor points at is told in its own words, because a reply engine cannot know what "that" is.
  {
    re: from(
      "what(?:'s| is) (?:that|this|it)?(?: ?(?:over |right )?there| over here)",
      `what(?: on earth| the (?:hell|heck))?(?:'s| is| are) (?:${those}|it)(?: (?:for|called|made (?:of|from)|used for))?${ended}`,
      `what (?:do(?:es)? (?:${those}|it) do|do you call (?:${those}|it))${ended}`,
      `what (?:am i|are we) (?:looking|pointing) at(?: here)?${ended}`,
      `(?:tell me|do you know|i wonder) what ${those} (?:is|are)${ended}`,
      `(?:tell me (?:more |something )?about|explain|describe|and|what about) ${those}(?: to (?:me|us))?${ended}`
    ),
    // "It" is what was spoken of last, if anything was.
    to: ([words], { it, that }) =>
      that && (!it || it === that || !/\bit\b/i.test(words))
        ? { action: { do: 'show', what: that } }
        : undefined,
    cried: true
  },
  // Places and things come before sides, so "the right terminal" is a terminal and not a direction.
  {
    re: /^(?:(?:take|lead|bring|walk|guide) me (?:over )?to|(?:go |come )?(?:and )?(?:check(?: (?:out|on))?|have a (?:closer )?look at|take a (?:closer )?look at|visit)|(?:go|come) (?:and )?(?:see|look at|explain|show me)|show (?:me|us)(?: to| what(?:'s| is) (?:in|on))?|let(?:'s| me) see|introduce me to|let me (?:have a look at|look at)|(?:can|could|may) (?:i|we) (?:see|look at|have a look at)|i(?:'d| would) (?:like|love) to (?:see|look at)|i want to (?:see|look at)) (.+)$/i,
    to: named((what) => ({ do: 'show', what }))
  },
  {
    re: /^(?:show|tell) me where (.+?) (?:is|are)\b(.*)$/i,
    to: (hit, scene) => {
      const found = findNamed(hit[1], scene)
      return found && !found.rest ? { action: { do: 'point', at: found.id }, rest: hit[2] } : undefined
    }
  },
  {
    re: /^(?:tell me (?:more |something )?about|talk (?:to me )?about|explain|describe) (.+)$/i,
    to: (hit, scene) => {
      const found = which(hit[1], { things: scene.things })
      return found && /^[^,.;!?]{0,40}[.!?]*$/.test(found.rest)
        ? { action: { do: 'show', what: found.id, ask: true }, rest: '' }
        : undefined
    }
  },
  // "What are the tape drives for?" is about them, and the question goes on to the reply engine. "What's your
  // view?" and "what is a light year?" are not.
  {
    re: /^what(?:(?:'s| is| are)(?: (?:in|on|inside)| (?!your\b))|(?: have you got| do you have) (?:in|on)| do(?:es)?\b) ?(.+)$/i,
    to: (hit, scene) => {
      const found = which(hit[1], { things: scene.things })
      return found &&
        /^(?: (?:for|called|about|made (?:of|from)|used for|doing|do|mean|say))?[\s.!?]*$/i.test(found.rest)
        ? { action: { do: 'show', what: found.id, ask: true }, rest: '' }
        : undefined
    }
  },
  {
    re: /^where(?:'s| is| are| do you keep| can i find) (.+)$/i,
    to: (hit, scene) => {
      const it = !scene.moved && /^it\b/i.test(hit[1])
      const found = it ? which(hit[1], scene) : findNamed(hit[1], scene)
      // "Where are the jars from?" is not about where they are.
      return found && /^(?:,? please)?[\s.!?]*$/i.test(found.rest)
        ? { action: { do: 'point', at: found.id, ...(!it && { ask: true }) }, rest: '' }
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
    re: /^(?:(?:go|walk|head|move|come|step|wander|stroll|run|get|return|march|proceed|make your way|(?:take|get) yourself)(?: (?:back|on|right|straight|over|across|up|down|along|closer|nearer|with me))*(?: and stand)? (?:to|towards?|by|near|next to|beside|in front of|over to|at)|head for|stand (?:over )?(?:by|near|next to|beside|in front of|at|under)|(?:meet(?: me)?|wait(?: for me)?) (?:over )?(?:at|by|near|next to|beside)|(?:go |come )(?:and )?look (?:out(?: of)?|through|in|into|inside)|approach) (.+)$/i,
    to: named((to) => ({ do: 'go', to }))
  },
  { re: /^follow me (?:over |back )?to (.+)$/i, to: named(() => ({ do: 'follow' })) },
  {
    re: /^(?:(?:walk|go|run|stroll|wander|head)(?: (?:all the way|right|once))? (?:around|round)|circle(?: around| round)?|do a (?:lap|circle|loop) (?:of|around|round)) (.+)$/i,
    to: named((what) => ({ do: 'round', what }))
  },
  {
    re: /^(?:touch|tap|pat|pet|stroke|feel|poke|press|push|smell|sniff|taste|stir|dust|polish|knock (?:on|at)(?! (?:the|that|a) (?:door|wall)\b)|spin|rotate|turn(?! (?:to|towards?|around|round|about|left|right|the tables)\b)|(?:flip|leaf|browse|rummage|look) through|lean (?:on|against)|(?:have|take) a (?:sniff|smell|taste) (?:of|at)|(?:put|lay|rest) (?:your|a) hand on|reach (?:out )?(?:for|to)) (.+)$/i,
    to: (hit, scene) =>
      // Records are looked through by hand, and a window or a telescope is not.
      /^look/i.test(hit[0]) && !/record|sleeve|crate|bin/i.test(hit[1])
        ? undefined
        : named((what) => ({ do: 'touch', what }))(hit, scene)
  },
  // "Look into it", "look at it this way" and "face it" are sayings.
  {
    re: /^(?:have a look|take a look|look|glance|gaze|turn|stare|peek)(?: (?:over|back|up|down|out))? (?:(?:at|towards?|to face|to|out(?: of)?|through|into(?! it\b)|inside)\b|(?=outside\b)) ?(?!it (?:this|that) way\b)(.+)$/i,
    to: named((at) => ({ do: 'look', at }))
  },
  // Where nothing is called "outside", there may be a window all the same.
  {
    re: from('look outside'),
    to: (_, scene) => {
      const found = findNamed('window', scene)
      return found && { action: { do: 'look', at: found.id } }
    }
  },
  { re: /^face (?!it\b|the music\b)(.+)$/i, to: named((at) => ({ do: 'look', at })) },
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
            : ownSide(hit[4], hit[5])
      return { action: { do: 'glance', way, arm: true } }
    }
  },
  // A place must be named by this room. Leave "put it on my calendar" to conversation.
  {
    re: /^(?:put|place|set|move|carry|take|bring) (.+?) (?:on|onto|at|to|by) (.+)$/i,
    to: (hit, scene) => {
      const target = scene.slots && findNamed(hit[2], { things: scene.slots })
      if (!target) return
      const prop =
        /^(?:it|them)$/i.test(hit[1]) && scene.carrying
          ? { id: scene.carrying, rest: '' }
          : which(hit[1], scene)
      if (!prop || prop.rest.trim()) return
      return { action: { do: 'fetch', what: prop.id, to: target.id }, rest: target.rest }
    }
  },
  // The short labels on the prop buttons also work verbatim, e.g. “Grab spare reel”.
  {
    re: /^grab (.+)$/i,
    to: (hit, scene) => scene.slots?.length ? fetched(which(hit[1], scene), scene) : undefined
  },
  // "Take it back" and "get it" are sayings. What has no name must be brought to somebody, or picked up.
  {
    re: /^(?:(?:bring|give|hand|pass|get|fetch|throw) (?:me|us)|(?:bring|give|hand|pass|get|fetch|throw|take)(?= \w+(?: one)? (?:over )?(?:here|to (?:me|us))\b)|(?:pick|lift) up|(?:pick|lift)(?= (?:it|that|this|them|those)(?: one)? up\b)) (.+)$/i,
    to: (hit, scene) => fetched(which(hit[1].replace(/^one of /i, ''), scene), scene)
  },
  {
    re: /^(?:pick(?: (?:up|out))?|grab|carry|lift(?: up)?|hold|take|bring|give|hand|pass|get(?! an? )|fetch|throw)(?: (?:me|us))? ((?:one of )?(?:the|that|this|those|these|an?|some)\b.*)$/i,
    to: (hit, scene) => fetched(findNamed(hit[1].replace(/^one of /i, ''), scene), scene)
  },
  // How far, before the same directions without a distance.
  {
    re: from(`(?:take|walk|go|move) ${amount}${alone}`),
    to: (hit) => ({ action: { do: 'ahead', metres: metres(hit[1], hit[2], hit[3]) } })
  },
  {
    // "One step forward, two steps back" is how things go.
    re: from(
      `(?!one step forwards?,? (?:and |but )?two )(?:(?:take|walk|go|move|step|come|make) )?${amount} ${directions}`
    ),
    to: (hit) => ({ action: toward(hit[4], metres(hit[1], hit[2], hit[3])) }),
    strict: true
  },
  {
    re: from(`(?:(?:walk|go|move|step|come|scoot|back)(?: up| over)? )?${directions}(?: by)? ${amount}`),
    to: (hit) => ({ action: toward(hit[1], metres(hit[2], hit[3], hit[4])) }),
    strict: true
  },
  {
    re: from(`back (?:up|off|away)(?: by)? ${amount}`),
    to: (hit) => ({ action: { do: 'back', metres: metres(hit[1], hit[2], hit[3]) } }),
    strict: true
  },
  // A nudge: "left a bit", "a little further to the right", "back a bit".
  {
    re: from(
      `(?:(?:walk|go|move|step|come|stand|shuffle|scoot|slide|shift|hop) )?(?:over )?(?:${bit}(?: (?:more|further|over))?|more|further)(?: (?:more|further|over))?(?: (?:to|on))?(?: (my|the|your))? ${leftRight}`
    ),
    to: (hit) => ({ action: nudge(hit[1], hit[2]) }),
    strict: true
  },
  {
    re: from(
      `(?:(?:walk|go|move|step|come|shuffle|scoot|slide|shift|hop) )?(?:(?:to|on) )?(?:(my|the|your) )?${leftRight} (?:${bit}(?: (?:more|further))?|some more)`
    ),
    to: (hit) => ({ action: nudge(hit[1], hit[2]) }),
    strict: true
  },
  {
    re: from(
      `(?:${bit}(?: (?:further|more))?|further|more) (?:(forwards?)|back(?:wards?)?)`,
      `(?:go )?(?:(forwards?)|back(?:wards?)?) (?:${bit}(?: (?:more|further))?|some more)`
    ),
    to: (hit) => ({ action: { do: hit[1] || hit[2] ? 'ahead' : 'back', metres: pace } }),
    strict: true
  },
  // Left and right are easily mixed up between two who face each other.
  {
    re: from(
      '(?:(?:go|walk|turn|look|move|face|step|come)(?: back)? )?(?:(?:to|on|in) )?(?:the |your )?(?:other|opposite) (?:way|side|direction|left|right)(?: (?:round|around))?',
      "(?:that(?:'s| is) )?(?:the )?wrong (?:way|side|direction)|not that way",
      `(?:(?:the|your) )?other(?: (?:one|hand|arm))?${alone}`
    ),
    to: (_, scene) => {
      const action = scene.recent && opposite(scene.recent)
      return action && { action }
    }
  },
  // Round the visitor, in front of them, and out of their way.
  {
    re: from(
      '(?:walk|go|run|dance|move|circle)(?: (?:all the way|right|once))?(?: in (?:a )?circles?)? (?:around|round) me(?: in (?:a )?circles?)?',
      'circle me|do a (?:lap|circle|loop) (?:around|round|of) me'
    ),
    to: say({ do: 'orbit' })
  },
  {
    re: from(
      '(?:walk|go|pace|march|stroll|run) (?:up and down|back and forth|to and fro|backwards and forwards|from side to side|there and back)',
      'pace(?: (?:around|about))?(?: the (?:room|floor))?',
      '(?:do|show (?:me|us)) (?:a|your) (?:cat)?walk|walk for (?:me|us)'
    ),
    to: say({ do: 'stroll' })
  },
  {
    re: from(
      '(?:walk|go|run|turn) (?:(?:around|round) )?in (?:a )?circles?',
      `(?:walk|do|make) a (?:circle|lap)(?: (?:of|around|round) ${aRoom})?|do laps`
    ),
    to: say({ do: 'round' })
  },
  {
    re: from(
      '(?:(?:come|go|get|walk|move|step|stand|wait)(?: (?:over|round|around|right|back|and stand))* )?(?:(?:in front of|opposite|across from) (?:me|the camera)|where i can see you)',
      `(?:(?:come|go|get|walk|move|step|stand|wait) )?in front${alone}`,
      '(?:stand|come|get) (?:face to face(?: with me)?|facing me)|come (?:(?:round|around) )?(?:to )?(?:the )?front',
      "(?:let me|can i) (?:see|have a look at) you|i (?:can't|cannot) (?:see|find) you|why can't i see you|i(?:'ve| have)? lost you|where (?:did you go|have you gone|are you hiding)|show yourself|come into view",
      `come out(?: of there| from (?:there|(?:behind|under) (?:the|that|this|my|your) \\w+)|${alone})`
    ),
    to: say({ do: 'front' })
  },
  {
    re: from(
      '(?:go|get|stand|walk|move|come|step|wait)(?: (?:and )?stand)?(?: (?:over|round|around|right))* behind me'
    ),
    to: say({ do: 'behind' })
  },
  {
    re: from(
      `${inTheWay} ${aSpot}`,
      '(?:(?:get|move|step|stand|go) )?(?:out (?:of )?(?:the|my) (?:way|road)|aside|to (?:one|the) side)',
      '(?:move|scoot|shift|slide|shove|budge) (?:over|up|along)(?! (?:here|there|to)\\b)',
      `move(?: it)?${alone}`,
      'make (?:way|(?:some |a (?:little|bit of) )?room)',
      '(?:let me|i need to|can i) get (?:past|through|by)|let me (?:past|through|by|pass)',
      "you(?:'re| are) (?:standing )?in (?:the|my) way|you(?:'re| are) blocking (?:me|(?:the|my) (?:view|way|light))",
      // In a room that it knows little of, the avatar can end up in the furniture.
      `(?:get|move|step|come|stand|stay) off ${determiner} (?:\\w+ )?${furniture}`,
      `you(?:'re| are) (?:(?:standing|stuck) )?(?:in|inside|on top of) ${determiner} (?:\\w+ )?(?:${furniture}|${seats})`
    ),
    to: say({ do: 'aside' })
  },
  { re: new RegExp(`^${inTheWay} (.+)$`, 'i'), to: named(() => ({ do: 'aside' })), strict: true },
  // "Move, I can't see."
  { re: from('move(?: it)?(?=[,.!])'), to: say({ do: 'aside' }), strict: true },
  {
    re: from(
      '(?:walk|move|step)(?: straight)? (?:forwards?|ahead)|(?:go|keep going|come) forwards?|(?:go|walk|keep going) straight (?:ahead|on)|straight ahead',
      `forwards?${alone}`
    ),
    to: say({ do: 'ahead' })
  },
  {
    re: from(
      `follow (?:me|along)(?: (?:around|this way|over here)|${along})?|follow behind me|keep following(?: me)?|keep up with me|come along(?: with me)?|tag along(?: with me)?`,
      `(?:walk|come|stay|move) (?:along )?with me${along}?|(?:walk|come)${along} with me|stick with me`,
      '(?:walk|stay) (?:beside|alongside|next to|close to|near) me|(?:(?:come|go) for|take|join me for) a walk with me|join me for a walk|walk together',
      '(?:come|walk|run) after me'
    ),
    to: say({ do: 'follow' })
  },
  {
    re: from(
      `(?:come|move|step|get|walk|stand)(?: in| up)?(?: ${much})? (?:closer|nearer|close)(?: to me)?`,
      `(?:${much} )?(?:closer|nearer)(?: to me)?`,
      'step in|(?:come|move) in a (?:little )?bit|approach me',
      `you(?:'re| are) (?:(?:${much} )?too|so) far(?: away)?(?: from me)?`
    ),
    to: say({ do: 'closer' })
  },
  {
    re: from(
      `(?:step|move|stand|walk|scoot|get)(?: ${bit}| a step| one step)? (?:back(?! (?:over )?here\\b)|backwards?|further away|away(?: from me)?)(?: ${bit}(?: more)?| a step)?`,
      '(?:stay|keep) (?:back|away(?: from me)?)|keep (?:your|a|some) distance',
      `back (?:up|off|away)(?: ${bit}(?: more)?| a step)?|go backwards?`,
      `(?:give me|i need) (?:some|a (?:little|bit of|little bit of)|(?:a (?:little|bit) )?more) (?:space|room)`,
      `(?:(?:you(?:'re| are)(?: standing)?|that(?:'s| is)) )?(?:${much} )?too close(?: to me)?`,
      "you(?:'re| are) (?:a (?:bit|little)|rather|quite) close(?: to me)?",
      "not (?:so|that|too|quite so) close|(?:do not|don't) (?:stand|come|get) (?:so|that|too) close",
      "you(?:'re| are) in my (?:space|face)",
      `(?:${much} )?(?:further|farther) (?:away|back)(?: from me)?`
    ),
    to: say({ do: 'back' }),
    saying: true
  },
  {
    re: from(
      'go away(?: from me)?|leave me alone|get (?:away(?: from me)?|lost)',
      `get out(?: of here)?${alone}`
    ),
    to: say({ do: 'back', metres: 2.5 })
  },
  {
    re: from(
      'go (?:back )?home|(?:go|get) (?:back to your place|(?:back )?to your (?:spot|mark|(?:start(?:ing)?|original) (?:point|place|position|spot)))',
      'go back(?: to (?:where you (?:were|started|began)|the (?:start|beginning|middle)))?',
      '(?:(?:go|come|walk|move) (?:back )?(?:in)?to|(?:go and )?stand in) the (?:middle|cent(?:re|er))(?: of the room)?',
      'return(?: to (?:your (?:place|spot)|where you (?:were|started|began)|the start))?|back to your (?:place|spot|mark)|reset your position',
      `reset${alone}`
    ),
    to: say({ do: 'home' })
  },
  {
    re: from(
      '(?:come (?:over )?(?:and )?)?stand (?:right )?(?:here )?(?:(?:next to|beside|by|near|alongside|with) me|(?:by|at) my side)'
    ),
    to: say({ do: 'come' })
  },
  {
    re: from(
      "(?:come|walk|go|get|move|step|head|return)(?: (?:right|back|over|up|straight))* (?:to|towards?) (?:where i(?:'m| am)(?! (?:pointing|looking))(?: (?:standing|sitting|at))?|my side|me)",
      `come${along}`,
      'come (?:(?:right|straight|back|on) )?(?:over )?(?:here|hear|back)',
      'come (?:on )?(?:over|in(?:side)?|(?:round|around)(?: (?:to )?this side)?)',
      'come (?:and )?(?:have a )?look(?: at (?:this|that))?',
      '(?:walk|get|move|step|get yourself|bring yourself) (?:right |back |over )*here',
      '(?:come |go |walk )(?:over )?this way|(?:come (?:and )?)?join (?:me|us)|come next to me|(?:come (?:and )?)?find me'
    ),
    to: say({ do: 'come' })
  },
  // "This way we save money." "Come what may." "Come again?"
  {
    re: from('(?:over )?this way|over here|come(?! (?:again|first|last|together|and|here)\\b)'),
    to: say({ do: 'come' }),
    strict: true
  },
  {
    re: from(
      `(?:walk|go|move|step|come|stand|shuffle|scoot|slide|shift|hop)(?: over)?(?: to| on| by| at)?(?: (my|the|your))? ${leftRight}(?:(?: hand)? side(?: of me)?| of me)?`
    ),
    to: (hit) => ({ action: { do: 'side', side: handOf(hit[1], hit[2]) } })
  },
  {
    re: from(`(?!right,? (?:then|ok|thank))(?:(?:to|on) )?(?:(my|the|your) )?(left|right)${alone}`),
    // "Right" is also a way to say yes. It is a direction only when the last thing said was one.
    to: (hit, { recent }) => {
      const same = recent && sideways(recent, hit[1], hit[2])
      // It has turned by now, and the other side is further away than that.
      if (same?.do === 'turn' && recent?.do === 'turn' && same.side !== recent.side)
        return { action: opposite(recent) ?? same }
      return same || (recent && opposite(recent)) || !/^right$/i.test(hit[0])
        ? { action: same ?? { do: 'side', side: handOf(hit[1], hit[2]) } }
        : undefined
    }
  },
  {
    re: from(
      'face me|turn (?:(?:back )?(?:to|towards?) (?:me|face me)|(?:back )?this way|back(?: (?:round|around))?)',
      "look (?:right |straight |back )?(?:(?:at|towards?) (?:me|my (?:face|eyes))|(?:at|towards?|into) the camera)(?: when i(?:'m| am) (?:talking|speaking)(?: to you)?)?",
      'look (?:over )?here|look this way|look (?:me )?in(?:to)? (?:the|my) eyes?|eyes on me',
      '(?:let me see|show (?:me|us)) your (?:face|front)|(?:make|keep) eye contact(?: with me)?',
      'face (?:the camera|this way|forwards?|(?:the )?front)|watch me(?=\\s*[,.!]*$)'
    ),
    to: say({ do: 'face' })
  },
  {
    re: /^(?:(?:turn|rotate)(?: around)?(?: by)? (?:(\d{2,3}|ninety|forty[- ]five) ?(?:degrees|°)|(90|180|360|one[- ]eighty|three[- ]sixty)\b)|do an? (180|360|one[- ]eighty|three[- ]sixty)(?: ?degree)?(?: (?:turn|spin))?\b)(?: (?:(?:to )?(?:(my|the|your) )?(left|right)|(anti|counter)?-? ?clockwise))?/i,
    to: (hit) => {
      const said = (hit[1] ?? hit[2] ?? hit[3]).toLowerCase()
      const known: Record<string, number> = { n: 90, f: 45, o: 180, t: 360 }
      const degrees = Math.min(360, known[said[0]] ?? Number(said))
      if (degrees === 360) return { action: { do: 'perform', move: 'spin' } }
      if (degrees === 180) return { action: { do: 'turn', side: 'around' } }
      const way = hit[5] ? ownSide(hit[4], hit[5]) : hit[6] ? 'left' : 'right'
      return { action: { do: 'turn', side: way, degrees } }
    }
  },
  {
    re: from(
      '(?:turn|rotate) (?:yourself |all the way |right )?(?:around|round|about)|turn half ?way (?:round|around)|turn the other way(?: (?:round|around))?|about (?:turn|face)',
      '(?:show (?:me|us)|let me see|turn) (?:your|the) back(?: (?:on|to) me)?|let me see (?:it|you) from behind',
      '(?:face|turn) (?:away(?: from me)?|the other way)|look (?:behind you|over your shoulder|the other way)'
    ),
    to: say({ do: 'turn', side: 'around' })
  },
  {
    re: from(
      `(?:turn|rotate|face) (?:(${bit}) )?(?:to )?(?:(my|the|your) )?(left|right)(?: (${bit}))?`,
      '(?:make|do) a (left|right) turn'
    ),
    to: (hit) => ({
      action: {
        do: 'turn',
        side: ownSide(hit[2], hit[3] ?? hit[5]),
        ...(hit[1] || hit[4] ? { degrees: 45 } : {})
      }
    })
  },
  {
    re: from('turn sideways|(?:show (?:me|us)|let me see) your (?:side|profile)'),
    to: say({ do: 'turn', side: 'left' })
  },
  {
    re: from(
      "look (?:(?:over |up |down )?there|(?:over )?that way|(?:at )?(?:where|what) i(?:'m| am) pointing(?: (?:at|to))?)|turn that way"
    ),
    to: say({ do: 'glance', way: 'there' })
  },
  {
    re: from(
      "look away|(?:stop|quit) (?:looking|staring)(?: at me)?|(?:do not|don't) (?:look|stare)(?: at me|(?=\\s*[,.!]*$))"
    ),
    to: say({ do: 'glance', way: 'left' })
  },
  {
    re: /^turn your head(?: (?:to )?(?:(my|the|your) )?(left|right))?\b/i,
    to: (hit) => ({ action: { do: 'glance', way: hit[2] ? ownSide(hit[1], hit[2]) : 'left' } })
  },
  {
    re: /^look both ways\b/i,
    to: () => ({ action: { do: 'glance', way: 'left' }, others: [{ do: 'glance', way: 'right' }] })
  },
  { re: /^look (?:down )?at your (?:feet|shoes|boots|toes)\b/i, to: say({ do: 'glance', way: 'down' }) },
  {
    re: /^look (?:(up|down)(?:wards?)?(?: (?:at|to) the (?:sky|stars|ceiling|floor|ground))?|(?:over )?(?:to )?(?:(my|your|the) )?(left|right)|at the (?:(sky|stars|ceiling)|floor|ground))\b/i,
    to: (hit) => ({
      action: {
        do: 'glance',
        way: hit[3]
          ? ownSide(hit[2], hit[3])
          : ((hit[1]?.toLowerCase() ?? (hit[4] ? 'up' : 'down')) as 'up' | 'down')
      }
    }),
    strict: true
  },
  // Seats: a named one, or the nearest.
  {
    re: /^(?:sit(?: back)?(?: down)?|have a seat|take a seat|be seated)(?: (?:next to|beside|by|with) me)?(?: over)? (?:on|in|at|by|next to|near) (?:my )?(.+)$/i,
    to: sit('on')
  },
  {
    re: /^(?:sit(?: back)?(?: down)?|have a seat|take a seat|be seated)(?: over)? (?:at|by|next to|near|beside|in front of|under) (.+)$/i,
    to: sit('by')
  },
  {
    re: from(
      `sit(?: down)?(?: (?:(?:over|right) )?(?:here|there)| (?:on|in) ${determiner} (?:\\w+ )?${seats})?${facingMe}`,
      `(?:have|take|grab|find|pull up) (?:a|the) (?:seat|chair)(?: and sit(?: down)?)?${facingMe}`
    ),
    to: say({ do: 'sit', across: true })
  },
  {
    re: from(
      `(?:sit(?: down)?|have a seat|take a seat)(?: (?:next to|beside|by|with) me)? (?:on|in) ${determiner} (?:\\w+ )?${seats}(?: (?:next to|beside|by|with) me)?`,
      'sit (?:back )?down(?: (?:here|there|with me|next to me|beside me))?|sit (?:here|there|back|with me|(?:next to|beside|by|near) me)|sit yourself down',
      '(?:have|take|grab|find|pull up) a (?:seat|chair)|have a (?:little )?sit(?: down)?|find (?:somewhere|a place) to sit(?: down)?|(?:would you like|do you want) a seat',
      `(?:have|take) a (?:(?:little|short|quick) )?(?:rest|break|breather)|rest(?: (?:a (?:bit|while|moment)|for (?:a (?:bit|while)|${moment})|your (?:legs|feet)))|be seated|(?:make yourself|get) comfortable|sit|rest${alone}`
    ),
    to: say({ do: 'sit' })
  },
  {
    re: from(
      '(?:stand|get) (?:back )?up(?: (?:straight|(?:from|off|out of) (?:there|(?:the|your|that) (?:\\w+ )?(?:chair|seat|bench|stool|sofa|couch|armchair|cushion|table|desk))))?',
      `get (?:off|out of) ${determiner} (?:\\w+ )?${seats}`,
      `up you get|(?:get )?(?:back )?(?:to|on) your feet|stand${alone}`
    ),
    to: say({ do: 'stand' }),
    saying: true
  },
  {
    re: from(
      "(?:go|walk|move|stand|come|head|get|run)(?: over| right| and stand| and wait| to| on)* (?:there|that (?:spot|place|point|way)|this (?:spot|place|point)|(?:where|the (?:spot|place)(?: where)?) i(?:(?:'m| am) (?:pointing(?: (?:at|to))?|looking)|(?: just)? (?:point|tap|click|touch)(?:p?ed)?\\b))",
      'stand (?:right |over )*here|wait over there'
    ),
    to: say({ do: 'there' })
  },
  { re: from('over there|(?:over )?that way'), to: say({ do: 'there' }), strict: true },
  {
    re: from(
      `(?:walk|wander|look|roam|stroll|move) (?:around|about|round)(?: (?:you|${aRoom}))?`,
      `(?:take|have|go for) a (?:(?:little|quick|short) )?(?:walk|stroll|wander|look(?= a?round))(?: (?:around|round)(?: ${aRoom})?| ${aRoom})?`,
      `(?:go )?(?:and )?explore(?: ${aRoom})?|(?:go )?(?:and )?wander(?: off)?|stretch your legs`,
      `(?:(?:go|walk|move|wander|stroll) (?:across|through)|cross) ${aRoom}`,
      `walk${alone}`
    ),
    to: say({ do: 'explore' }),
    strict: true
  },
  // Pace and size.
  {
    re: from(
      `(?:(?:walk|go|move) )?(?:${much} )?(?:(faster|quicker|more quickly)|(?:slower|more slowly))`,
      '(?:walk|go|move) (?:(quickly|fast|briskly)|slowly|slow)|(quickly)|slowly',
      // "You're too slow" asks for more, and "don't walk so slowly" does too.
      `(?:you(?:'re| are)(?: (?:walking|going|moving))? |you (?:walk|go|move) )?(?:${much} )?too (?:(slow(?:ly)?)|(?:fast|quick(?:ly)?))`
    ),
    to: (hit) => ({ action: { do: 'pace', pace: hit.slice(1).some(Boolean) ? 'faster' : 'slower' } }),
    strict: true
  },
  {
    re: from(
      `speed (?:it )?up|hurry up|hurry|get a move on|pick up the pace|run(?: faster)?|jog|(?:try to )?keep up(?: with me)?${alone}`
    ),
    to: say({ do: 'pace', pace: 'faster' }),
    strict: true
  },
  {
    re: from("slow (?:it )?down|take your time|no (?:rush|hurry)|(?:do not|don't) (?:rush|hurry)"),
    to: say({ do: 'pace', pace: 'slower' }),
    strict: true,
    cried: true
  },
  {
    re: from('(?:walk|go) normally|(?:(?:walk|go|back) (?:at |to )?)?(?:(?:a|your) )?normal (?:speed|pace)'),
    to: say({ do: 'pace', pace: 'normal' }),
    strict: true
  },
  {
    re: from(
      `(?:(?:get|grow|be|become|make yourself|go) )?(?:back to )?(?:your )?(?:${much} )?(?:(bigger|larger|taller)|(smaller|tiny|shorter)|life[- ]?sized?|(?:normal|full|real|actual) size)`
    ),
    to: (hit) => ({ action: { do: 'size', size: hit[1] ? 'bigger' : hit[2] ? 'smaller' : 'life' } }),
    strict: true
  },
  {
    re: from(
      `grow(?: (?:taller|bigger))?|double your size|(?:be )?(?:twice|double) (?:as (?:big|tall|large)|(?:the|your) size)|be (?:big|tall|huge|(?:a )?giant)|you(?:'re| are) (?:${much} )?too (?:small|short|tiny)`
    ),
    to: say({ do: 'size', size: 'bigger' }),
    strict: true
  },
  {
    re: from(
      `shrink(?: (?:down|yourself))?|(?:be )?half (?:as (?:big|tall|large)|(?:the|your) size|size)|be (?:small|little)|you(?:'re| are) (?:${much} )?too (?:big|tall|large|huge)`
    ),
    to: say({ do: 'size', size: 'smaller' }),
    strict: true
  },
  // The face.
  feel(
    'happy',
    '(?:smile(?! for the)|grin|beam)(?: (?:at|for) (?:me|us))?',
    '(?:give (?:me|us)|show (?:me|us)|let me see|see) (?:a|your) (?:(?:big|little|nice) )?(?:smile|grin|laugh)|(?:laugh|giggle|chuckle)(?: (?:at|for) (?:me|us))?',
    "cheer up|(?:do not|don't) (?:be|look) (?:so )?(?:sad|gloomy|upset|miserable)"
  ),
  feel('angry', 'frown(?: at me)?|scowl'),
  feel('sad', 'pout|cry(?: for (?:me|us))?'),
  feel('surprised', '(?:make|pull) a (?:(?:funny|silly) )?face'),
  feel(
    'sleepy',
    '(?:go to|pretend to) sleep|(?:act|pretend to be) asleep|close your eyes|(?:have|take) a nap|(?:doze|nod) off'
  ),
  feel(
    'calm',
    "wake up|open your eyes|relax|calm down|(?:do not|don't) (?:be|look) (?:so )?(?:angry|cross|mad|worried|scared|serious)|(?:stop|quit) frowning|(?:do not|don't) smile"
  ),
  ...FEELINGS.filter((feeling) => !['happy', 'angry', 'sad', 'sleepy', 'calm'].includes(feeling)).map(
    (feeling) => feel(feeling)
  ),
  // "Be sad." "Be serious" is no order for the face.
  {
    re: from(`be (?!serious|normal)(?:${FEELINGS.map((feeling) => `(${feelings[feeling]})`).join('|')})`),
    to: (hit) => ({ action: { do: 'feel', feeling: FEELINGS[hit.slice(1).findIndex(Boolean)] } }),
    strict: true,
    direct: true
  },
  // Gestures.
  perform(
    'wave',
    `wave(?: (?:hello|hi|goodbye|bye|(?:to|at) ${somebody}|(?:your|both|with both|with your) (?:hands?|arms?)|back))*|give ${somebody} a wave`
  ),
  {
    re: from(`say (?:hello|hi|hey|goodbye|bye(?: bye)?)(?: to (?:${somebody}|\\w+))?`),
    to: say({ do: 'perform', move: 'wave' }),
    keep: true
  },
  perform(
    'bow',
    `(?:take|do) a (?:little )?bow|give (?:me|us) a bow|(?:bow(?: down)?|curtsy)(?: (?:to|for) ${somebody})?`
  ),
  perform('nod', '(?:do|give (?:me|us)) a nod|nod(?: your head)?(?: yes)?'),
  perform('shake', 'shake your head(?: no)?'),
  perform(
    'dance',
    `(?:slow[- ])?dance(?: (?:for|with) ${somebody}| to (?:the|this|that|some) (?:music|song|tune|beat|radio|record)| a (?:little|bit)| (?:some|once) more)?|(?:do )?another dance`,
    'do (?:a|your|the|some|a little)(?: (?:little|happy|silly|funny|new|different))? danc(?:e|ing)|show (?:me|us) (?:your|some) (?:best )?(?:dance )?moves|start dancing|bust a move|boogie',
    "(?:(?:how|what) about|fancy|may i have) (?:a|another|this|the next) dance|(?:it's )?time to dance"
  ),
  perform(
    'clap',
    `(?:clap|applaud)(?: your hands)?(?: for ${somebody})?|give (?:me|us|them|yourself) a (?:round of applause|clap|big hand)`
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
    '(?:do|give (?:me|us)) a (?:little )?(?:spin|twirl|pirouette)|(?:do|make) a full (?:turn|circle)|(?:spin|twirl|rotate)(?: (?:around|round))?'
  ),
  perform(
    'pose',
    `(?:strike|do) a pose|pose(?: (?:for|with) (?:a (?:photo|picture|selfie)|${somebody}))?|smile for the camera`,
    // A picture of the two of them. The avatar has no camera to take one of anything else.
    `(?:(?:let me|(?:can|could|may) i|i want to|i(?:'d| would) like to) )?(?:take|get|have) a (?:(?:photo|picture|pic|selfie) (?:(?:together )?with (?:me|you|us)|together|of you)|selfie)`
  ),
  perform(
    'drink',
    '(?:have|take) (?:a|some|your) (?:drink|sip|coffee|tea|water|cup of (?:tea|coffee))|drink(?: (?:something|some water|your (?:coffee|tea|drink)))?'
  ),
  perform(
    'phone',
    '(?:answer|pick up) (?:the|your) phone|(?:take|make) (?:a|the|that) phone call|(?:take|make) a call|pretend to be on the phone'
  ),
  perform('text', '(?:check|look at|get out|play with) your phone'),
  perform('read', 'read (?:(?:the|a|your) (?:paper|newspaper|book)|something)'),
  // "Knock knock" is a joke that wants an answer.
  perform('knock', 'knock(?![ ,.!]+knock)(?: (?:on|at) (?:the|that|a) (?:door|wall))?'),
  // "Do squats help?" is a question, so there is a word for how many.
  perform(
    'squat',
    '(?:do|give (?:me|us)|show (?:me|us)) (?:a|some|your|a few|a couple of|two|three|five|ten|another)(?: (?:quick|deep))? squats?|squat(?: down)?|crouch(?: down)?|bend (?:down|your knees)'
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
    re: from(
      'surpri[sz]e (?:me|us)|entertain (?:me|us)|do (?:a trick|anything|something(?: (?:else|cool|fun|funny|silly|different|interesting))?)',
      "show (?:me|us) (?:a trick|what you can do|something(?: (?:cool|fun|funny|silly))?)|(?:do not|don't) just stand there"
    ),
    to: say({ do: 'surprise' }),
    strict: true
  },
  // Hands.
  {
    re: from(
      `(?:(?:(?:give|do)(?: ${somebody})?|have|(?:can|could|may) i (?:have|get)|how about) (?:a |another )?)?hi(?:gh)?[- ]?(?:five|5)(?: ${somebody})?`,
      'give(?: me)? (?:five|5)'
    ),
    to: say({ do: 'hand', way: 'five' })
  },
  {
    re: from(
      'shake (?:(?:my|his|her|their) hand|hands)|(?:give me|hold out|put out|reach out|offer me) your hand|put your hand out|(?:hold|take) my hand|hold hands',
      "(?:let me|(?:can|could|may) i|i(?:'d| would) like to) shake your hand|(?:(?:give me|do|have|how about) )?a (?:(?:good|firm) )?handshake|handshake"
    ),
    to: say({ do: 'hand', way: 'shake' })
  },
  {
    re: /^(?:(?:raise|lift(?: up)?|put up|hold up|stick up) (?:(your|both(?: your)?|an?) )?(?:(left|right) )?(hands?|arms?)(?: up)?|(?:put|hold|stick|throw) (?:(your|both(?: your)?|an?) )?(?:(left|right) )?(hands?|arms?) (?:up|in the air|above your head)|(hands|arms) (?:up|in the air)|reach for the (?:sky|ceiling))(?: (?:high|in the air|(?:over|above) your head))?\b/i,
    to: (hit) => {
      const one = hit[2] ?? hit[5]
      const single = /^(?:hand|arm)$/i.test(hit[3] ?? hit[6] ?? '') && !/^both/i.test(hit[1] ?? hit[4] ?? '')
      return { action: { do: 'raise', hand: one ? side(one) : single ? 'right' : 'both' } }
    },
    strict: true
  },
  {
    re: from('do (?:it|that) (?:again|one more time|once more)|again|one more time|once more|encore'),
    to: (_, scene) => (scene.repeat ? { action: { do: 'again' } } : undefined),
    strict: true
  },
  // "What can I say? I love cake." is a manner of speaking.
  {
    re: from(
      'what (?:commands|moves|tricks) (?:can you do|do you know|are there|can i use)',
      `what (?:can|should|do) i (?:say|ask you to do|tell you to do)(?: to you)?(?: (?:in )?here)?${alone}`,
      'what can (?:i|we) do (?:in )?here|what can you show (?:me|us)',
      '(?:show(?: me)?|list|give me)(?: me)? (?:all )?(?:the |your )?(?:commands|moves|tricks)|(?:what are )?(?:(?:the|your) )?commands'
    ),
    to: say({ do: 'help' }),
    strict: true
  },
  // "Help me!" may be a cry for help, so it is answered as conversation.
  { re: from(`help${alone}`), to: say({ do: 'help' }), direct: true }
]

/** The director decides what can move. Seats are only for sitting on. */
function fetched(found: ReturnType<typeof which>, scene: Vocabulary): Found | undefined {
  return found && !scene.things?.some(({ id, seat }) => seat && id === found.id)
    ? {
        action: { do: 'fetch', what: found.id },
        rest: found.rest.replace(/^(?: (?:up|here|over(?: here)?|to (?:me|us)|back))+(?!\w)/i, '')
      }
    : undefined
}
