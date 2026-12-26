#!/usr/bin/env node
/**
 * Records what the hosts say in their own scenes, in their own voices, with the mouth shapes of every line.
 *
 *   node scripts/voices/record.mjs --python <python> [--voices <folder>] [--again]
 *   node scripts/voices/record.mjs --check
 *
 * Run it after any change to what a host can say (`services/tts/linesToRecord.ts` lists it). Only new and changed lines
 * are spoken, files nobody says any more are deleted, and a second run changes nothing. If it is stopped half-way, the
 * next run keeps the hosts that were finished. After a change to these scripts, `--again` speaks every line once more.
 * `--check` speaks nothing: it measures every file, and fails when one is missing or wrong.
 *
 * It takes ffmpeg, lame, and a Python with kokoro 0.9.4 and Kokoro-82M in its cache. `--voices` is a folder with the
 * .pt files of the voices, for those that are not in the cache.
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { heard, hush, lengthOf, listen, peakOf, save, soundOf } from './audio.mjs'
import { lastSound, timingsOf } from './visemes.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const tables = join(root, 'packages/core/src/services/tts/recorded')
const media = join(root, 'assets/voices')

/**
 * How to write a sentence for Kokoro, where some voices say a word of it wrong. “Lead” has a stress mark in the
 * dictionary, and is heard as “laid” or “lied” with it.
 */
const spelled = { 'Lead the way.': '[Lead](/liːd/) the way.' }

/** What to record, from the app's own source, so that the list cannot fall behind it. */
async function castLines() {
  const { createServer } = await import(
    pathToFileURL(createRequire(join(root, 'apps/web/package.json')).resolve('vite'))
  )
  const server = await createServer({
    root,
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null, ws: false }
  })
  try {
    const load = (file) => server.ssrLoadModule('/packages/core/src/services/' + file)
    const { linesToRecord } = await load('tts/linesToRecord.ts')
    const { juneRecording } = await load('llm/config/bay07.ts')
    return linesToRecord().map(({ character: { id, voice }, lines }) => ({
      id,
      lines: lines.map((say) => {
        const text = spelled[say] ?? say
        const name = createHash('sha256').update(`${voice.kokoro}\n${text}`).digest('hex').slice(0, 8)
        // June's first lines are released recordings. They get mouth shapes, and are never written again.
        const released = id === 'june' ? juneRecording(say) : undefined
        // The renderer prefix belongs to the character ID. Release folders use the speaker's name.
        const speaker = id.replace(/^neural-/, '')
        const url = released ?? `/assets/voices/${speaker}/${name}.mp3`
        return { say, text, url, voice: voice.kokoro, released }
      })
    }))
  } finally {
    await server.close()
  }
}

const fileOf = (url) => join(root, url)
const tableOf = (id) => join(tables, id + '.json')
const readTable = (id) => (existsSync(tableOf(id)) ? JSON.parse(readFileSync(tableOf(id), 'utf8')) : [])
/** One sentence a line, so that a changed sentence is one changed line. A running app reloads when a table is written. */
function writeTable(id, lines) {
  const text = `[\n${lines.map((line) => '  ' + JSON.stringify(line)).join(',\n')}\n]\n`
  if (!existsSync(tableOf(id)) || readFileSync(tableOf(id), 'utf8') !== text) writeFileSync(tableOf(id), text)
}

/** Have Kokoro speak the jobs, and call `done` with each one and what was said of it as soon as it is there. */
async function speak(jobs, { python, voices }, done) {
  const folder = mkdtempSync(join(tmpdir(), 'voices-'))
  const out = (i) => join(folder, i + '.f32')
  const speaker = fileURLToPath(new URL('speak.py', import.meta.url))
  const child = spawn(python, ['-B', '-W', 'ignore', speaker, ...(voices ? [voices] : [])], {
    stdio: ['pipe', 'pipe', 'inherit']
  })
  try {
    const finished = new Promise((resolve, reject) => {
      child.on('error', reject)
      child.on('close', (code) => (code ? reject(new Error(`speak.py stopped with ${code}`)) : resolve()))
    })
    child.stdin.end(JSON.stringify(jobs.map(({ text, voice }, i) => ({ words: text, voice, out: out(i) }))))
    let i = 0
    for await (const line of createInterface(child.stdout)) {
      done(jobs[i], JSON.parse(line), out(i))
      rmSync(out(i++))
    }
    await finished
  } finally {
    child.kill()
    rmSync(folder, { recursive: true, force: true })
  }
}

