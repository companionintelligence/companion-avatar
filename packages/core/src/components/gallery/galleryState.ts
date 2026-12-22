import { createSimpleStore } from '@hexafield/simple-store'

/** The gallery's sections, in the order of its tabs, as an address spells them. */
export const SECTIONS = ['people', 'moves', 'voices', 'scenes', 'say'] as const
export type Section = (typeof SECTIONS)[number]

/** The section an address opens the gallery at: `?gallery=voices`, or the first one for a bare `?gallery`. */
export function galleryInUrl(search: string): Section | undefined {
  const asked = new URLSearchParams(search).get('gallery')
  if (asked === null) return undefined
  return SECTIONS.find((section) => section === asked) ?? SECTIONS[0]
}

const asked = typeof location === 'undefined' ? undefined : galleryInUrl(location.search)

export const GalleryState = createSimpleStore({
  /** Whether this page has a place for the gallery. The settings are shared with apps that have none. */
  here: false,
  open: asked !== undefined,
  /** Whether a press opened it, and not the address. Only then does it take the focus. */
  pressed: false,
  section: asked ?? (SECTIONS[0] as Section)
})

export const openGallery = () => GalleryState.set((prev) => ({ ...prev, open: true, pressed: true }))

export const closeGallery = () => GalleryState.set((prev) => ({ ...prev, open: false }))
