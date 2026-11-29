import { randomUUID } from 'node:crypto'

import type { ResolvedConfig } from '../config.js'
import { selectGeneration } from './index.js'
import type { ChatEvent, ChatMessage, ChatRequest, UpstreamAdapter } from './types.js'

/**
 * CI-Server ("Companion Memory") adapter.
 *
 * Was a stub that yielded `{ type: 'error', message: 'not implemented yet' }`.
 * That single line is why the companion had no memory of any kind: history was
 * fresh React state on every mount, nothing was persisted, nothing was recalled,
 * and the full conversation was resent unbounded on every turn.
 *
 * WHAT THIS IS, AND IS NOT
 * ------------------------
 * CI-Server's `/memory` API is a MEMORY service, not a text generator. So this
 * adapter is not a third generation backend — it is a memory wrapper around
 * whichever generation upstream is already configured, and it is in place
 * whenever APP_CISERVER_URL is set:
 *
 *   1. L0 — `GET /memory/context` once per session: a pre-formatted markdown
 *      block describing the user (name, relationships, preferences, dossier).
 *   2. L1 — `POST /memory/recall` per turn: hybrid keyword/semantic search over
 *      the knowledge graph for whatever the user just said.
 *   3. Generate — delegate to the configured chat upstream with both blocks
 *      injected ahead of the system prompt.
 *   4. `POST /memory/turn` when the reply completes, so the exchange is remembered.
 *
 * Written against the live contract in CI-Server's MemoryController, not a
 * guess: the routes, payload shapes and `{ block }` responses are all read from
 * that file. Auth is an API key with the memory scope.
 */

interface RecallResponse {
  block?: string
  resultCount?: number
}

interface ContextResponse {
  block?: string
}

/** Cached L0 block. It describes the USER, not the turn, so it is stable. */
let cachedContextBlock: { value: string; fetchedAt: number } | null = null
const CONTEXT_TTL_MS = 5 * 60_000

/** How long the health probe waits for Memory, so a hung one cannot hang `/api/health`. */
const PROBE_TIMEOUT_MS = 5_000

export function __resetMemoryCache(): void {
  cachedContextBlock = null
}

/** A Memory gateway serves its web app, not the API, at every path outside `/api/`. */
const GATEWAY_HINT = ' (behind a Memory gateway, APP_CISERVER_URL ends in /api)'

/** What to check when Memory, or the gateway in front of it, answers a status that a wrong setup produces. */
function statusHint(status: number): string {
  if (status === 401) return ' (check APP_CI_SERVER_API_KEY)'
  if (status === 403) return ' (the key needs the memory scope, and write access to save)'
  if (status === 404 || status === 405) return GATEWAY_HINT
  return ''
}

/**
 * Why a request threw, safe to log. Fetch errors can quote the request: an invalid header value (the key) or a URL
 * with a password in it. Both are taken out.
 */
function failureReason(err: unknown, cfg: ResolvedConfig): string {
  const error = err as Partial<Error> & { cause?: { code?: string } }
  let text = String(error?.message ?? err)
  if (error?.cause?.code) text += ` (${error.cause.code})`
  if (cfg.ciServerApiKey) text = text.split(cfg.ciServerApiKey).join('<key>')
  return text.replace(/\/\/[^/@\s]*@/g, '//').replace(/\s+/g, ' ')
}

/**
 * One line for a memory call that failed: the route and what came back, never what was sent or answered. The
 * companion keeps talking without its memory, so this line is how anyone learns that nothing is being saved.
 */
function warnMemory(route: string, what: string): void {
  console.warn(`[proxy] memory: ${route} ${what}`)
}

/**
 * Whether Memory would work: the URL reaches its API, and it accepts the key. Nothing is written, so a read-only
 * key passes here; the warning on its refused save is what shows it.
 */
export async function probeMemory(cfg: ResolvedConfig): Promise<{ ok: boolean; detail: string }> {
  const signal = AbortSignal.timeout(PROBE_TIMEOUT_MS)
  try {
    const health = await fetch(`${cfg.ciServerUrl}/health`, { signal })
    if (!health.ok) return { ok: false, detail: `Memory answered ${health.status}${statusHint(health.status)}` }
    const isApi = await health.json().then(
      () => true,
      () => false
    )
    if (!isApi) return { ok: false, detail: `The URL answered something other than Memory's API${GATEWAY_HINT}` }
    if (!cfg.ciServerApiKey) return { ok: false, detail: 'APP_CI_SERVER_API_KEY is not set' }

    const key = await fetch(`${cfg.ciServerUrl}/keys/check`, { headers: { 'x-api-key': cfg.ciServerApiKey }, signal })
    if (key.status === 204) return { ok: true, detail: 'Memory answered and accepted the key' }
    // A Memory from before the check existed: what the key can do shows only when it is used.
    if (key.status === 404) return { ok: true, detail: 'Memory answered; this version cannot check the key' }
    return { ok: false, detail: `Memory answered ${key.status} to the key check${statusHint(key.status)}` }
  } catch (err) {
    return { ok: false, detail: `Memory unreachable: ${failureReason(err, cfg)}` }
  }
}

