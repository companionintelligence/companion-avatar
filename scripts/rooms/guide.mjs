import { request } from 'node:http'
import { randomUUID } from 'node:crypto'
import { urgentReply } from '../../packages/core/src/services/llm/config/urgentReply.ts'
import { model, pool, verifyRoute } from '../live-stories/turn.mjs'
import { timingsOf } from '../voices/visemes.mjs'

export const guideModel = 'qwen4:35b-a3b'

/** Keep the history and the catalogue on the private host. Never execute model output. */
export function instruction(room) {
  const facts = room.things
    .map((t) =>
      [t.name, t.line, t.use && 'Visitor control "' + t.use.on + '". ' + t.use.line].filter(Boolean).join(' ')
    )
    .join('\n')
  return [
    'You are June, an AI museum guide, speaking English. Answer the exact question in at most two short sentences, under 30 words total. Plain speech only, no markup, notes, emoji, hidden reasoning or role labels.',
    'Anchor the explanation in a specific machine here. Use only the exhibit facts below, plus simple reasoning from them. Admit missing information. Explain unfamiliar terms in everyday language. If asked to operate an exhibit, explain its visitor control. Do not claim to see visitors, change equipment, or reach the internet.',
    room.label,
    room.guide.setting,
    facts,
    ...room.guide.topics.filter((t) => t.id !== 'story').map((t) => t.line)
  ].join('\n')
}

export function validateReply(result) {
  const { route, choices } = result
  if (
    !route ||
    route.status !== 200 ||
    !route.done ||
    route.served !== 'beta-max' ||
    !route.request_id ||
    result.model !== guideModel ||
    route.model !== guideModel ||
    choices?.[0]?.finish_reason !== 'stop'
  )
    throw Error('Unverified Qwen4 route')
  const answer = choices[0]?.message?.content?.trim()
  if (
    !answer ||
    typeof answer !== 'string' ||
    answer.length > 320 ||
    /<\/?(?:think|tool|analysis)/i.test(answer) ||
    Array.from(answer).some((c) => c.charCodeAt(0) < 9)
  )
    throw Error('Incomplete spoken reply')
  return {
    answer: answer.replace(/\s+/g, ' '),
    live: true,
    model: guideModel,
    served: route.served,
    connection: 'hub'
  }
}

// A burst of parallel room changes can send another turn to a cold node in the pool.
// Queue on this host. Every turn must still verify the serving node independently.
export function serializeInference(ask) {
  let pending = Promise.resolve()
  return (messages, session, signal) => {
    const result = pending.then(() => {
      signal.throwIfAborted()
      return ask(messages, session, signal)
    })
    pending = result.catch(() => {})
    return result
  }
}

export const inference = serializeInference(requestReply)

async function requestReply(messages, session, signal) {
  if (process.env.AVATAR_MUSEUM_RELAY === '1') {
    const r = await new Promise((resolve, reject) => {
      const req = request(
        'http://127.0.0.1:53966/v1/chat/completions',
        { method: 'POST', signal, headers: { 'Content-Type': 'application/json' } },
        resolve
      )
      req.on('error', reject)
      req.end(
        JSON.stringify({ messages, model: guideModel, stream: false, max_tokens: 136, temperature: 0.22 })
      )
    })
    if (r.statusCode !== 200) {
      r.resume()
      throw Error('Private Hub session unavailable')
    }
    let response = ''
    for await (const chunk of r.setEncoding('utf8')) {
      response += chunk
      if (response.length > 65536) throw Error('Invalid response size')
    }
    const data = JSON.parse(response)
    if (data.route?.mode !== 'pool') throw Error('Expected a Hub session')
    return validateReply(data)
  }
  if (
    model !== guideModel ||
    process.env.AVATAR_POOL_SOCKET ||
    !process.env.AVATAR_KEY_FILE ||
    process.env.AVATAR_HUB !== 'https://hub-beta-max-aa.ci0.pw'
  )
    throw Error('Set a private beta-max Hub and key file')
  let meta,
    done = false,
    content = ''
  for await (const item of pool({ messages, session }, signal)) {
    if (!meta && item.meta) {
      meta = item.meta
      // 'local' means this specific Hub. The URL above is pinned before reading a credential.
      if (meta.served === 'hub-beta-max-aa') meta.served = 'beta-max'
      verifyRoute(meta, 'beta-max')
      continue
    }
    if (
      !meta ||
      done ||
      item.error ||
      (item.model !== guideModel && item.model !== meta.requested) ||
      item.done_reason === 'length'
    )
      throw Error('Invalid Hub stream')
    content += item.message?.content || ''
    done = !!item.done
  }
  return validateReply({
    model,
    route: { ...meta, done, request_id: meta?.id, model: meta?.reported },
    choices: [{ finish_reason: 'stop', message: { content } }]
  })
}

export function makeGuide(rooms, ask = inference, clock = Date.now) {
  const conversations = new Map()
  return async function turn({ room, session, question }, signal) {
    const exhibit = rooms.find((r) => r.id === room)
    if (
      !exhibit ||
      typeof session !== 'string' ||
      !/^[-a-zA-Z0-9_:./]{1,128}$/.test(session) ||
      typeof question !== 'string' ||
      !question.trim() ||
      question.length > 500
    )
      throw RangeError('Invalid museum request')
    const urgent = urgentReply(question)
    if (urgent)
      return { answer: urgent.response, live: false, served: 'local-safety', model: '', inferenceMs: 0 }
    const start = clock()
    for (const [key, c] of conversations)
      if (!c.busy && start - c.at > 15 * 60 * 1000) conversations.delete(key)
    const key = room + '|' + session
    if (!conversations.has(key)) {
      if (conversations.size >= 64) throw Error('Too many visitors')
      conversations.set(key, { messages: [], at: start, id: randomUUID() })
    }
    const state = conversations.get(key)
    if (state.busy) throw Error('A turn is already in progress')
    state.busy = true
    try {
      const user = { role: 'user', content: question.trim() }
      const out = await ask(
        [{ role: 'system', content: instruction(exhibit) }, ...state.messages, user],
        state.id,
        signal
      )
      signal.throwIfAborted()
      state.messages = [...state.messages, user, { role: 'assistant', content: out.answer }].slice(-8)
      state.at = clock()
      return { ...out, inferenceMs: state.at - start }
    } finally {
      state.busy = false
    }
  }
}

/** The existing Kokoro worker emits 24 kHz mono PCM and IPA times in seconds. */
export function spoken({ pcm, rate, ipa }) {
  const data = Buffer.from(pcm, 'base64')
  if (!data.length || data.length % 2 || rate !== 24000 || !ipa?.length)
    throw Error('Missing audio or timing')
  const wav = Buffer.alloc(44)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(data.length + 36, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(data.length, 40)
  const end = (data.length * 500) / rate
  const timings = timingsOf(
    { lead: ipa[0][0] * 40, words: [['', ipa.map(([, sound, duration]) => [sound, duration * 40])]] },
    { end }
  )
  return { audio: Buffer.concat([wav, data]).toString('base64'), contentType: 'audio/wav', timings }
}
