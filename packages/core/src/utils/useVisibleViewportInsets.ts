import { useLayoutEffect, useRef, useState, type RefObject } from 'react'

import { isPinched, pinched } from './pinched'

/** How much of an element lies above and below the part of the page the user can see, in CSS px. */
export interface VisibleViewportInsets {
  top: number
  bottom: number
}

/** What a dialog's title, one field and its buttons take, in CSS px. */
const LOWEST_DIALOG = 220

/**
 * The rows of `ref`'s element that the visual viewport hides, or null when the element is fully
 * in view (or the browser has no `visualViewport`).
 *
 * iOS shrinks the visual viewport for the on-screen keyboard, and its web view can leave it shrunk
 * after the keyboard closes: on the iPhone simulator `visualViewport.height` and `innerHeight` stayed
 * 88 px short of the 874 px layout until the device was rotated (docs/DEVICE-QA.md, finding 4). An
 * overlay laid out against the full layout then centres its dialog on rows the user cannot see, and
 * the dialog's bottom row, Save and Cancel, sits below the visible area. Padding the overlay by these
 * insets centres the dialog in what is visible instead, above the keyboard while it is open.
 *
 * Pinch-zoom also shrinks the visual viewport, but that is the user looking closer, so a pinched page
 * keeps the layout it has, until the keyboard goes or the phone is turned. A phone on its side reports null while its keyboard is open: no dialog fits in
 * what is left there, and iOS moves the page to the field by itself.
 */
export function useVisibleViewportInsets(
  ref: RefObject<HTMLElement | null>,
  enabled = true
): VisibleViewportInsets | null {
  const [insets, setInsets] = useState<VisibleViewportInsets | null>(null)

  useLayoutEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const viewport = window.visualViewport
    if (!viewport) return

    /** The page's width when the rows were counted. */
    let width = 0
    const update = () => {
      const { clientWidth, clientHeight } = document.documentElement
      if (isPinched(viewport)) {
        const keyboard = clientHeight / pinched(viewport) - viewport.height > 1
        if (!keyboard || clientWidth !== width) setInsets(null)
        return
      }
      width = clientWidth
      const element = ref.current
      if (!element || viewport.height < LOWEST_DIALOG) {
        setInsets(null)
        return
      }
      const rect = element.getBoundingClientRect()
      // Where the visible part begins, counted as the rect is. That is not always `offsetTop`: beside the
      // keyboard, Safari counts rects from the top of what can be seen, and `offsetTop` comes on top of that.
      const start = viewport.pageTop - window.scrollY
      const top = Math.max(0, Math.round(start - rect.top))
      const bottom = Math.max(0, Math.round(rect.bottom - (start + viewport.height)))
      // A pixel of rounding is not a keyboard.
      const next = top <= 1 && bottom <= 1 ? null : { top, bottom }
      setInsets((previous) =>
        previous?.top === next?.top && previous?.bottom === next?.bottom ? previous : next
      )
    }

    update()
    // Turning a phone tells the window first and gives the element its new size after that.
    const sizes = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(update)
    if (ref.current) sizes?.observe(ref.current)
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      sizes?.disconnect()
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [enabled, ref])

  // When the dialog gets lower, what somebody is typing in may go below its edge. A page that only moves hides as many
  // rows as before, or one more or less by rounding, and the dialog stays where it was scrolled to.
  const hidden = insets ? insets.top + insets.bottom : 0
  const counted = useRef(0)
  useLayoutEffect(() => {
    const more = hidden - counted.current
    if (Math.abs(more) <= 1) return
    counted.current = hidden
    const field = document.activeElement
    if (more > 0 && field?.matches('input, textarea') && ref.current?.contains(field)) scrollToMiddle(field)
  }, [hidden, ref])

  return enabled ? insets : null
}

/** Scrolls the part of the dialog that `field` is in, and not the page, as `scrollIntoView` would. */
function scrollToMiddle(field: Element) {
  let part = field.parentElement
  while (part && !/auto|scroll/.test(getComputedStyle(part).overflowY)) part = part.parentElement
  if (!part) return
  const box = part.getBoundingClientRect()
  const { top, bottom } = field.getBoundingClientRect()
  part.scrollTop += (top + bottom - box.top - box.bottom) / 2
}
