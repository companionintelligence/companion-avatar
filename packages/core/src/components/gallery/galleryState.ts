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

/** The address of this page with the gallery at a section, or without the gallery. */
function addressWith(section?: Section): URL {
  const address = new URL(location.href)
  if (section) address.searchParams.set('gallery', section)
  else address.searchParams.delete('gallery')
  return address
}

/** The browser's Back button closes it again. On a phone it covers half of the page. */
export function openGallery(): void {
  const { open, section } = GalleryState.get()
  if (!open) history.pushState({ gallery: true }, '', addressWith(section))
  GalleryState.set((prev) => ({ ...prev, open: true, pressed: true }))
}

export function closeGallery(): void {
  if (!GalleryState.get().open) return
  GalleryState.set((prev) => ({ ...prev, open: false }))
  if (history.state?.gallery) history.back()
  else history.replaceState(history.state, '', addressWith())
}

/** The address goes along, so that a reload, or Back from another scene, opens the gallery where it was. */
export function showSection(section: Section): void {
  history.replaceState(history.state, '', addressWith(section))
  GalleryState.set((prev) => ({ ...prev, section }))
}

if (typeof window !== 'undefined')
  window.addEventListener('popstate', () => {
    const section = galleryInUrl(location.search)
    GalleryState.set((prev) => ({
      ...prev,
      open: section !== undefined,
      pressed: false,
      section: section ?? prev.section
    }))
  })
