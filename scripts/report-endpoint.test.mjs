import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { checkReportEndpoint } from './report-endpoint.mjs'

// A release build must not ship without a usable report address. These tests keep the vite build (XR_ENV=avp) and
// the build:avp and build:avp:store commands to that.
const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), 'report-endpoint.mjs')
const runCli = (REPORT_ENDPOINT) =>
  spawnSync(process.execPath, [cli], { env: { ...process.env, REPORT_ENDPOINT }, encoding: 'utf8' })

describe('checkReportEndpoint', () => {
  it('lets a development build leave the key empty', () => {
    expect(checkReportEndpoint(undefined)).toBe('')
    expect(checkReportEndpoint('   ')).toBe('')
  })

  it('refuses a release build without one', () => {
    expect(() => checkReportEndpoint('', { release: true })).toThrow('REPORT_ENDPOINT is empty')
  })

  it('returns a release build’s https address, trimmed', () => {
    expect(checkReportEndpoint(' https://reports.example/api/report ', { release: true })).toBe(
      'https://reports.example/api/report'
    )
  })

  it('accepts http in a development build, and refuses it in a release build', () => {
    expect(checkReportEndpoint('http://192.168.1.20:8787/api/report')).toBe('http://192.168.1.20:8787/api/report')
    expect(() => checkReportEndpoint('http://reports.example/api/report', { release: true })).toThrow(
      'must start with https://'
    )
  })

  it('refuses a value that is not a web address, and does not repeat it', () => {
    const value = 'reports.example/api/report?key=secret-value'
    expect(() => checkReportEndpoint(value)).toThrow('not a web address')
    try {
      checkReportEndpoint(value)
    } catch (error) {
      expect(error.message).not.toContain('secret-value')
    }
  })

  it('refuses an address that is neither http nor https', () => {
    expect(() => checkReportEndpoint('ftp://reports.example/api/report')).toThrow('must start with https://')
  })
})

describe('the release command', () => {
  it('fails, with the reason, when the key is empty', () => {
    const result = runCli('')
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('REPORT_ENDPOINT is empty')
  })

  it('passes when the key is an https address', () => {
    expect(runCli('https://reports.example/api/report').status).toBe(0)
  })
})
