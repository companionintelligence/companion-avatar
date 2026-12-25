import { apiUrl } from './apiBase'
import { LLMSettingsState } from './settingsStore'

/**
 * `path` on the proxy behind the chat URL the user entered: `…/api/chat` keeps whatever comes
 * before it, any other absolute URL gives its origin, and no URL (or a relative one that is not a
 * chat route) means this build's own proxy.
 */
export function proxyRouteUrl(path: string, chatUrl?: string): string {
  const url = (chatUrl ?? '').trim().replace(/\/+$/, '')
  if (/\/api\/chat$/.test(url)) return url.replace(/\/api\/chat$/, path)
  if (/^https?:\/\//i.test(url)) return new URL(path, url).toString()
  return apiUrl(path)
}

/**
 * Where the proxy's voice routes are (speech output, transcription, live talk). With the proxy
 * provider chosen, that is the proxy in Settings, which chat and "Check connection" use too. The
 * other providers have no proxy field, so this build's own proxy answers.
 *
 * Read at the moment of each request, so a saved change applies to the next one.
 */
export function voiceRouteUrl(path: string): string {
  const { llm_provider: provider, proxy_url: chatUrl } = LLMSettingsState.get()
  return provider === 'proxy' ? proxyRouteUrl(path, chatUrl) : apiUrl(path)
}
