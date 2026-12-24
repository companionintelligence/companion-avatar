/**
 * What a visitor's words ask the avatar's body to do.
 *
 * Fixed phrases, so that an order works with any language model or none. The words are only ever the visitor's
 * own: a reply can never move the avatar. An order must open a clause and end it, which is what tells "follow me"
 * from "follow me on social media". An order missed is a nuisance; one taken out of conversation is worse.
 *
 * `scripts/live-stories` runs this file in plain Node, which is why the grammar is imported with its `.ts`.
 */
import { isStop, type Action, type Heard, type Vocabulary } from './grammar/orders.ts'
import { article, escape, namedIn, speaking, spokenOf, which } from './grammar/names.ts'
import * as say from './grammar/phrasing.ts'
import { rules, sideways, type Found, type Kind } from './grammar/rules.ts'
import { mend } from './grammar/spelling.ts'

export { FEELINGS, isStop, MOVES, opposite } from './grammar/orders.ts'
export type { Action, Feeling, Heard, Move, Named, Vocabulary } from './grammar/orders.ts'
export { findNamed, inSentence } from './grammar/names.ts'
export { meant } from './grammar/spelling.ts'

/** Longer texts are pasted or dictated, not ordered. */
const LIMIT = 500
/** Orders in one breath, after the first. */
const DEPTH = 7
/** Few texts take ten tries to read. "Sit down, no, sit down, no" and so on would take them without end. */
const TRIES = 40

type Do = Action['do'][]
/** Orders that a pace of their own makes sense for. */
const paced = (
  'follow come closer back ahead side front behind aside round orbit stroll go show use touch fetch tour there ' +
  'explore sit home'
).split(' ') as Do
/** Orders that can be done over again at once. */
const repeats = 'perform round orbit turn stroll back closer ahead side'.split(' ') as Do
/** What people say to each other about the way to the station. */
const directions = 'side turn ahead'.split(' ') as Do
/** Orders after which the avatar keeps its place. */
const settled = 'sit there raise feel glance'.split(' ') as Do
/** Orders that people also refuse: "don't sit on the bench". Those they often do have words of their own. */
const refusable = [...paced, ...directions, 'sit', 'stand', 'look', 'point'] as Do

/** What a clause is read with. */
interface Reading {
  scene: Vocabulary
  vocative?: RegExp
  /** How many more orders may follow. */
  depth: number
  /** What is left of the tries, for every clause of the text together. */
  tries: { left: number }
  /** Speech is written down without commas: a clause may also end where another plainly begins. */
  loose?: boolean
}

/** A clause that is being read. */
interface Clause {
  text: string
  /** Whether it was put as a question: "can you sit down?" */
  asked: boolean
}

/** The clause as it stands, and then without each thing people put before an order. */
function* layers(text: string, vocative?: RegExp) {
  let words = text
  let asked = false
  let direct = true
  let cried = false
  yield { words, asked, direct, cried }
  for (let i = 0; i < 8; i++) {
    const cut = [vocative, say.opener, say.cry, say.politeAsk, say.goAnd].find((lead) => lead?.test(words))
    if (!cut) return
    asked ||= cut === say.politeAsk
    cried ||= cut === say.cry
    direct &&= !/\b(?:you|to)\b/i.test(words.match(cut)![0])
    const doing = cut === say.politeAsk || /^(?:start|try|keep)\b/i.test(words)
    words = words.replace(cut, '')
    if (doing) words = say.plainly(words)
    yield { words, asked, direct, cried }
  }
}
const heart = (text: string, vocative?: RegExp) => [...layers(text, vocative)].at(-1)!.words

