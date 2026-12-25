// Only finalized visitor input can request movement. Neither model text nor
// partial speech hypotheses reach this parser.
const intents = [
  ['Stay', /^(?:stop (?:walking|moving|following(?: me)?)|stay(?: here| there| put)?|wait here|stop)\b/i],
  ['Follow', /^(?:follow me|walk (?:with|beside|alongside) me|keep up with me)\b/i],
  ['Come', /^(?:come (?:over )?here|(?:come|walk) to me)\b/i],
  ['Left', /^walk (?:to (?:my |the )?)?left\b/i],
  ['Right', /^walk (?:to (?:my |the )?)?right\b/i],
  ['Explore', /^(?:walk around|take a walk|explore)\b/i]
]

// A correction can also come after the question, in the same final transcript.
const retraction =
  /(?:^|[.!?;,]\s*)(?:(?:actually|please|wait|sorry|oops|but|on second thought)[,\s.!?]+){0,3}(?:no|do not|don['’]?t|never|nevermind|instead|cancel|stop|hold on|forget (?:it|that)|scratch that|i changed my mind)\b/i

export function splitMotion(text, name) {
  if (typeof text !== 'string' || !text.trim() || text.length > 500) throw Error('Invalid transcript')
  const original = text.trim()
  let s = original.replace(/\s+/g, ' ')
  if (/^[a-z]+$/i.test(name)) s = s.replace(new RegExp('^(?:(?:hey|hi)[, ]+)?' + name + '[,.! ]+', 'i'), '')
  s = s.replace(/^(?:(?:can|could|would) you )?(?:please[, ]+)?/i, '')
  for (const [motion, re] of intents) {
    const hit = s.match(re)
    if (!hit) continue
    const rest = s.slice(hit[0].length).replace(/^[, ]*please\b/i, '')
    if (/^[\s,.!?]*$/.test(rest)) return { motion, question: '' }
    // Require a clause boundary. “Follow me on social media”, “walk right
    // through the door” and “explore the market” are conversation.
    const clause = rest.match(/^(?:\s*[,;.!?]+\s*| +(?:and|then|while) +)(?:(?:and|then) +)?(.+)$/i)
    if (!clause) break
    const question = clause[1].trim()
    if (!question || retraction.test(question)) break
    return { motion, question }
  }
  return { question: original }
}

export function visitorTurn(story, transcript, walk) {
  if (walk === undefined) return { question: transcript }
  if (walk !== 'mixed' && walk !== 'only') throw Error('Invalid voice mode')
  const { motion, question } = splitMotion(transcript, story.name)
  return { motion, question: walk === 'only' ? '' : question }
}
