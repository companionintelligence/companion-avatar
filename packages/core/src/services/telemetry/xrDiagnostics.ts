import { version, build } from '../../../../../release/candidate.json'

type Channel = 'web' | 'mobile' | 'desktop' | 'vision'

type Failure = 'runtime_error' | 'unhandled_rejection'

// Local consent is scoped to one app and project. It cannot override an operator veto.
export function createXRDiagnostics(dsn: string | undefined, gate: string | null, channel: Channel = 'web') {
  const match = dsn?.match(/^https:\/\/([a-f0-9]{32})@(o\d+\.ingest(?:\.(?:us|de))?\.sentry\.io)\/([1-9]\d*)$/)
  if (!match || match[0] !== dsn || (!gate && channel === 'web')) return null
  const [, key, host, project] = match
  const preference = 'avatar.xr.errors.v1.' + channel + '.' + host + '.' + project
  const endpoint = 'https://' + host + '/api/' + project + '/envelope/?sentry_version=7&sentry_key=' + key
  const pending = new Set<AbortController>()
  const attempted = new Set<Failure>()
  let limited = false
  let blocked = false

  function sharing(): boolean {
    try {
      return !blocked && localStorage.getItem(preference) === '1'
    } catch {
      return false
    }
  }

  function cancel() {
    for (const controller of pending) controller.abort()
    pending.clear()
  }

  function setSharing(enabled: boolean): boolean {
    if (!enabled) {
      blocked = true
      cancel()
    }
    try {
      localStorage.setItem(preference, enabled ? '1' : '0')
      if (localStorage.getItem(preference) !== (enabled ? '1' : '0')) return false
      blocked = false
      return true
    } catch {
      return false
    }
  }

  async function report(failure: Failure) {
    if (!sharing() || attempted.has(failure) || limited) return
    attempted.add(failure)
    const request = new AbortController()
    pending.add(request)
    const timeout = setTimeout(() => request.abort(), 5000)
    try {
      // Recheck the actual deployment on every attempt. No cached approval or offline queue.
      const options = {
        cache: 'no-store',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        signal: request.signal
      } as const
      if (gate) {
        const permission = await fetch(gate, {
          ...options,
          credentials: 'same-origin',
          headers: { accept: 'application/json' }
        })
        if (!permission.ok || (await permission.json())?.enabled !== true) return
      }
      if (request.signal.aborted || !sharing() || limited) return
      const event_id = crypto.randomUUID().replaceAll('-', '')
      const event = {
        event_id,
        platform: 'javascript',
        timestamp: Math.floor(Date.now() / 1000),
        level: 'error',
        release: 'companion-avatar@' + version + '+' + build,
        tags: { channel },
        message: 'avatar.xr.' + failure
      }
      const body = [{ event_id }, { type: 'event' }, event].map((line) => JSON.stringify(line)).join('\n') + '\n'
      const response = await fetch(endpoint, { ...options, method: 'POST', credentials: 'omit', body })
      if (response.status === 429 || response.headers.has('X-Sentry-Rate-Limits')) limited = true
    } catch {
      // A failed operator check or network request must never start an error-reporting loop.
    } finally {
      clearTimeout(timeout)
      pending.delete(request)
    }
  }

  // Do not read the thrown value, rejected promise, stack trace or event source.
  const error = () => void report('runtime_error')
  const rejection = () => void report('unhandled_rejection')
  const changed = () => {
    if (!sharing()) cancel()
  }
  function start() {
    window.addEventListener('error', error)
    window.addEventListener('unhandledrejection', rejection)
    window.addEventListener('storage', changed)
    return () => {
      cancel()
      window.removeEventListener('error', error)
      window.removeEventListener('unhandledrejection', rejection)
      window.removeEventListener('storage', changed)
    }
  }
  return { sharing, setSharing, start, operatorManaged: Boolean(gate) }
}

// A packaged, keyless app has no operator server. Only explicitly labeled builds
// may opt into this mode. A configured operator always retains the final veto.
function configure() {
  const dsn = import.meta.env.VITE_XR_SENTRY_DSN
  if (!dsn) return null
  const channel = import.meta.env.VITE_XR_PACKAGE || 'web'
  if (channel !== 'web' && channel !== 'mobile' && channel !== 'desktop' && channel !== 'vision') return null
  const proxy = import.meta.env.VITE_XR_PROXY_URL
  const base = import.meta.env.VITE_API_BASE
  const path = '/api/config/telemetry'
  if (proxy || base) {
    if (proxy && base) return null
    try {
      const url = new URL(proxy || base || '')
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null
      const prefix = url.pathname.replace(/\/api\/chat\/?$|\/+$/g, '')
      return createXRDiagnostics(dsn, url.origin + prefix + path, channel)
    } catch {
      return null
    }
  }
  if (channel !== 'web') return createXRDiagnostics(dsn, null, channel)
  if (import.meta.env.VITE_MOBILE_STORE_BUILD === 'true') return null
  return createXRDiagnostics(dsn, path)
}

export const xrDiagnostics = configure()
