/** Answers to the app's questions about where it runs, in the test page's build (vite.bench.config.ts). */

/** There is nobody to welcome, so no card covers the scene. */
export const wasOnboarded = (): boolean => true
export const rememberOnboarded = (): void => {}

/** The scene asks this before it starts a pretend headset on localhost, which would change the user agent and the view. */
export const isNativeShell = (): boolean => true
