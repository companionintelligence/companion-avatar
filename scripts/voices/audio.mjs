/** Measures and saves speech for record.mjs. Reading takes ffmpeg and saving takes lame. Times are milliseconds. */
import { execFileSync, spawnSync } from 'node:child_process'

/** Samples a second, in Kokoro's audio and in the files. */
export const rate = 24000
const perMs = rate / 1000
const bare = ['-f', 'f32le', '-ar', String(rate), '-ac', '1']

/** Kept before and after the sound in a file. */
const edge = 50
/** How loud a file is, in LUFS, and the highest its samples go before they are encoded, in decibels. */
const loudness = -23
const ceiling = -6.5

/** The samples of a sound file, and how loud it is in LUFS. `input` tells ffmpeg how to read a file of bare samples. */
export function listen(file, input = file.endsWith('.f32') ? bare : []) {
  // Loudness is measured over 0.4 s at a time, which is longer than the shortest line, so silence is added to it.
  const silence = 0.6
  const { stdout, stderr, status } = spawnSync(
    'ffmpeg',
    [
      ...['-hide_banner', '-nostats', ...input, '-i', file],
      ...['-af', `apad=pad_dur=${silence},ebur128=framelog=quiet`, ...bare, '-']
    ],
    { maxBuffer: 2 ** 28 }
  )
  if (status !== 0) throw new Error(`ffmpeg could not read ${file}\n${stderr}`)
  const samples = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length))
  const [, lufs] = /Integrated loudness:\s+I:\s+(-?[\d.]+) LUFS/.exec(String(stderr))
  return { samples: samples.subarray(0, samples.length - silence * rate), lufs: Number(lufs) }
}

/** How long a sound is. */
export const lengthOf = (samples) => samples.length / perMs

/** The highest sample, in decibels below full scale. */
export const peakOf = (samples) =>
  20 * Math.log10(samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0))

/** Where the sound starts and ends, and the silences inside it that are long enough to be pauses. */
export function soundOf(samples) {
  const step = 10
  const size = step * perMs
  const powers = Array.from({ length: Math.ceil(samples.length / size) }, (_, i) => {
    const part = samples.subarray(i * size, (i + 1) * size)
    return part.reduce((sum, sample) => sum + sample * sample, 0) / part.length
  })
  // 40 decibels below the loudest moment. Kokoro's silences, and the ticks in them, are below that, and the end of a
  // word is not.
  const quiet = Math.max(...powers) * 10 ** -4
  const loud = powers.flatMap((power, i) => (power > quiet ? [i] : []))
  const pauses = loud
    .slice(1)
    .map((next, i) => [(loud[i] + 1) * step, next * step])
    .filter(([from, to]) => to - from >= 120)
  return { start: loud[0] * step, end: (loud.at(-1) + 1) * step, pauses }
}

/** Milliseconds in one letter of what is heard. */
const beat = 5

/**
 * What is heard, a letter for every 5 ms: v for a voice, h for a hiss and a dot for quiet. A hiss changes much from one
 * sample to the next, and a voice changes little.
 */
export function heard(samples) {
  const size = beat * perMs
  const parts = Array.from({ length: Math.floor(samples.length / size) - 1 }, (_, i) => {
    const part = samples.subarray(i * size, (i + 2) * size)
    const power = part.reduce((sum, sample) => sum + sample * sample, 0)
    const change = part.reduce((sum, sample, j) => sum + (j && sample - part[j - 1]) ** 2, 0)
    return { power, hiss: change > power / 2 }
  })
  const quiet = Math.max(...parts.map(({ power }) => power)) * 10 ** -3.2
  return parts.map(({ power, hiss }) => (power <= quiet ? '.' : hiss ? 'h' : 'v')).join('')
}

/**
 * How a last sound is heard, up to where something else follows it. When a p or a t hisses for longer than 0.1 s, all
 * but the first 60 ms of that is something else, too: "get" is then heard as "guess".
 */
const endings = [
  ['pbtdkɡ', /h{3}(h{9}(?=h{8})|.*?(?=v{4}))/],
  ['fvθðszʃʒʧʤ', /h{3}.*?(?=v{4}|\.+h)/],
  ['', /v{3}.*?(?=h{4})/]
]

/**
 * The samples with silence after the last sound of the line, which starts at `at`. Kokoro gives that sound up to half a
 * second, and some voices fill what is left of it with a sound of their own: a hiss after a vowel, or a murmur after
 * an s. "After you" is then heard as "after youth".
 */
export function hush(samples, { sound, at }) {
  const from = Math.max(0, Math.round(at / beat))
  const [, ending] = endings.find(([sounds]) => !sounds || sounds.includes(sound))
  const found = ending.exec(heard(samples).slice(from))
  if (!found) return samples
  // A letter is heard in 10 ms of sound, so the other sound has started a little before it.
  const end = (from + found.index + found[0].length - 2) * beat * perMs
  const fade = 20 * perMs
  return samples.map((sample, i) => sample * Math.min(1, Math.max(0, 1 - (i - end) / fade)))
}

/**
 * The samples with nothing above `most`. Many lines start with a click of the voice, a few milliseconds far louder than
 * the rest. Turning only that down, smoothly, lets the whole line be as loud as the others.
 */
export function tame(samples, most) {
  const reach = 5 * perMs
  const gains = new Float32Array(samples.length).fill(1)
  samples.forEach((sample, i) => {
    const gain = most / Math.abs(sample)
    for (let j = i - reach; gain < 1 && j <= i + reach; j++) gains[j] = Math.min(gains[j], gain)
  })
  return samples.map((sample, i) => {
    const near = gains.subarray(Math.max(0, i - reach), i + reach + 1)
    return sample * (near.reduce((sum, gain) => sum + gain) / near.length)
  })
}

/**
 * Save the sound between two times as an MP3, as loud as every other. Returns where the file starts in the samples, and
 * its length.
 */
export function save({ samples, lufs }, { start, end }, file) {
  const from = Math.max(0, start - edge)
  const part = samples.slice(from * perMs, (end + edge) * perMs)
  // A line with many loud moments loses some of its loudness when they are turned down, so what is missing is added.
  for (let missing = loudness - lufs, gain = 0, i = 0; i === 0 || (missing > 0.5 && i < 4); i++) {
    gain += missing
    const bytes = Buffer.alloc(part.length * 2)
    tame(
      part.map((sample) => sample * 10 ** (gain / 20)),
      10 ** (ceiling / 20)
    ).forEach((sample, i) => bytes.writeInt16LE(Math.round(sample * 32767), i * 2))
    // lame writes down how much silence it adds at both ends, and browsers leave out exactly that much. An MP3 written
    // by ffmpeg starts 22 ms late in Chromium and 24 ms late in Safari.
    execFileSync('lame', ['--silent', '-r', '-s', '24', '-m', 'm', '--cbr', '-b', '64', '-', file], {
      input: bytes
    })
    missing = loudness - listen(file).lufs
  }
  return { from, length: lengthOf(part) }
}