/** Read one clause and whatever follows it. Undefined when it is not an order. */
function read(text: string, reading: Reading): Heard | undefined {
  if (reading.depth < 0 || reading.tries.left-- <= 0) return undefined
  const { scene, vocative, depth } = reading
  let words = text
  for (const layer of layers(text, vocative)) {
    words = layer.words
    // "Run to the window" is "walk to the window", quickly. "Run the tap" is not.
    const manner = say.manners.find(([way]) => way.test(words))
    const ways: [string, Action['how']][] = [[words, undefined]]
    if (manner) ways.unshift([words.replace(manner[0], manner[1]), manner[2]])
    for (const [said, how] of ways)
      for (const rule of rules) {
        if (rule.direct && (reading.loose || !layer.direct)) continue
        if (layer.cried && !rule.stop && !rule.cried) continue
        const hit = said.match(rule.re)
        const order = hit && rule.to(hit, scene)
        if (!order) continue
        const rest = order.rest ?? said.slice(hit[0].length)
        const heard = finish(order, rest, rule, how, { text, asked: layer.asked }, reading)
        if (heard) return heard
        if (heard === false) return undefined
      }
  }
  // "Go to the door. Don't come back!" is about later, and so is any refusal that follows an order.
  const no = depth === DEPTH && words.match(say.never)
  if (no) return refusal(words.slice(no[0].length), reading)
  // "No, the lamp." "And now the radio." "What about the window?" "The radio instead." "The chair, not the bench."
  const about =
    words.match(/^(?:what|how) about (.+)$/i) ??
    words.match(/^(.+) instead[\s.!]*$/i) ??
    words.match(say.thisNotThat)
  const lead = text.slice(0, text.length - words.length)
  const again =
    about ||
    // "The other radio we had was louder" goes on, and asks for nothing.
    (/^(?:the )?other\b/i.test(words)
      ? !reading.loose
      : /\b(?:and|now|no|nope|not|sorry|next|then|also|mean|meant|said)\b/i.test(lead))
  if (!again) return undefined
  // "Show me the stove. Sit down. And the lamp?" Nobody sits on a lamp, so it goes with the stove.
  for (const last of [scene.recent, scene.recentThing]) {
    const heard = last && likewise(last, about ? about[1] : words, { ...reading, depth: 1 })
    if (heard) return heard
  }
  return undefined
}

/** "Don't go to the stove, go to the window." The first of them must be an order too, and is not carried out. */
function refusal(text: string, reading: Reading): Heard | undefined {
  const words = text.replace(say.notYet, '')
  const refused = read(words, { ...reading, depth: 0 })
  if (!refused?.actions.every((action) => refusable.includes(action.do))) return undefined
  const { question } = refused
  const instead = question && say.rather.test(words.slice(0, -question.length)) ? `, ${question}` : ''
  return halt({ do: reading.scene.following ? 'follow' : 'stay' }, instead, false, reading) || undefined
}

/** The small words after an order, and what they change about it. */
function trimmed(rest: string, scene: Vocabulary, how: Action['how']) {
  let [addressed, copies, delay] = [false, 1, 0]
  for (let i = 0; i < 8; i++) {
    const before = rest
    rest = rest.replace(say.notThat, '')
    const cut = rest.match(say.tail)
    if (cut) {
      const left = rest.slice(cut[0].length)
      // In "come here, now turn around" the "now" belongs to what comes next.
      const next = /^\s*,/.test(cut[0]) && /^ +(?!and\b|then\b)\w/i.test(left)
      if (!next || [say.tail, say.adverb, say.times, say.later].some((words) => words.test(left))) rest = left
    }
    rest = rest.replace(say.adverb, (_, quick) => ((how = quick ? 'quickly' : 'slowly'), ''))
    rest = rest.replace(say.times, (_, word, count) => {
      copies = word ? (/once/i.test(word) ? 1 : 2) : count ? say.numberOf(count) : 3
      return ''
    })
    rest = rest.replace(say.later, (_, count, unit) => ((delay = say.secondsOf(count, unit)), ''))
    if (scene.name)
      rest = rest.replace(
        new RegExp('^[, ]*' + escape(scene.name) + '\\b', 'i'),
        () => ((addressed = true), '')
      )
    if (rest === before) break
  }
  return { rest, how, addressed, copies, delay }
}

