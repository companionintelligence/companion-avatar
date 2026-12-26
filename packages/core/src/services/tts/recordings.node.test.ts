import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { ScheduledSpeechSource, selectSpeechSource } from '../face/speechSource'
import type { VisemeWeights } from '../visemes/visemeTable'
import { linesToRecord } from './linesToRecord'
import { recordingOf } from './recordings'
import { duetSources, rehearsals } from './duet'

/** `/assets/…` in the repository, from which every app is packed. */
const fileOf = (url: string) => fileURLToPath(new URL('../../../../..' + url, import.meta.url))

const cast = linesToRecord()

/** The shapes the avatars' faces have, under the names the lip-sync knows them by. */
const shapes = ['sil', 'PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'I', 'O', 'U']

describe.each(cast)('what $character.name says', ({ character, lines }) => {
  it('is recorded, every sentence of it', () => {
    const missing = lines.filter((line) => {
      const recording = recordingOf(character.id, line)
      return !recording || !existsSync(fileOf(recording.url))
    })
    expect(missing, 'Run scripts/voices/record.mjs, which speaks only what is new.').toEqual([])
  })

  it('has words and mouth shapes that run forward and end inside the file', () => {
    for (const line of lines) {
      const recording = recordingOf(character.id, line)
      if (!recording) continue
      const { words, wtimes, wdurations, visemes, vtimes, vdurations } = recording.timings
      // 64 kilobits a second are eight bytes a millisecond.
      const length = readFileSync(fileOf(recording.url)).length / 8

      expect(words.join(' '), line).toBe(line.replace(/[.,!?:;]+(?= |$)/g, '').replace(/ — /g, ' '))
      expect([wtimes, wdurations].map((list) => list.length)).toEqual([words.length, words.length])
      expect([vtimes, vdurations].map((list) => list.length)).toEqual([visemes.length, visemes.length])
      expect(visemes.filter((shape) => !shapes.includes(shape))).toEqual([])
      // The mouth is told to rest before the first sound and after the last.
      expect([vtimes[0], visemes.at(-1)], line).toEqual([0, 'sil'])
      for (const [times, durations] of [
        [wtimes, wdurations],
        [vtimes, vdurations]
      ])
        times.forEach((time, i) => {
          expect(durations[i], line).toBeGreaterThan(0)
          expect(time + durations[i], line).toBeLessThanOrEqual(times[i + 1] ?? length)
        })
    }
  })
})

describe('a recording', () => {
  const say = 'Those reels hold magnetic tape.'

  it('alone moves the mouth, whatever is still to be heard of the line before', () => {
    const { timings } = recordingOf('june', say)!
    const source = new ScheduledSpeechSource()
    const loaded = source.update({ ...timings, revision: 1 })
    const moving = (seconds: number) =>
      selectSpeechSource({
        scheduled: { source, playbackSeconds: seconds, loaded },
        acoustic: { jawOpen: 0.8 } as VisemeWeights,
        isSpeaking: true
      }).kind
    const [first, last] = [timings.vtimes[1] / 1000, timings.vtimes.at(-1)! / 1000]
    expect([0, first / 2, first + 0.01, last - 0.01, last + 0.1].map(moving)).toEqual([
      'none',
      'none',
      'scheduled',
      'scheduled',
      'none'
    ])
  })

  it('is found by the words alone, however they reach the voice', () => {
    const recording = recordingOf('june', say)
    expect(recording?.url).toBe('/assets/environments/bay07/june-00.mp3')
    // The voice service takes out the marks nobody pronounces before it looks.
    expect(recordingOf('june', ` ${say}\n`)).toBe(recording)
    expect(recordingOf('june', `**${say}**`)).toBe(recording)
  })

  it('is never played for other words, or by somebody else', () => {
    expect(recordingOf('june', 'Those reels hold magnetic tapes.')).toBeUndefined()
    expect(recordingOf('theo', say)).toBeUndefined()
    expect(recordingOf('nobody', say)).toBeUndefined()
    expect(recordingOf(undefined, say)).toBeUndefined()
  })

  it('is somebody’s own voice, even for words that others say too', () => {
    const duet = new Set<string>(duetSources)
    const distinctVoices = (speakers: typeof cast, line: string) => {
      const urls = speakers.map(({ character }) => recordingOf(character.id, line)?.url)
      expect(urls).not.toContain(undefined)
      expect(new Set(urls).size).toBe(speakers.length)
    }
    distinctVoices(cast.filter(({ character }) => !duet.has(character.source)), 'Coming.')
    const pairings = cast.filter(({ character }) => duet.has(character.source))
    expect(pairings).toHaveLength(duet.size)
    for (const { lines } of rehearsals) for (const line of lines) distinctVoices(pairings, line)
  })
})
