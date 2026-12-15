import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { juneRecording, tourReply } from './bay07'

describe('June in Bay 07', () => {
  it('ships each spoken line and never substitutes a recording for a partial match', () => {
    const recordings = new Set<string>()
    for (const prompt of ['tape', 'screen', 'sound', 'hello', 'unknown']) {
      for (const line of tourReply(prompt).match(/[^.!?]+[.!?]+/g) ?? []) {
        const file = juneRecording(line)
        expect(file).toMatch(/^\/assets\/environments\/bay07\/june-\d\d\.mp3$/)
        expect(readFileSync(new URL('../../../../../..' + file, import.meta.url)).length).toBeGreaterThan(5000)
        recordings.add(file!)
      }
    }
    expect(recordings.size).toBe(11)
    expect(juneRecording('Those reels hold magnetic tape. And more.')).toBeUndefined()
  })
})
