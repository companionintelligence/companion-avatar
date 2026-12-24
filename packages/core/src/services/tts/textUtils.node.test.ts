import { describe, expect, it } from 'vitest'

import { cleanText, fixDollars } from './textUtils'

describe('fixDollars', () => {
  it('spells out a whole-dollar amount', () => {
    expect(fixDollars('It costs $5.')).toBe('It costs five dollars.')
  })

  it('spells out dollars and cents', () => {
    expect(fixDollars('$1.50')).toBe('one dollars and fifty cents')
  })

  it('handles thousands with a hyphenated tens word', () => {
    expect(fixDollars('$1234.56')).toBe(
      'one thousand two hundred and thirty-four dollars and fifty-six cents'
    )
  })

  it('leaves non-currency text untouched', () => {
    expect(fixDollars('no money here')).toBe('no money here')
  })
})

describe('cleanText', () => {
  it('strips markdown/markup punctuation', () => {
    expect(cleanText('- **bold** <tag> # one')).toBe(' bold tag  one')
  })

  it('says what a per cent sign and a hyphen inside a word stand for', () => {
    expect(cleanText('About 40% of all, 50%-off')).toBe('About 40 percent of all, 50 percent-off')
    expect(cleanText('A CP-500 - from 1982')).toBe('A CP-500  from 1982')
    expect(cleanText('$34')).toBe('thirty-four dollars')
  })

  it('leaves emoji to the eye', () => {
    expect(cleanText('Lovely.😊❤️👍🏽👩‍🍳🇬🇧✨')).toBe('Lovely.')
    expect(cleanText('1️⃣ egg, 2 cups © 1982')).toBe('1 egg, 2 cups © 1982')
  })
})