/** The clause that follows, if this one ends here. `runs` when nothing but the words shows where. */
function following(rest: string, addressed: boolean, loose?: boolean) {
  const joined = rest.match(say.boundary)
  if (joined) {
    // "Dance while you tell me a story."
    const next = joined[2] ? say.plainly(joined[3].replace(/^you(?:'re| are)? /i, '')) : joined[3].trim()
    return { next, mark: joined[1] ?? '', runs: false }
  }
  const on = addressed || loose ? rest.match(/^ +(.+)$/) : null
  return on ? { next: on[1].trim(), mark: '', runs: !addressed } : undefined
}

/** What only sounds like a change of mind: "strike a pose. Don't move!", "come back! Don't go!" */
const agrees = (action: Action, next: string) =>
  action.do === 'come'
    ? /^(?:do not|don't) (?:go|walk)\b/i.test(next)
    : (settled.includes(action.do) || ('move' in action && action.move === 'pose')) &&
      /^(?:do not|don't) move\b/i.test(next)

/**
 * Read what follows an order. Undefined when the words go on, so that this was not the order: "follow me on
 * social media". False when they show that there was none at all: "come here, never mind".
 */
function finish(
  order: Found,
  after: string,
  kind: Kind,
  manner: Action['how'],
  { text, asked }: Clause,
  reading: Reading
): Heard | false | undefined {
  const { scene, vocative, depth, loose } = reading
  const { rest, how, addressed, copies, delay } = trimmed(after, scene, manner)
  const action = how && paced.includes(order.action.do) ? { ...order.action, how } : order.action
  if (kind.stop) return halt(action, rest, addressed, reading)
  const deeper = { ...reading, depth: depth - 1 }
  if (kind.before) {
    const more = read(rest.replace(/^[\s,.;:!?-]*(?:(?:and|then|so)\b[, ]*)*/i, ''), deeper)
    if (!more) return undefined
    return isStop(more.actions[0]) ? more : { ...more, actions: [action, ...more.actions] }
  }

  const actions = [...repeated(action, copies), ...(order.others ?? [])]
  if (delay) actions.unshift({ do: 'wait', seconds: delay })
  if ('ask' in action && action.ask) return { actions, question: text.trim() }
  const said = kind.keep ? text.slice(0, text.length - after.length).trim() : ''
  if (/^[\s,.!?]*$/.test(rest)) return { actions, question: said && text.trim() }
  // Require a clause boundary. "Follow me on social media", "walk right through the door" and
  // "explore the market" are conversation.
  const end = following(rest, addressed, loose)
  if (!end) return undefined
  const { next, mark, runs } = end
  if (!next) return false
  if (say.pleased.test(next)) return { actions, question: said }
  if (say.reported.test(next)) return false
  if (directions.includes(action.do) && say.consequence.test(next)) return false

  const then = { ...deeper, scene: spokenOf(action, scene) }
  const instead = (words: string): Heard | undefined => {
    const left = words.replace(say.takenBack, '')
    if (!left) return undefined
    const more = say.slip.test(left) ? instead(left.replace(say.slip, '')) : undefined
    return more ?? likewise(action, left, reading) ?? read(left, then)
  }
  const taken = next.match(say.retraction)
  // "Go to the window. Stop!" ends it now. "Go to the window and stop" says where it ends.
  const planned =
    /^[\s,]*(?:(?:and|then|but) )+(?:stop(?! (?:at|by|near)\b)|do not|don't)\b/i.test(rest) ||
    agrees(action, next)
  if (taken && !planned && !(runs && taken.index)) {
    const from = taken.index! + taken[0].length
    const left = next.slice(from)
    // "Sit down. No, cancel that."
    if (/\w/.test(left) && !left.replace(say.takenBack, '')) return false
    // "Follow me. Stop!" is a stop. "Go left, no, right" is right.
    const words = next.slice(from - taken[1].length)
    const stop = read(words, { ...then, depth: 0 })
    // "Stop the music! Stop it!" means the music both times.
    if (stop && !stop.question && stop.actions.every(isStop))
      return action.do === 'use' && action.on === false ? { actions, question: said } : stop
    // "Go to the window. Don't come back." takes nothing back.
    if (!/^(?:do not|don't) \w/i.test(words)) return instead(left) ?? false
  }
  const slipped = next.match(say.slip)
  const better = slipped && instead(next.slice(slipped[0].length))
  if (better) return better
  // "Explore? What does that mean?" asks about the word. "What's that? Turn it on." asks about the thing.
  if (mark.includes('?') && !asked && action.do !== 'show') return false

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
    const more =
      (!runs || article.test(next) ? likewise(action, next, { ...then, depth }) : undefined) ??
      read(next, then)
    if (more)
      return {
        actions: together(actions, more.actions),
        question: [said, more.question].filter(Boolean).join('. ')
      }
  }
  const joined = /^ +and\b/i.test(rest)
  const why = !joined && isWhy(next, text.slice(0, -rest.length).trim(), mark)
  if (runs && (!say.sentence.test(next) || (kind.strict && !why))) return undefined
  const saying = kind.strict || (kind.saying && joined)
  if (saying && !why && !say.asks.test(heart(next, vocative))) return false
  return { actions, question: said ? text.trim() : next }
}

/**
 * "Slow down! This is too fast for me." After words that people also say to each other, a statement must give the
 * reason. "Yawn, this is boring" is a sigh.
 */
function isWhy(next: string, order: string, mark: string) {
  if (mark && say.wished.test(order)) return true
  if (!say.states.test(next)) return false
  if (/\b(?:me|us|my|our)\b/i.test(order) || say.reason.test(next)) return true
  if (!mark || say.comment.test(next) || /^(?:yawn|gasp|shrug|cry)$/i.test(order)) return false
  return mark.includes('!') || !say.topic.test(order) || !say.ofTopic.test(next)
}

/**
 * "Say hello and wave" is one wave, "take a step back, that's too close" one step, and "follow me, this way" only
 * says how.
 */
const covers = (action: Action, next: Action) =>
  Object.entries(next).every(([key, value]) => action[key as keyof Action] === value) ||
  (action.do === 'follow' && next.do === 'come')

/** One order after another. Following has no end of its own, so a halt after it leaves nothing of it. */
function together(first: Action[], then: Action[]): Action[] {
  const last = first.at(-1)!
  if (last.do === 'follow' && isStop(then[0]) && then[0].do !== 'quiet') return then
  return [...first, ...(covers(last, then[0]) ? then.slice(1) : then)]
}

/** "Spin three times". Turning right round more than once is a spin. */
function repeated(action: Action, copies: number): Action[] {
  if (copies < 2 || !repeats.includes(action.do)) return [action]
  const one: Action =
    action.do === 'turn' && action.side === 'around' ? { do: 'perform', move: 'spin' } : action
  return Array.from({ length: Math.min(5, Math.round(copies)) }, () => one)
}

/** A stop, and what the visitor wants after it. */
function halt(action: Action, rest: string, addressed: boolean, reading: Reading): Heard | false | undefined {
  if (say.unstop.test(rest)) return false
  if (/^[\s,.;:!?-]*$/.test(rest)) return { actions: [action], question: '' }
  // "Stop by the shop" and "wait until tomorrow" are not stops: a real one ends its clause.
  const end = following(rest, addressed, reading.loose)
  if (!end?.next) return undefined
  const { next, runs } = end
  if (say.reported.test(next)) return false
  // "Stop dance and sit down" asks for no dance.
  const refused = runs && next.match(say.refused)
  if (refused) return halt(action, next.slice(refused[0].length), false, reading)
  if (say.listening.test(next) || (!runs && say.pleased.test(next)))
    return { actions: [action], question: '' }
  const more = read(next, { ...reading, depth: reading.depth - 1 })
  if (more) {
    // A second stop says the same thing louder.
    const first = more.actions.findIndex((one) => !isStop(one))
    const stops = first < 0 ? more.actions : more.actions.slice(0, first)
    const others = first < 0 ? [] : more.actions.slice(first)
    return { actions: [...strongest(action, stops), ...others], question: more.question }
  }
  // "Stop and think about it" is advice.
  const apart = runs ? say.sentence.test(next) : addressed || !/^ /.test(rest) || say.asks.test(next)
  return apart ? { actions: [action], question: next } : undefined
}

/** "Go left, then right" and "show me the radio and the lamp": the same again with something else. */
function likewise(action: Action, text: string, reading: Reading): Heard | undefined {
  const { scene, depth } = reading
  // "Turn off the lamp and on the radio."
  const way = action.do === 'use' && text.match(/^(?:on|off) (?=\w)/i)
  const like = way ? { ...action, on: /^on/i.test(way[0]) } : action
  const words = (way ? text.slice(way[0].length) : text).replace(
    /^(?:(?:and|then|now|next|also|please|to|at|on|by|over|towards?)\b[, ]*)+/i,
    ''
  )
  const found = another(like, words, scene)
  return (
    (found &&
      finish(
        found,
        found.rest!,
        {},
        undefined,
        { text: words, asked: false },
        {
          ...reading,
          depth: depth - 1
        }
      )) ||
    undefined
  )
}

function another(action: Action, words: string, scene: Vocabulary): Found | undefined {
  const way = words.match(/^(?:(my|the|your) )?(left|right|up|down)\b(?!\s*\?)/i)
  const same = way && sideways(action, way[1], way[2])
  if (same) return { action: same, rest: words.slice(way[0].length) }
  // "Look at the window, then at me."
  const me = words.match(/^me\b/i)
  if (me && ['look', 'glance'].includes(action.do)) return { action: { do: 'face' }, rest: words.slice(2) }
  if (me && action.do === 'go') return { action: { do: 'come' }, rest: words.slice(2) }
  // "To the window and back."
  const back = action.do === 'go' && words.match(/^back(?: (?:here|to me))?\b/i)
  if (back) return { action: { do: 'come' }, rest: words.slice(back[0].length) }

  const thing = which(words, spokenOf(action, scene), action.do === 'sit')
  if (!thing) return undefined
  if (action.do === 'sit') return { action: { do: 'sit', on: thing.id }, rest: thing.rest }
  const usable = scene.things?.some(({ id, use }) => use && id === thing.id)
  const key = (['to', 'at', 'what'] as const).find((key) => key in action)
  return key && (action.do !== 'use' || usable)
    ? { action: { ...action, [key]: thing.id } as Action, rest: thing.rest }
    : undefined
}

/** One action for a stop said several ways. */
function strongest(first: Action, others: Action[]): Action[] {
  const all = [first, ...others]
  if (all.some((action) => action.do === 'stop')) return [{ do: 'stop' }]
  return all.filter((action, i) => all.findIndex((other) => other.do === action.do) === i)
}

/**
 * Where an order may begin after something else: at the next sentence, after a remark and its comma, and, in speech
 * that is written down without either, at "can you" and "please". After a remark it must be `whole`.
 */
function* starts(
  text: string,
  { vocative, loose }: Reading
): Generator<{ at: number; remark?: string; whole?: string }> {
  let from = 0
  for (const [sentence] of text.matchAll(/.+?(?:[.!?]["')]* +|$)/g)) {
    if (from) yield { at: from }
    let clause = 0
    for (const { index } of sentence.matchAll(/, (?=\S)/g)) {
      const said = sentence.slice(clause, index)
      const remark = vocative ? said.replace(vocative, '') : said
      clause = index + 2
      if (say.unfinished.test(sentence.slice(0, index))) break
      // One or two orders are short, and a long text has many commas to try.
      const whole = sentence.slice(clause).trim()
      if (whole.length < 100 && say.statement.test(remark)) yield { at: from + clause, remark, whole }
    }
    const lead = loose ? sentence.match(say.lead)?.[0].length : undefined
    if (lead) yield { at: from + lead }
    from += sentence.length
  }
}

/** Whether orders after a remark and its comma are for the avatar, or only a part of what the remark says. */
function wanted(actions: Action[], words: string, remark: string): boolean {
  // "He is tall, dark." "It's a small village, nice and quiet."
  if (/^(?:\w+|(?!.*\b(?:be|keep|please) quiet).+ quiet)\.?$/i.test(words))
    return /^(?:stop|freeze|halt|wait)\b/i.test(words)
  if (actions.every(isStop)) return true
  const parts = words
    .replace(/[\s.!?]+$/, '')
    .split(/,? and (?:then )?|, (?:then )?/i)
    .filter((part) => !say.pleased.test(part))
  // "That's all we did, sit and wait." "I have two hobbies, music and dance." "That's what we came for, the tour."
  const topics = parts.every((part) => say.topic.test(part)) && (parts.length > 1 || article.test(words))
  if ((topics || say.explained.test(remark)) && !/\b(?:please|me|us|my)\b/i.test(words)) return false
  const ways = actions.some(
    (action) => directions.includes(action.do) && !('side' in action && action.side === 'around')
  )
  if (!say.remark.test(remark)) return parts.length === 1 && !ways && !say.theirs.test(remark)
  // "The toilet is upstairs, turn left." "My dad is strict, sit down, stand up."
  return actions.length === 1
    ? !ways || /\b(?:i|you|we|my)\b/i.test(remark)
    : actions.length === 2 && !ways && / and /i.test(words)
}

/** Read an order, and any that comes after a remark: "come over here. I want to show you something. Sit down." */
function readOn(text: string, reading: Reading): Heard | undefined {
  const order = read(text, reading)
  if (!order?.question || order.question === text || !text.endsWith(order.question)) return order
  const more = later(order.question, { ...reading, scene: spokenOf(order.actions.at(-1)!, reading.scene) })
  if (!more) return order
  return more.actions[0].do === 'stop' ? more : { ...more, actions: together(order.actions, more.actions) }
}

/** "It's dark in here. Turn on the lamp. Thank you." The order is not where the text begins. The rest is answered. */
function later(text: string, reading: Reading): Heard | undefined {
  let { scene } = reading
  let from = 0
  for (const { at, remark, whole } of starts(text, reading)) {
    const [before, after] = [text.slice(0, at).replace(/[\s,]+$/, ''), text.slice(at)]
    // What follows "then he told me" are his words.
    if (say.quoting.test(before)) return undefined
    // "The lamp is too bright. Turn it off."
    if (/\b(?:it|them)\b/i.test(after)) scene = speaking(namedIn(text.slice(from, at), scene), scene)
    from = at
    const now = { ...reading, scene }
    const alone = whole && read(whole, now)
    if (remark && whole && (!alone || alone.question || !wanted(alone.actions, whole, remark))) continue
    const order = readOn(after, now)
    if (!order) continue
    const { actions, question } = order
    if (say.retold.test(question)) return undefined
    // "He never calls. What can I say?" asks for no list, and "I'm all ears. Go on, what then?" for no walk.
    if (actions.some((action) => action.do === 'help' || (action.do === 'resume' && question))) continue
    const stops = isStop(actions[0])
    // "Sit down... no, cancel that" is a change of mind, and "in May. No, wait, it was June" a slip put right.
    if (stops && (say.unstop.test(after) || say.pausing.test(after))) continue
    // "What makes you happy? Music?"
    if (!stops && say.wondering.test(before) && say.guess.test(after)) continue
    // "My recipe is simple. Fry the onions. Add the rice." Nobody says that to the avatar.
    if (!stops && question && !say.states.test(question) && !say.talks.test(question)) continue
    // "What a lovely tune. Stop!" wants no answer, nor does "What is that? No, stop." "What is that? Don't move." does,
    // and so does "What was her name? Wait. Joy. No, Hope."
    const instead = after.slice(0, after.length - question.length).match(say.retraction)?.[1]
    const answered = !stops || (/\?/.test(before) && (!instead || /^do/i.test(instead)))
    return { actions, question: [answered && before, question].filter(Boolean).join('\n') }
  }
  return undefined
}

/** "Why are you walking away from me, stop!" Whatever is said before it, a stop at the very end is a stop. */
function stopAtLast(text: string, reading: Reading): Heard | undefined {
  const last = text.match(say.atLast)
  if (!last || say.quoting.test(last[1]) || say.reported.test(last[1])) return undefined
  // "We live in a small street, green, quiet." Only after a few words does that hush anybody.
  if (/^(?:please |just |now )*quiet\b/i.test(last[2]) && !/^(?:[\w']+ ){0,4}[\w']+$/.test(last[1]))
    return undefined
  const order = read(last[2], { ...reading, depth: 0 })
  return order && !order.question && order.actions.every(isStop) ? order : undefined
}

/** "Tell me a story while you walk around" and "tell me a joke and sit down". */
function alongside(text: string, reading: Reading): Heard | undefined {
  const along =
    text.match(/^(.{3,160}?),? (?:while|as) (?:you(?:'re| are)? )?(.+)$/i) ??
    text.match(/^((?:(?!\b(?:how|to|who|that|when|about)\b).){3,80}?),? and (?:then )?(.+)$/i)
  if (!along || /["“”]/.test(text) || !say.telling.test(heart(along[1], reading.vocative))) return undefined
  const order = read(say.plainly(along[2]), reading)
  return order && !order.question ? { actions: order.actions, question: along[1].trim() } : undefined
}

/**
 * Split a visitor's finished words into what the body should do and what is left to answer.
 * Text that holds no order comes back whole as the question.
 */
export function hear(text: string, scene: Vocabulary = {}): Heard {
  const question = typeof text === 'string' ? text.trim() : ''
  if (!question || question.length > LIMIT) return { actions: [], question }
  const plain = say.tidy(question)
  const vocative = scene.name
    ? new RegExp('^(?:(?:hey|hi|hello|ok|okay|yo)[, ]+)?' + escape(scene.name) + '(?:[,.!?:;-]+ *| +|$)', 'i')
    : undefined
  const reading = { scene, vocative, depth: DEPTH, tries: { left: TRIES } }
  for (const words of readings(plain, scene)) {
    const heard = understand(words, reading)
    if (!heard) continue
    // What was said before the order, and after it.
    const parts = heard.question.split('\n').map((part) => inOwnWords(part, question))
    return { ...heard, question: parts.join(' ') }
  }
  return { actions: [], question }
}

/**
 * The words as they are, without a name at the end ("one second, Maya"), with nothing said twice, and with their
 * slips put right.
 */
function* readings(text: string, scene: Vocabulary) {
  yield text
  const uncalled =
    scene.name && text.replace(new RegExp('[, ]+' + escape(scene.name) + '[\\s.!?]*$', 'i'), '')
  if (uncalled && uncalled !== text) yield uncalled
  const once = text.replace(say.twice, '$1')
  if (once !== text) yield once
  const mended = mend(once, scene)
  if (mended) yield mended
}

/** What is left to answer, as the visitor wrote it: "what is 5 - 3?" is only read without its marks. */
function inOwnWords(question: string, text: string) {
  if (!question || say.tidy(text) === text) return question
  for (const gap of text.matchAll(/\s+/g)) {
    const [before, after] = [text.slice(0, gap.index), text.slice(gap.index + gap[0].length)]
    const own = [after, before.replace(/,+$/, '')].find((words) => say.tidy(words) === question)
    if (own) return own
  }
  return question
}

function understand(text: string, reading: Reading): Heard | undefined {
  const loose = { ...reading, loose: true }
  return (
    readOn(text, reading) ??
    later(text, reading) ??
    stopAtLast(text, reading) ??
    alongside(text, reading) ??
    readOn(text, loose) ??
    later(text, loose)
  )
}

/**
 * A pattern is compiled when it is first used. All of them together take a tenth of a second and more, and the
 * avatar would stand still for it at the first words somebody says. So a browser goes through them beforehand,
 * one at a time.
 */
function* patterns() {
  for (const { re } of rules) yield re
  for (const [way] of say.manners) yield way
  for (const one of Object.values(say)) if (one instanceof RegExp) yield one
}
if (typeof window !== 'undefined') {
  const left = patterns()
  const prepare = () => {
    const { value } = left.next()
    if (!value) return
    // The second use compiles it once more, for speed.
    for (const text of ['a', 'b']) value.test(text)
    setTimeout(prepare, 10)
  }
  setTimeout(prepare, 1000)
}
