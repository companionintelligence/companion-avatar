import { createSimpleStore } from '@hexafield/simple-store'

/** The avatar's conversational state, shared by the status pill and the rig. */
export type ConversationStatus = 'loading' | 'idle' | 'listening' | 'thinking' | 'speaking'

/**
 * The single source of truth for "what is the companion doing right now".
 *
 * The app has always computed this — the status pill needs it — but it never
 * reached the avatar, which was told only `speaking` or `idle`. Every
 * conversation-state behaviour in AvatarDynamicsEngine was therefore
 * unreachable: the listening lean, the attentive brow raise, the gaze aversion
 * and elevated blink rate while thinking. All of it was written, tested, and
 * never once ran.
 *
 * A store rather than a prop because the consumer is a per-frame render loop
 * several components deep; prop-drilling it would re-render the avatar on every
 * status change, which is exactly what the memoization there exists to prevent.
 */
export const ConversationStatusState = createSimpleStore<{ status: ConversationStatus }>({
  status: 'idle'
})

/** How long a reply that is still being written may keep the avatar waiting for its next piece. */
const PAUSE_MS = 20_000
let moreUntil = 0

/** Called with each piece of a reply: whether there is more to come. A silence before the rest is only a pause. */
export function expectMoreSpeech(more: boolean): void {
  moreUntil = more ? Date.now() + PAUSE_MS : 0
}

export function setConversationStatus(status: ConversationStatus): void {
  const before = ConversationStatusState.get().status
  const pause = before === 'speaking' && status === 'idle' && Date.now() < moreUntil
  if (status !== before && !pause) ConversationStatusState.set({ status })
}
