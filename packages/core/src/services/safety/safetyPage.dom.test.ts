import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { AI_NOTICE } from './aiNotice'
import { CRISIS_LINES, EMERGENCY_NUMBERS, OTHER_LINES_URL } from './crisisLines'

const root = join(__dirname, '../../../../..')
const publicFile = (name: string) => readFileSync(join(root, 'apps/web/public', name), 'utf8')
const page = new DOMParser().parseFromString(publicFile('safety/index.html'), 'text/html')
const said = (page.querySelector('main')?.textContent ?? '').replace(/\s+/g, ' ')

const listed = (heading: string) =>
  [...page.querySelectorAll(`ul[aria-labelledby="${heading}"] li`)].map((row) => {
    const number = (scheme: string) => {
      const link = row.querySelector(`a[href^="${scheme}:"]`)
      if (!link) return undefined
      const words = (link.textContent ?? '').replace(/^(?:Call|Text) /, '')
      expect(link.getAttribute('href')).toBe(`${scheme}:${words.replace(/\s/g, '')}`)
      return words
    }
    const call = number('tel')
    const text = number('sms')
    return { places: row.querySelector('span')?.textContent, ...(call && { call }), ...(text && { text }) }
  })

/** opencompanion.org/safety/ is a file of its own, so that anybody can read it without the app. */
describe('the page about safety on the web', () => {
  it('has the numbers that the app shows', () => {
    expect(listed('crisis')).toEqual([...CRISIS_LINES, { places: 'Other countries' }])
    expect(listed('emergency')).toEqual(EMERGENCY_NUMBERS)
    expect(page.querySelector(`a[href="${OTHER_LINES_URL}"]`)).not.toBeNull()
  })

  it('says what the avatar is, as the card in the app does', () => {
    expect(said).toContain('Open Chat and select About this session')
    expect(said).toContain(`“${AI_NOTICE}”`)
    expect(said).toContain('AI companions may not be suitable for some people under 18.')
    expect(said).toContain('It understands English, and for suicide and self-harm Spanish too, and it misses many')
    expect(said).toContain('It cannot call anybody, and it tells nobody.')
    // There the card comes up, and the words are the model's (session.ts, talkService.ts).
    expect(said).toContain('In “Talk live” and “Live stories”, and when you talk on the Walk page, the AI model answers.')
    // JuneVoice.swift has the numbers on her panel instead.
    expect(said).toContain('June’s room on Apple Vision Pro has no such list.')
  })

  it('can be found', () => {
    const address = 'https://opencompanion.org/safety/'
    expect(page.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(address)
    expect(publicFile('sitemap.xml')).toContain(`<loc>${address}</loc>`)
    expect(publicFile('llms.txt')).toContain(`](${address})`)
  })
})
