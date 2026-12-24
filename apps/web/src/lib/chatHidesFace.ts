/** What can be seen of a page, in CSS px, and how much of the top a phone's clock and camera take. */
interface Page {
  width: number
  height: number
  clock: number
}

/** How far below the clock the chat ends on a phone: as far down as one reply needs (.chat-panel in globals.css). */
const CHAT = 220

/**
 * Whether an open chat would lie across the avatar's face, on a page that has room for the avatar and a caption. The
 * face begins about two fifths down. A page lower still leaves the caption out, and the chat has the words.
 */
export const chatHidesFace = ({ width, height, clock }: Page): boolean =>
  width <= 560 && height > 300 && CHAT + clock > 0.407 * height
