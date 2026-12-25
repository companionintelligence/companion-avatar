import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { describeIssuer, readIssuer } from './apple-signing-issuer.mjs'

const script = fileURLToPath(new URL('./apple-signing-issuer.mjs', import.meta.url))
let dir

/** A throwaway authority with the given subject, and a leaf it issued, made with openssl. */
function issue(name, authority) {
  const at = (file) => path.join(dir, `${name}-${file}`)
  const openssl = (...args) => execFileSync('openssl', args, { stdio: 'ignore' })
  openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', authority, '-keyout', at('ca.key'), '-out', at('ca.pem'))
  openssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=Developer ID Application: Test Holder (TEAM000000)', '-keyout', at('leaf.key'), '-out', at('leaf.csr'))
  openssl('x509', '-req', '-in', at('leaf.csr'), '-CA', at('ca.pem'), '-CAkey', at('ca.key'), '-set_serial', '1', '-days', '1', '-out', at('leaf.pem'))
  openssl('x509', '-in', at('leaf.pem'), '-outform', 'der', '-out', at('leaf.der'))
  return at('leaf.der')
}

describe('apple signing issuer', () => {
  let original
  let g2

  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'avatar-issuer-'))
    original = issue('original', '/CN=Developer ID Certification Authority/OU=Apple Certification Authority/O=Apple Inc./C=US')
    g2 = issue('g2', '/CN=Developer ID Certification Authority/OU=G2/O=Apple Inc./C=US')
  }, 60_000)

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('warns about a Developer ID certificate from the original authority', () => {
    const { lines, warning } = describeIssuer(readIssuer(readFileSync(original)))
    expect(lines[0]).toContain('OU=Apple Certification Authority')
    expect(warning).toContain('2027-02-01')
  })

  it('accepts one from the G2 authority', () => {
    const { lines, warning } = describeIssuer(readIssuer(readFileSync(g2)))
    expect(lines[0]).toContain('OU=G2')
    expect(warning).toBeNull()
  })

  it('says nothing about G2 for other certificates', () => {
    const fields = { CN: 'Apple Worldwide Developer Relations Certification Authority', OU: 'G3', O: 'Apple Inc.' }
    expect(describeIssuer({ fields, validTo: 'Jan 1 2030' }).warning).toBeNull()
  })

  it('never prints the subject, which names the account holder', () => {
    const run = spawnSync(process.execPath, [script, original], { encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'true' } })
    expect(run.status).toBe(0)
    expect(run.stdout).toContain('::warning::')
    expect(run.stdout + run.stderr).not.toContain('Test Holder')
    expect(run.stdout + run.stderr).not.toContain('TEAM000000')
  })

  it('exits 2 for a file that is not a certificate', () => {
    const junk = path.join(dir, 'junk')
    writeFileSync(junk, 'not a certificate')
    expect(spawnSync(process.execPath, [script, junk]).status).toBe(2)
  })
})
