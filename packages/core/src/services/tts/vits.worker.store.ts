/**
 * Placeholder worker for mobile store builds. Local neural TTS is hidden and its config is clamped to
 * the device voice in these builds, so this entry must never be asked to synthesize speech. Keeping a
 * tiny worker here lets Vite resolve the shared service without packaging its CDN-loaded WASM code.
 */
export {}
