/** A phone's keyboard hides at least this many CSS px. A browser's own bars, and what iOS forgets to give back, are less. */
const KEYBOARD = 140

/**
 * Keep the page in what a phone's keyboard leaves of the screen, and tell the style sheets that there is one:
 * `data-keyboard` is `message` while somebody writes to the avatar, and `other` for every other field.
 *
 * An iPhone lays a page out as if there were no keyboard, and pushes it up until the text box can be seen. The avatar's
 * face went out of the picture that way. On Android the window itself gets lower. Returns how to stop.
 */
export function keepPageVisible(page: HTMLElement): () => void {
  const view = window.visualViewport
  if (!view) return () => {}
  const root = document.documentElement
  const field = () => document.activeElement?.closest('input, textarea')
  /** The window as it was before there was a keyboard. */
  let before = { width: 0, height: 0 }
  let leaving: ReturnType<typeof setTimeout> | undefined

  const tell = (keyboard?: string) => {
    if (keyboard) page.dataset.keyboard = keyboard
    else delete page.dataset.keyboard
    page.style.setProperty('--page-top', keyboard ? `${view.offsetTop}px` : null)
    page.style.setProperty('--page-height', keyboard ? `${view.height}px` : null)
  }
  const fit = () => {
    const { clientWidth, clientHeight } = root
    // A phone that has been turned has another window.
    const height = clientWidth === before.width ? Math.max(before.height, clientHeight) : clientHeight
    const covered =
      height - view.height > KEYBOARD &&
      // Somebody who zooms in sees less of the page too, and wants it to stay where it is.
      Math.abs(view.scale - 1) < 0.01 &&
      // On a computer any window can be made lower.
      window.matchMedia('(pointer: coarse)').matches
    if (!covered) return tell()
    const typing = field()
    // A tap on Send takes the focus out of the box before the click comes. A page that moved with the focus would not
    // have the button under the finger any more, so it waits for the keyboard to go.
    tell(typing ? (typing.matches('.chat-input') ? 'message' : 'other') : page.dataset.keyboard)
  }
  const focusin = () => {
    clearTimeout(leaving)
    if (!page.dataset.keyboard) before = { width: root.clientWidth, height: root.clientHeight }
  }
  const focusout = () => {
    clearTimeout(leaving)
    // There is no keyboard without a field, whatever else has made the window lower.
    leaving = setTimeout(() => field() || tell(), 1000)
  }
  view.addEventListener('resize', fit)
  view.addEventListener('scroll', fit)
  document.addEventListener('focusin', focusin)
  document.addEventListener('focusout', focusout)
  return () => {
    clearTimeout(leaving)
    view.removeEventListener('resize', fit)
    view.removeEventListener('scroll', fit)
    document.removeEventListener('focusin', focusin)
    document.removeEventListener('focusout', focusout)
    tell()
  }
}
