/** The share of one half of the picture, from its middle out, that is left. There is always some to look at. */
const share = (left: number, half: number) => Math.min(1, Math.max(0.2, left / half))

/**
 * How much of the picture the page leaves free above its middle and to the right of it, 0 to 1. The logo hangs
 * from the top in a scene without a host, and the host's own bar does on a phone held upright. So does the open
 * chat there. Elsewhere it stands at the right.
 */
export function uncovered(picture: Element) {
  const box = (selector: string) => document.querySelector(selector)?.getBoundingClientRect()
  const page = picture.getBoundingClientRect()
  const [x, y] = [page.width / 2, page.height / 2]
  /** Where something ends that lies across the picture, and not in a corner of it. */
  const across = (over?: DOMRect) => (over && over.width > page.width * 0.7 ? over.bottom : 0)
  const chat = box('.chat-panel[data-open="true"]:not([data-docked])')
  const logo = box('.logo-overlay > *')?.bottom ?? 0
  const lowest = Math.max(page.top, logo, across(box('.bay-console')), across(chat))
  return {
    top: share(page.top + y - lowest, y),
    right: chat && !across(chat) ? share(chat.left - page.left - x, x) : 1
  }
}
