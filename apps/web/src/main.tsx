import { StrictMode, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LLMSettingsState,
  PageBoundary,
  STTSettingsState,
  TTSSettingsState,
  ThemeProvider,
  keepPageVisible,
  loadRuntimeConfig,
  resolveLLMConfig,
  resolveSTTConfig,
  resolveTTSConfig,
  xrDiagnostics
} from '@ci-avatar/core'

// Self-hosted Manrope (offline/CSP-safe for the appliance container). Montserrat
// was the pre-v0.3.0 canon font; Manrope's canon weights are 400/500/600/700 (no 200).
import '@fontsource/manrope/400.css'
import '@fontsource/manrope/500.css'
import '@fontsource/manrope/600.css'
import '@fontsource/manrope/700.css'
// Canonical CI design tokens first, then app-specific overrides.
import '@ci-avatar/core/styles/globals.css'
import './styles/index.css'
import './styles/scrollbar.css'

import { App } from './App'
import { registerServiceWorker } from './lib/registerServiceWorker'
import { initTelemetry } from './lib/telemetry'

// Fixed-code reporting takes precedence. Events require local opt-in and operator permission.
xrDiagnostics?.start()

// Legacy SDK. No-op unless VITE_SENTRY_DSN was baked in at build time AND the BFF confirms
// reporting is permitted. Deliberately not awaited: reporting must never delay
// first render — and with no DSN this call, and the whole Sentry SDK, are gone
// from the bundle at build time.
void initTelemetry()

// Installable as an app, with an offline page. Production builds only; see
// src/lib/registerServiceWorker.ts and public/sw.js. It catches its own errors, so the
// registration can no longer be what stops the app from starting.
registerServiceWorker()

/**
 * Resolve runtime config (from a container-generated /config.json) before the
 * first render so the agent sees the correct LLM URL/model immediately. The
 * loader never rejects, so a missing config.json just falls back to defaults.
 */
async function page(): Promise<ReactElement> {
  if (new URLSearchParams(location.search).has('duet')) {
    const { Duet } = await import('./duet/Duet')
    return <Duet />
  }
  if (new URLSearchParams(location.search).has('walk')) {
    const { Walk } = await import('./walk/Walk')
    return <Walk />
  }
  const liveStories = document.querySelector('meta[name="avatar-live-stories"]')
  if (liveStories && new URLSearchParams(location.search).has('story')) {
    const { LiveStories } = await import('./live/LiveStories')
    return <LiveStories />
  }
  const runtime = await loadRuntimeConfig()
  LLMSettingsState.set(resolveLLMConfig(runtime))
  TTSSettingsState.set(resolveTTSConfig(runtime))
  STTSettingsState.set(resolveSTTConfig(runtime))

  return (
    <StrictMode>
      <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
        <App />
      </ThemeProvider>
    </StrictMode>
  )
}

// React waits for the page, and what goes wrong on the way to it comes out in the boundary as well.
const root = document.getElementById('root')!
keepPageVisible(root)
createRoot(root).render(<PageBoundary>{page()}</PageBoundary>)
