import { useLayoutEffect, type RefObject } from 'react'

/**
 * Tells the page how high one of its parts is, for what stands above it: as a CSS variable of the page that holds them
 * all. `shown` says whether the part is there.
 */
export function useHeightVariable(name: `--${string}`, part: RefObject<HTMLElement | null>, shown = true): void {
  useLayoutEffect(() => {
    const own = part.current
    const page = own?.closest<HTMLElement>('.viewport-container')
    if (!own || !page) return
    const size = new ResizeObserver(() => {
      // On a small page the styles can put it away, and then it has no height to tell.
      if (own.offsetHeight) page.style.setProperty(name, `${own.offsetHeight}px`)
    })
    size.observe(own)
    return () => size.disconnect()
  }, [name, part, shown])
}
