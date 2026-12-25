/** A number that somebody in trouble can call, and perhaps text. */
export interface Helpline {
  places: string
  call: string
  text?: string
}

/**
 * They answer day and night. Checked on 24 December 2026 against the pages of the services: 988lifeline.org, 988.ca,
 * samaritans.org, lifeline.org.au and mentalhealth.org.nz. Everybody sees them all. A country guessed from the language
 * or the clock could be the wrong one.
 */
export const CRISIS_LINES: readonly Helpline[] = [
  { places: 'United States, Canada', call: '988', text: '988' },
  { places: 'United Kingdom, Ireland', call: '116 123' },
  { places: 'Australia', call: '13 11 14', text: '0477 13 11 14' },
  { places: 'New Zealand', call: '1737', text: '1737' }
]

/** Has the crisis lines of other countries. */
export const OTHER_LINES_URL = 'https://findahelpline.com'

/** What SafetySheet says, in more words and for everybody (apps/web/public/safety/index.html). */
export const SAFETY_PAGE_URL = 'https://avatar.ci.computer/safety/'

export const EMERGENCY_NUMBERS: readonly Helpline[] = [
  { places: 'United States, Canada', call: '911' },
  { places: 'United Kingdom, Ireland', call: '999' },
  { places: 'European Union', call: '112' },
  { places: 'Australia', call: '000' },
  { places: 'New Zealand', call: '111' }
]
