import { describe, expect, it } from 'vitest'

import { parseArgs, planRecord, zoneNameFor } from './cloudflare-domain.mjs'

describe('zoneNameFor', () => {
  it('derives the zone from a subdomain', () => {
    expect(zoneNameFor('avatar.ci.computer')).toBe('ci.computer')
  })

  it('handles a deeper subdomain', () => {
    expect(zoneNameFor('spatial-companion.living-room.ci.computer')).toBe('ci.computer')
  })

  it('returns the hostname itself at the zone apex', () => {
    expect(zoneNameFor('ci.computer')).toBe('ci.computer')
    expect(zoneNameFor('opencompanion.org')).toBe('opencompanion.org')
  })
})

describe('planRecord', () => {
  const name = 'opencompanion.org'
  const target = 'avatars-zbe.pages.dev'
  const mail = [
    { id: 'mx', type: 'MX', name, content: 'mail.example.com' },
    { id: 'spf', type: 'TXT', name, content: 'v=spf1 -all' }
  ]
  const cname = { id: 'cname', type: 'CNAME', name, content: target, proxied: true }

  it('creates the record when nothing holds the name', () => {
    expect(planRecord([], target)).toEqual({ action: 'create' })
    expect(planRecord(null, target)).toEqual({ action: 'create' })
  })

  it('leaves a record alone that is already right', () => {
    expect(planRecord([cname], target)).toEqual({ action: 'keep', record: cname })
  })

  it('repoints an address that leads elsewhere, or past the proxy', () => {
    const parked = { id: 'a', type: 'A', name, content: '192.0.2.1', proxied: true }
    const bare = { ...cname, proxied: false }
    expect(planRecord([parked], target)).toEqual({ action: 'update', record: parked })
    expect(planRecord([bare], target)).toEqual({ action: 'update', record: bare })
  })

  // The top of a zone holds its mail and verification records under the same name. Taking the first record of any
  // type for the address would have written the CNAME over one of them.
  it('never takes a mail or verification record for the address', () => {
    expect(planRecord(mail, target)).toEqual({ action: 'create' })
    expect(planRecord([...mail, cname], target)).toEqual({ action: 'keep', record: cname })
  })

  it('stops at several addresses instead of choosing which to lose', () => {
    const pair = ['192.0.2.1', '192.0.2.2'].map((content) => ({ id: content, type: 'A', name, content, proxied: true }))
    expect(() => planRecord([...mail, ...pair], target)).toThrow(/2 address records hold opencompanion\.org \(A 192\.0\.2\.1, A 192\.0\.2\.2\)/)
  })
})

describe('parseArgs', () => {
  const argv = (...rest) => ['node', 'cloudflare-domain.mjs', ...rest]

  it('reads space-separated flags', () => {
    expect(parseArgs(argv('--project', 'avatars', '--domain', 'avatar.ci.computer'))).toEqual({
      dryRun: false,
      project: 'avatars',
      domain: 'avatar.ci.computer'
    })
  })

  it('reads --flag=value form', () => {
    expect(parseArgs(argv('--project=avatars', '--domain=avatar.ci.computer'))).toEqual({
      dryRun: false,
      project: 'avatars',
      domain: 'avatar.ci.computer'
    })
  })

  it('recognises --dry-run', () => {
    expect(parseArgs(argv('--dry-run')).dryRun).toBe(true)
  })

  it('rejects an unknown argument rather than ignoring it', () => {
    // A silently dropped typo would mean provisioning the wrong hostname.
    expect(() => parseArgs(argv('--projekt', 'avatars'))).toThrow(/Unknown argument/)
  })
})
