import { useEffect, useRef } from 'react'
import type { ActivationState, LLMConfig } from '../llm/config/llmConfig'
import { connectionTargetFor, deriveActivationState, fetchConnectionHealth } from './connectionHealth'
import { isRememberedConnection, verifiedConnectionKey } from './verifiedConnections'

/**
 * Bring a session back to life at launch without a trip to Settings.
 *
 * - The scripted provider has no server, so it starts as Demo-only. It used to start Unverified
 *   after every relaunch, and the demo answered "I am not connected yet" until someone pressed
 *   Check connection.
 * - A server the user has checked before (see `verifiedConnections`) is checked again, quietly,
 *   with the same check the button runs. Only a passing check changes the state; a failure leaves
 *   it Unverified, and the user can run Check connection as before.
 * - The guide can request that same check for its own /api/chat route on first launch.
 * - Anything else stays Unverified until the user checks it. When the saved settings move to such a
 *   server, the state drops to Unverified: what a check or the demo established was about another.
 *
 * It runs again when the saved provider, server or model changes. An answer that arrives after the
 * settings moved on is dropped, because it is about another server.
 */
export function useRememberedConnection(
  settings: LLMConfig,
  onActivationStateChange?: (state: ActivationState) => void,
  checkLocalGuide = false
): void {
  const provider = settings.llm_provider
  const target = connectionTargetFor(settings)
  const targetUrl = target.url
  const targetModel = target.model
  const key = provider ? verifiedConnectionKey(provider, target) : null

  // The key of the settings as they are now, for answers that arrive late.
  const currentKey = useRef(key)
  currentKey.current = key
  // The key the effect below last ran for, to tell a change of server from the first run.
  const seenKey = useRef(key)

  useEffect(() => {
    const moved = seenKey.current !== currentKey.current
    seenKey.current = currentKey.current
    if (!provider) return
    if (provider === 'script') {
      onActivationStateChange?.('demo-only')
      return
    }
    const checked = { url: targetUrl, model: targetModel }
    // The hosted guide and its authenticated bridge share an origin. Only probe
    // that fixed relative URL on first visit. Never probe a user-entered host.
    const localGuide = checkLocalGuide && provider === 'proxy' && targetUrl === '/api/chat'
    if (localGuide && moved) onActivationStateChange?.('unverified')
    if (!localGuide && !isRememberedConnection(provider, checked)) {
      if (moved) onActivationStateChange?.('unverified')
      return
    }

    let cancelled = false
    const checkedKey = verifiedConnectionKey(provider, checked)
    fetchConnectionHealth(provider, checked)
      .then((health) => {
        if (cancelled || currentKey.current !== checkedKey || !health.reachable) return
        onActivationStateChange?.(deriveActivationState(health, provider))
      })
      .catch(() => {
        // The server is down or refused: stay Unverified. Check connection says why.
      })
    return () => {
      cancelled = true
    }
  }, [provider, targetUrl, targetModel, onActivationStateChange, checkLocalGuide])
}
