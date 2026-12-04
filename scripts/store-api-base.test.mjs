import { describe, expect, it } from 'vitest'

import { allows, main, MOBILE_ORIGINS, normalizeApiBase } from './store-api-base.mjs'

describe('the proxy address of a store build', () => {
  it('accepts a public https address and drops a trailing slash', () => {
    expect(normalizeApiBase('https://api.example.com/')).toBe('https://api.example.com')
    expect(normalizeApiBase('https://example.com/avatar')).toBe('https://example.com/avatar')
  })

  it.each([
    'http://api.example.com',
    'https://localhost:8787',
    'https://127.0.0.1',
    'https://[::1]',
    'https://server',
    'https://box.local',
    'https://node.tail1234.ts.net',
    'https://user:secret@api.example.com',
    'https://api.example.com/?key=1',
    '/api'
  ])('refuses %s', (value) => {
    expect(() => normalizeApiBase(value)).toThrow()
  })

  it('takes only a preflight that names the shell, or every origin', () => {
    expect(allows(204, 'capacitor://localhost', 'capacitor://localhost')).toBe(true)
    expect(allows(200, '*', 'https://localhost')).toBe(true)
    expect(allows(204, null, 'capacitor://localhost')).toBe(false)
    expect(allows(403, 'capacitor://localhost', 'capacitor://localhost')).toBe(false)
  })

  it('asks the proxy for both mobile shells and fails when iOS is refused', async () => {
    const seen = []
    const fetchImpl = async (url, init) => {
      seen.push([url, init.method, init.headers.Origin])
      const allowed = init.headers.Origin === 'https://localhost' ? init.headers.Origin : null
      return { status: 204, headers: { get: () => allowed } }
    }
    const log = []
    expect(await main('https://api.example.com', fetchImpl, (line) => log.push(line))).toBe(1)
    expect(seen).toEqual(MOBILE_ORIGINS.map((origin) => ['https://api.example.com/api/chat', 'OPTIONS', origin]))
    expect(log.join('\n')).toContain('APP_ALLOWED_ORIGINS')
  })

  it('says when the address cannot be used or the proxy does not answer', async () => {
    const down = async () => {
      throw new TypeError('fetch failed')
    }
    expect(await main('http://api.example.com', down, () => {})).toBe(2)
    expect(await main('https://api.example.com', down, () => {})).toBe(2)
  })
})
