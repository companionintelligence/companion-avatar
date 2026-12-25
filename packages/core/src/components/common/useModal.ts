import { useEffect, useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react'

/** The cards that are open, the one on top last. */
const cards: HTMLElement[] = []
/** Where to find help (CrisisHelp) lies above them all, and its numbers can be reached whatever is open below. */
const above = '[data-above-sheets]'
/** What can take the focus there, unless it is out of sight (the sheet with all the numbers is open instead). */
const reachableAbove = () => {
  const help = document.querySelector<HTMLElement>(above)
  return help && help.style.visibility !== 'hidden'
    ? [...help.querySelectorAll<HTMLElement>('a, button')]
    : []
}

/**
 * What a card over the page owes the person who reads it. It takes the focus, which also puts away a phone's
 * keyboard, keeps it, and gives it back to where it was. Escape closes the card on top, and no key goes on to the
 * page behind it, where the arrows would walk the avatar about. The card needs `tabIndex={-1}`.
 */
export function useModal(card: RefObject<HTMLElement | null>, onClose: () => void, open = true): void {
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  })
  useEffect(() => {
    const own = card.current
    if (!open || !own) return
    const before = document.activeElement
    // What was pressed can be gone by then, as the Report button of a reply that was hidden is.
    const around = before?.parentElement?.closest<HTMLElement>('[tabindex]')
    const onTop = () => cards.at(-1) === own
    let tab: 'on' | 'back' | undefined
    const keep = ({ target, relatedTarget }: FocusEvent) => {
      const pressed = tab
      tab = undefined
      if (!onTop() || own.contains(target as Node) || (target as Element).closest?.(above)) return
      // Other buttons of the page may lie between this card and the numbers, so Tab goes to them from here directly.
      const help = pressed && own.contains(relatedTarget as Node) ? reachableAbove() : []
      ;(help.at(pressed === 'back' ? -1 : 0) ?? own).focus()
    }
    const down = (event: KeyboardEvent) => {
      if (!onTop()) return
      event.stopPropagation()
      tab = event.key !== 'Tab' ? undefined : event.shiftKey ? 'back' : 'on'
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
      event.preventDefault()
      close.current()
    }
    cards.push(own)
    own.focus()
    document.addEventListener('focusin', keep)
    document.addEventListener('keydown', down)
    return () => {
      document.removeEventListener('focusin', keep)
      document.removeEventListener('keydown', down)
      cards.splice(cards.indexOf(own), 1)
      const back = before instanceof HTMLElement && before.isConnected ? before : around
      back?.focus()
    }
  }, [card, open])
}

/** A press beside the card closes it, but not one that began inside, such as a selection drawn too far. */
export function usePressBeside(onPress: () => void) {
  const beside = useRef(false)
  return {
    onPointerDown: ({ target, currentTarget }: PointerEvent) => {
      beside.current = target === currentTarget
    },
    onClick: ({ target, currentTarget }: MouseEvent) => {
      if (beside.current && target === currentTarget) onPress()
    }
  }
}
