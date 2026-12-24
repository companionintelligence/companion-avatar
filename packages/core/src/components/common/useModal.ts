import { useEffect, useRef, type MouseEvent, type PointerEvent, type RefObject } from 'react'

/** The cards that are open, the one on top last. */
const cards: HTMLElement[] = []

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
    const keep = ({ target }: FocusEvent) => {
      if (onTop() && !own.contains(target as Node)) own.focus()
    }
    const down = (event: KeyboardEvent) => {
      if (!onTop()) return
      event.stopPropagation()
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
