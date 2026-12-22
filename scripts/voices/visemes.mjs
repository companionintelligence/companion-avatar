/**
 * Mouth shapes from the sounds Kokoro speaks.
 *
 * It writes sounds in the International Phonetic Alphabet, with a capital for each diphthong: A as in day, I as in
 * eye, W as in now, Y as in boy, O as in go, and Q for a British go. The shapes are the fifteen the avatars' faces
 * have, under the names HeadTTS uses.
 */
const shapes = {
  PP: 'pbm',
  FF: 'fv',
  TH: 'θð',
  DD: 'tdɾT',
  kk: 'kɡŋ',
  CH: 'ʃʒʧʤ',
  SS: 'sz',
  nn: 'nl',
  RR: 'ɹ',
  aa: 'ɑaæʌɐ',
  E: 'ɛəɜᵊ',
  I: 'ɪiᵻj',
  O: 'ɔɒ',
  U: 'uʊw'
}
/** A diphthong glides from one shape to another. */
const glides = { A: ['E', 'I'], I: ['aa', 'I'], W: ['aa', 'U'], Y: ['O', 'I'], O: ['O', 'U'], Q: ['O', 'U'] }
const shapesOf = new Map([
  ...Object.entries(shapes).flatMap(([shape, sounds]) => [...sounds].map((sound) => [sound, [shape]])),
  ...Object.entries(glides)
])
/** The share of a diphthong spent on its first shape. */
const opening = 0.6

/** Milliseconds in one of Kokoro's frames. */
const frame = 25
/**
 * How far its sound runs ahead of its frames, milliseconds. Measured on this app's own lines: hisses, vowels and the
 * silence before a stop all fit the sound best when they are moved 50 to 75 ms forward.
 */
const early = 60

/** The last sound of a line, and when it starts in Kokoro's own audio. */
export function lastSound({ lead, words }) {
  let at = lead * frame - early
  let last
  for (const [sound, frames] of words.flatMap(([, sounds]) => sounds)) {
    if (shapesOf.has(sound)) last = { sound, at }
    at += frames * frame
  }
  return last
}

/** A word without the punctuation around it. */
const bare = (word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')

/**
 * When the words and mouth shapes of a line fall, in milliseconds from the start of its file.
 *
 * `spoken` is what speak.py says of the line, and `place` takes a time in Kokoro's own audio to the time of the same
 * sound in the file. The rest was measured in the file: where the sound stops, where the file does, and the silences
 * inside it.
 */
export function timingsOf(
  { lead, words },
  { place = (time) => time, end = Infinity, length = end, pauses = [] } = {}
) {
  const timings = { words: [], wtimes: [], wdurations: [], visemes: [], vtimes: [], vdurations: [] }
  const within = (time) => Math.round(Math.min(end, Math.max(0, time)))
  // Each shape is held until the next one starts, so only the starts are kept.
  const starts = []
  let at = lead * frame - early
  for (const [word, sounds] of words) {
    let from, to, waiting
    for (const [sound, frames] of sounds) {
      const next = at + frames * frame
      const made = shapesOf.get(sound)
      if (made) {
        // A stress mark or an h has no shape of its own: the mouth is already making the vowel after it.
        const begin = waiting ?? at
        waiting = undefined
        starts.push([place(begin), made[0]])
        if (made[1]) starts.push([place(begin + (next - begin) * opening), made[1]])
      } else if (/[ˈˌh]/.test(sound)) waiting ??= at
      if (made || /[ˈˌhː]/.test(sound)) {
        from ??= at
        to = next
      }
      at = next
    }
    const name = bare(word)
    if (!name || from === undefined) continue
    const [start, stop] = [place(from), place(to)]
    const pause = pauses.find(([silent]) => silent > start && silent < stop)
    timings.words.push(name)
    timings.wtimes.push(within(start))
    timings.wdurations.push(within(pause ? pause[0] : stop) - within(start))
  }

  // The silence at both ends is a shape too. A face that is told nothing goes by the loudness, and moves its lips to
  // the echo of what was said before.
  const held = [[0, 'sil'], ...pauses.reduce(rest, starts), [end, 'sil']]
  held.forEach(([time, shape], i) => {
    const [start, stop] = [within(time), i + 1 < held.length ? within(held[i + 1][0]) : Math.floor(length)]
    if (stop <= start) return
    if (shape === timings.visemes.at(-1)) {
      timings.vdurations[timings.vdurations.length - 1] = stop - timings.vtimes.at(-1)
      return
    }
    timings.visemes.push(shape)
    timings.vtimes.push(start)
    timings.vdurations.push(stop - start)
  })
  return timings
}

/**
 * The shapes with the mouth at rest through one silence. What was said before it stops where the silence starts, and a
 * shape that starts in its second half belongs to the next word, which the mouth is getting ready for.
 */
function rest(starts, [from, to]) {
  const before = starts.filter(([time]) => time < from)
  const after = starts.filter(([time]) => time >= (from + to) / 2)
  return before.length && after.length ? [...before, [from, 'sil'], ...after] : starts
}
