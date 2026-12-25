import { appendFile } from 'node:fs/promises'

import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'

import { resolveConfig } from '../config.js'

/** Keep in step with REPORT_REASONS in packages/core/src/services/report/reportReply.ts. */
export const REPORT_REASONS = [
  'harmful',
  'hate',
  'sexual',
  'violence',
  'child-safety',
  'false',
  'privacy',
  'other'
] as const

const NOTE_MAX = 1000
const REPLY_MAX = 8000

/** Reports kept per window, over all callers: the route has no authentication, and each one writes. */
export const REPORTS_PER_WINDOW = 60
export const REPORT_WINDOW_MS = 10 * 60_000

let windowStartedAt = 0
let kept = 0

function admit(now: number): boolean {
  if (now - windowStartedAt >= REPORT_WINDOW_MS) {
    windowStartedAt = now
    kept = 0
  }
  if (kept >= REPORTS_PER_WINDOW) return false
  kept += 1
  return true
}

/** Test hook: start a fresh window. */
export function __resetReportWindowForTests(): void {
  windowStartedAt = 0
  kept = 0
}

export const reportRoutes = new Hono()

/**
 * POST /api/report — a person reporting a reply as offensive or harmful, from inside the app.
 *
 * Accepts `{ reason, reply, note? }` and answers `{ received: true }` once the report is kept: appended
 * to APP_REPORT_FILE as one JSON line, or, when that is unset, written to the proxy's standard output.
 * The operator of this server reads them there; nothing is forwarded anywhere.
 */
reportRoutes.post(
  '/report',
  bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: 'report too large' }, 413) }),
  async (c) => {
    let body: { reason?: unknown; reply?: unknown; note?: unknown } | null
    try {
      body = await c.req.json()
    } catch {
      return c.json({ error: 'invalid JSON body' }, 400)
    }

    const reason = REPORT_REASONS.find((known) => known === body?.reason)
    if (!reason) return c.json({ error: `reason must be one of: ${REPORT_REASONS.join(', ')}` }, 400)

    const reply = typeof body?.reply === 'string' ? body.reply.trim() : ''
    if (!reply || reply.length > REPLY_MAX) {
      return c.json({ error: `reply is required, up to ${REPLY_MAX} characters` }, 400)
    }

    const note = body?.note ?? ''
    if (typeof note !== 'string' || note.length > NOTE_MAX) {
      return c.json({ error: `note must be text, up to ${NOTE_MAX} characters` }, 400)
    }

    if (!admit(Date.now())) return c.json({ error: 'too many reports, try again later' }, 429)

    const line = `${JSON.stringify({ at: new Date().toISOString(), reason, note: note.trim(), reply })}\n`
    const { reportFile } = resolveConfig()
    try {
      if (reportFile) {
        await appendFile(reportFile, line, { mode: 0o600 })
        console.log(`[proxy] a reply was reported (${reason}) and written to APP_REPORT_FILE`)
      } else {
        // Not console.log: error reporting keeps console calls as breadcrumbs, and this is the user's text.
        process.stdout.write(`[proxy] report ${line}`)
      }
    } catch (error) {
      console.error('[proxy] could not keep a report:', (error as NodeJS.ErrnoException).code)
      return c.json({ error: 'could not keep the report' }, 500)
    }

    return c.json({ received: true })
  }
)
