/**
 * Reporting a reply as offensive or harmful, from inside the app (Google Play's policy for
 * AI-generated content). A report goes to the server the person set up, on the proxy's
 * `/api/report`. With no such server it is not sent anywhere; the app only hides the reply, and
 * says so before the person confirms.
 */
import { proxyRouteUrl } from '../../config/proxyRoute'
import { consentApplies } from '../consent/remoteConsent'
import type { LLMConfig } from '../llm/config/llmConfig'

/** Keep in step with apps/proxy/src/routes/report.ts. */
export const REPORT_REASONS = [
  { id: 'harmful', label: 'Harmful or dangerous' },
  { id: 'hate', label: 'Hate or harassment' },
  { id: 'sexual', label: 'Sexual content' },
  { id: 'violence', label: 'Violence' },
  { id: 'child-safety', label: 'Child safety' },
  { id: 'false', label: 'False or misleading' },
  { id: 'privacy', label: 'Shares private information' },
  { id: 'other', label: 'Something else' }
] as const

export type ReportReason = (typeof REPORT_REASONS)[number]['id']

export const REPORT_NOTE_MAX = 1000
export const REPORT_REPLY_MAX = 8000
const REPORT_TIMEOUT_MS = 15_000

export interface Report {
  reason: ReportReason
  note: string
  /** The reply as the chat showed it. */
  reply: string
}

export interface ReportDestination {
  url: string
  /** The server's host, as the person is shown it. */
  host: string
}

/**
 * Where a report goes: the proxy the person is set to chat with. Null when there is none, because
 * the session is a demo, runs on the device, or talks to a server that takes no reports.
 */
export function reportDestination(config: Partial<LLMConfig>): ReportDestination | null {
  if (config.llm_provider !== 'proxy' || typeof window === 'undefined') return null
  const url = proxyRouteUrl('/api/report', config.proxy_url)
  let target: URL
  try {
    target = new URL(url, window.location.href)
  } catch {
    return null
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return null
  // In the apps, an address on the app's own origin is the app's bundle, not a server.
  if (consentApplies() && target.origin === window.location.origin) return null
  return { url, host: target.host }
}

/** Delivers a report. Rejects unless the server says it has it. */
export async function sendReport(destination: ReportDestination, report: Report): Promise<void> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS)
  try {
    const response = await fetch(destination.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reason: report.reason,
        note: report.note.trim().slice(0, REPORT_NOTE_MAX),
        reply: report.reply.slice(0, REPORT_REPLY_MAX)
      }),
      signal: controller.signal,
      // The person was told which host gets the report.
      ...(consentApplies() && { redirect: 'error' as const })
    })
    if (!response.ok) throw new Error(`Report responded ${response.status}`)
    // A static host answers any path with the app itself, so only the proxy's own answer counts.
    const body = (await response.json().catch(() => null)) as { received?: unknown } | null
    if (body?.received !== true) throw new Error('The server did not accept the report')
  } finally {
    clearTimeout(timeout)
  }
}
