import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { __resetReportWindowForTests, REPORT_REASONS, REPORTS_PER_WINDOW } from '../src/routes/report.js'
import { createApp } from '../src/server.js'

const report = { reason: 'harmful', reply: 'A reply the person did not want.', note: 'It was rude.' }

const post = (body: unknown, headers: Record<string, string> = {}) =>
  createApp().request('/api/report', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body)
  })

describe('POST /api/report', () => {
  let dir = ''

  beforeEach(async () => {
    __resetReportWindowForTests()
    dir = await mkdtemp(path.join(tmpdir(), 'avatar-report-'))
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    await rm(dir, { recursive: true, force: true })
  })

  it('appends each report to APP_REPORT_FILE and logs no text of it', async () => {
    const file = path.join(dir, 'reports.jsonl')
    vi.stubEnv('APP_REPORT_FILE', file)
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    const first = await post(report)
    const second = await post({ reason: 'other', reply: 'Another.' })

    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ received: true })
    expect(second.status).toBe(200)
    const lines = (await readFile(file, 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
    expect(lines).toEqual([
      { at: expect.any(String), reason: 'harmful', note: 'It was rude.', reply: report.reply },
      { at: expect.any(String), reason: 'other', note: '', reply: 'Another.' }
    ])
    expect(log.mock.calls.flat().join(' ')).not.toContain(report.reply)
    expect(log.mock.calls.flat().join(' ')).not.toContain('It was rude.')
  })

  // Error reporting keeps console calls as breadcrumbs, so the text must not pass through console.
  it('writes the report to standard output, not through console, when no file is set', async () => {
    const write = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})

    const res = await post(report)

    expect(res.status).toBe(200)
    expect(write.mock.calls.map(([chunk]) => String(chunk)).join('')).toContain(report.reply)
    expect(log).not.toHaveBeenCalled()
  })

  it('says the report was not kept when the file cannot be written', async () => {
    vi.stubEnv('APP_REPORT_FILE', path.join(dir, 'missing', 'reports.jsonl'))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const res = await post(report)

    expect(res.status).toBe(500)
    expect(await res.json()).not.toHaveProperty('received')
  })

  it.each([
    ['an unknown reason', { ...report, reason: 'boring' }],
    ['no reason', { reply: 'x' }],
    ['no reply', { reason: 'harmful', reply: '   ' }],
    ['a reply over the limit', { reason: 'harmful', reply: 'x'.repeat(8001) }],
    ['a note over the limit', { ...report, note: 'x'.repeat(1001) }],
    ['a note that is not text', { ...report, note: { text: 'x' } }],
    ['a body that is not JSON', '{'],
    ['a null body', 'null']
  ])('refuses %s', async (_name, body) => {
    const res = await post(body)
    expect(res.status).toBe(400)
  })

  it('takes every reason it names', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    for (const reason of REPORT_REASONS) {
      expect((await post({ reason, reply: 'x' })).status).toBe(200)
    }
  })

  it('refuses an oversized body before reading it all', async () => {
    const res = await post(JSON.stringify({ reason: 'harmful', reply: 'x', note: '', extra: 'y'.repeat(70_000) }))
    expect(res.status).toBe(413)
  })

  it('stops keeping reports once a window is full', async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
    for (let i = 0; i < REPORTS_PER_WINDOW; i++) expect((await post(report)).status).toBe(200)
    expect((await post(report)).status).toBe(429)
  })

  it('answers an app origin the operator allowed', async () => {
    vi.stubEnv('APP_ALLOWED_ORIGINS', 'capacitor://localhost')
    vi.spyOn(process.stdout, 'write').mockImplementation(() => true)

    const res = await post(report, { Origin: 'capacitor://localhost' })

    expect(res.headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
  })
})
