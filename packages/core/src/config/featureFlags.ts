/**
 * Build-time feature flags, read from Vite's env when the app is built. Each is off unless its
 * variable is exactly "true", as VITE_TALK_ENABLED is.
 */
export type FlagEnv = Readonly<Record<string, unknown>>;

/**
 * The History section in Settings: the person's recent days from their Companion Memory, read with
 * their CI Portal sign-in. Off by default: it needs a Memory at 2026.12.5 or later, and only the
 * Android and iOS apps can read one for now (docs/PORTAL-MEMORY.md). On with
 * VITE_MEMORY_HISTORY_ENABLED=true at build time.
 */
export function memoryHistoryEnabled(env: FlagEnv = import.meta.env): boolean {
  return env.VITE_MEMORY_HISTORY_ENABLED === "true";
}