/** Save one spoken line, and work out its times. */
function keep({ say, url, released }, spoken, samples) {
  const fresh = listen(samples)
  // The released files end as they were made, and are compared with a line that does too.
  if (!released) fresh.samples = hush(fresh.samples, lastSound(spoken))
  const sound = soundOf(fresh.samples)
  if (released) {
    // The same voice made these files, a few hundredths of a second longer or shorter. What was measured in the new
    // sound is stretched evenly over the released one.
    const file = listen(fileOf(url)).samples
    const old = soundOf(file)
    const stretch = (old.end - old.start) / (sound.end - sound.start)
    if (Math.abs(stretch - 1) > 0.05) throw new Error(`${url} is not this voice saying “${say}”`)
    const place = (time) => old.start + (time - sound.start) * stretch
    return {
      say,
      url,
      ...timingsOf(spoken, { place, end: old.end, length: lengthOf(file), pauses: old.pauses })
    }
  }
  mkdirSync(dirname(fileOf(url)), { recursive: true })
  const { from, length } = save(fresh, sound, fileOf(url))
  const place = (time) => time - from
  const pauses = sound.pauses.map((pause) => pause.map(place))
  return { say, url, ...timingsOf(spoken, { place, end: place(sound.end), length, pauses }) }
}

/** What is wrong with one recorded line. */
function faults({ say, url, visemes, vtimes, vdurations }, released) {
  if (!existsSync(fileOf(url))) return ['the file is missing']
  const { samples, lufs } = listen(fileOf(url))
  const length = lengthOf(samples)
  const { start, end } = soundOf(samples)
  const peak = peakOf(samples)
  // How many letters are said in a second. A single word takes its time.
  const pace = say.replace(/[^\p{L}]/gu, '').length / ((end - start) / 1000)
  const last = visemes.length - 1
  const ends = (shapes, sound) =>
    shapes.includes(visemes[last - 1]) && new RegExp(sound + '{8}\\.*$').test(heard(samples))
  const found = [
    peak > -5 && `its peak is ${peak.toFixed(1)} dBFS`,
    (pace < 5 || pace > 24) && `${pace.toFixed(1)} letters a second is not how anybody speaks`,
    vtimes.some((time, i) => i > 0 && time < vtimes[i - 1] + vdurations[i - 1]) &&
      'its mouth shapes run backwards',
    vtimes[last] + vdurations[last] > length && 'its mouth shapes run past its end',
    ends(['aa', 'E', 'I', 'O', 'U', 'RR'], 'h') && 'a hiss follows its last word',
    ends(['SS', 'CH'], 'v') && 'a murmur follows its last word'
  ]
  // The released files keep the longer silences they came with.
  if (!released)
    found.push(
      Math.abs(lufs + 23) > 1.5 && `it is ${lufs} LUFS loud`,
      (start > 80 || length - end > 80) &&
        `there are ${start} and ${Math.round(length - end)} ms of silence around it`
    )
  return found.filter(Boolean)
}

const { python, voices, again, check } = parseArgs({
  options: {
    python: { type: 'string', default: 'python3' },
    voices: { type: 'string' },
    again: { type: 'boolean' },
    check: { type: 'boolean' }
  }
}).values
const cast = await castLines()

if (check) {
  let wrong = 0
  for (const { id, lines } of cast) {
    const table = new Map(readTable(id).map((line) => [line.say, line]))
    for (const { say, url, released } of lines) {
      const line = table.get(say)
      const found = line?.url === url ? faults(line, released) : ['it is not recorded']
      wrong += found.length > 0
      if (found.length) console.log(`${id}: “${say}” ${found.join(', ')}`)
    }
    console.log(`${id}: ${lines.length} lines checked`)
  }
  process.exit(wrong ? 1 : 0)
}

mkdirSync(tables, { recursive: true })
const jobs = []
for (const part of cast) {
  const table = new Map(readTable(part.id).map((line) => [line.say, line]))
  part.done = part.lines.map((line) => {
    const known = table.get(line.say)
    if (!again && known?.url === line.url && existsSync(fileOf(line.url))) return known
    jobs.push({ ...line, part, at: jobs.length })
    return undefined
  })
}
if (jobs.length) {
  console.log(`${jobs.length} lines to speak`)
  await speak(jobs, { python, voices }, (job, spoken, samples) => {
    const { id, lines, done } = job.part
    done[lines.findIndex(({ say }) => say === job.say)] = keep(job, spoken, samples)
    if (!done.includes(undefined)) writeTable(id, done)
    const sounds = spoken.words.map(([, each]) => each.map(([sound]) => sound).join('')).join('')
    console.log(`${job.at + 1} ${id}: ${job.say}\n    ${sounds}`)
    if (spoken.guessed.length)
      console.log(`    Not in the dictionary, so listen to: ${spoken.guessed.join(', ')}`)
  })
}

// Whatever nobody says any more goes, and so does everything of a host who has left.
const kept = new Set(cast.flatMap(({ lines }) => lines.map(({ url }) => url)))
for (const { id, done } of cast) writeTable(id, done)
for (const file of readdirSync(tables))
  if (!cast.some(({ id }) => id + '.json' === file)) rmSync(join(tables, file))
for (const file of existsSync(media) ? readdirSync(media, { recursive: true }) : [])
  if (file.endsWith('.mp3') && !kept.has('/assets/voices/' + file)) rmSync(join(media, file))
console.log(`${kept.size} recordings by ${cast.map(({ id }) => id).join(', ')}`)