export function createCiServerAdapter(
  cfg: ResolvedConfig,
  generation: UpstreamAdapter = selectGeneration(cfg)
): UpstreamAdapter {
  const base = cfg.ciServerUrl
  const headers = {
    'content-type': 'application/json',
    ...(cfg.ciServerApiKey ? { 'x-api-key': cfg.ciServerApiKey } : {})
  }

  /**
   * Call a `/memory` route. Null when it fails: memory is an ENHANCEMENT, and a companion that answers without its
   * notes is far better than one that refuses to answer because the notes are down.
   */
  const memoryCall = async <T>(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
    signal: AbortSignal
  ): Promise<T | null> => {
    const route = `${method} ${path}`
    try {
      const res = await fetch(`${base}${path}`, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal
      })
      if (!res.ok) {
        warnMemory(route, `answered ${res.status}${statusHint(res.status)}`)
        return null
      }
      try {
        return (await res.json()) as T
      } catch {
        if (!signal.aborted) {
          const type = res.headers.get('content-type') ?? 'no content type'
          warnMemory(route, `answered ${res.status} with ${type}, not JSON${GATEWAY_HINT}`)
        }
        return null
      }
    } catch (err) {
      // A barge-in or hang-up aborts the lookups on purpose; that is not a memory failure.
      if (!signal.aborted) warnMemory(route, `failed: ${failureReason(err, cfg)}`)
      return null
    }
  }

  const loadContextBlock = async (signal: AbortSignal): Promise<string> => {
    const now = Date.now()
    if (cachedContextBlock && now - cachedContextBlock.fetchedAt < CONTEXT_TTL_MS) {
      return cachedContextBlock.value
    }
    const payload = await memoryCall<ContextResponse>('GET', '/memory/context', undefined, signal)
    const value = payload?.block?.trim() ?? ''
    cachedContextBlock = { value, fetchedAt: now }
    return value
  }

  const recall = async (query: string, signal: AbortSignal): Promise<string> => {
    if (!query.trim()) return ''
    const payload = await memoryCall<RecallResponse>(
      'POST',
      '/memory/recall',
      { query, maxResults: cfg.memoryMaxResults },
      signal
    )
    return payload?.block?.trim() ?? ''
  }

  const persistTurn = async (messages: ChatMessage[], reply: string, sessionId?: string): Promise<void> => {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user')
    if (!lastUser && !reply) return
    // Without an id, Memory takes a line said before for the same line and drops it; one that does not know
    // `messageId` ignores it. A new id here is right because each line is saved once. The id names the line, not the
    // request: if the web app ever sends a line again (a retry, a regenerate), that line has to keep its id, so the
    // browser would have to send it.
    const turn = [
      ...(lastUser ? [{ role: 'user' as const, content: lastUser.content, messageId: randomUUID() }] : []),
      ...(reply.trim() ? [{ role: 'assistant' as const, content: reply, messageId: randomUUID() }] : [])
    ]
    if (turn.length === 0) return
    await memoryCall(
      'POST',
      '/memory/turn',
      { platform: 'spatial-companion', ...(sessionId ? { sessionId } : {}), messages: turn },
      new AbortController().signal
    )
  }

  return {
    name: 'ci-server',

    async *chat(req: ChatRequest, signal: AbortSignal): AsyncGenerator<ChatEvent> {
      const lastUser = [...req.messages].reverse().find((m) => m.role === 'user')
      const [contextBlock, recallBlock] = await Promise.all([
        loadContextBlock(signal),
        recall(lastUser?.content ?? '', signal)
      ])

      const memoryBlocks = [contextBlock, recallBlock].filter(Boolean)
      const augmented: ChatMessage[] = memoryBlocks.length
        ? [
            {
              role: 'system',
              content: `What you remember about the person you are talking to:\n\n${memoryBlocks.join('\n\n')}`
            },
            ...req.messages
          ]
        : req.messages

      let reply = ''
      for await (const event of generation.chat({ ...req, messages: augmented }, signal)) {
        if (event.type === 'chunk') reply += event.content
        // Save BEFORE passing `done` on. The chat route stops reading there, which closes this
        // generator at the `yield`: code after the loop never runs.
        //
        // Only completed turns: not a barge-in, which would teach the companion half-sentences
        // it never said, and not a failed generation. Not awaited: the user is already reading
        // the reply, and holding the stream open for a write would make memory a latency tax.
        if (event.type === 'done' && !signal.aborted) void persistTurn(req.messages, reply, req.sessionId)
        yield event
      }
    },

    // Chat works whenever the generator does. Memory has its own probe, `probeMemory`.
    health: () => generation.health()
  }
}
