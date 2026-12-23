/** The share of one half of the picture, from its middle out, that is left. There is always some to look at. */
const share = (left: number, half: number) => Math.min(1, Math.max(0.2, left / half))

/**
 * How much of the picture the open chat leaves free above its middle and to the right of it, 0 to 1. On a phone
 * held upright the chat hangs from the top, and elsewhere it stands at the right.
 */
export function uncovered(picture: Element) {
  const chat = document.querySelector('.chat-panel[data-open="true"]:not([data-docked])')
  if (!chat) return { top: 1, right: 1 }
  const [page, panel] = [picture.getBoundingClientRect(), chat.getBoundingClientRect()]
  const [x, y] = [page.width / 2, page.height / 2]
  return panel.width > page.width * 0.7
    ? { top: share(page.top + y - panel.bottom, y), right: 1 }
    : { top: 1, right: share(panel.left - page.left - x, x) }
}
