import { useSimpleStore } from '@hexafield/simple-store/react'
import { ChevronRight, LayoutGrid, X } from 'lucide-react'
import { Suspense, lazy, useEffect, useRef, type CSSProperties, type ReactNode } from 'react'

import { useAnswerNotice } from '../../services/llm/useModelAnswers'
import type { AgentService } from '../../services/useAgent'
import type { TTSConfig } from '../../services/tts/ttsConfig'
import { AiLabel } from '../chat/AiLabel'
import type { SceneSpec } from '../scene/environment/scenes'
import { GalleryState, closeGallery, openGallery } from './galleryState'

export interface GalleryProps {
  /** Only the web app mounts the two-presenter studio. */
  duet?: boolean
  /** What the avatar answers to. */
  name?: string
  scene: SceneSpec
  /** Whether the replies are written in advance, with no model behind them. */
  scripted: boolean
  /** What the avatar speaks with now. */
  voice: TTSConfig
  agent: { actions: Pick<AgentService['actions'], 'submitMessage' | 'speak' | 'stopSpeaking'> }
}

/** What is seen while the gallery itself is on its way, or if it does not come. On a phone it hides the message box. */
function Frame({ children }: { children?: ReactNode }) {
  const notice = useAnswerNotice()
  return (
    <section className="gallery" aria-label="Gallery" aria-busy={!children}>
      <header>
        <h2>Gallery</h2>
        <AiLabel notice={notice} />
        <button type="button" className="gallery-close" aria-label="Close the gallery" onClick={closeGallery}>
          <X size={18} aria-hidden />
        </button>
      </header>
      {children}
    </section>
  )
}

const Offline = () => (
  <Frame>
    <div className="gallery-body">
      <p role="alert">The gallery could not be loaded. Check your connection, then open this page again.</p>
    </div>
  </Frame>
)

/** Most visits never open it, so it comes in a file of its own. */
const Panel = lazy(() =>
  import('./GalleryPanel').catch((error) => {
    console.warn('[gallery] could not be loaded:', error)
    return { default: Offline }
  })
)

/**
 * Everything the app can do, beside the avatar: a column on a wide screen, a sheet over the lower half on a phone.
 * Goes next to the element that holds the avatar, so that the two share the page.
 */
export function Gallery(props: GalleryProps) {
  const [{ open }] = useSimpleStore(GalleryState)
  useEffect(() => {
    GalleryState.set((prev) => ({ ...prev, here: true }))
    return () => GalleryState.set((prev) => ({ ...prev, here: false }))
  }, [])
  if (!open) return null
  return (
    <Suspense fallback={<Frame />}>
      <Panel {...props} />
    </Suspense>
  )
}

/** Opens the gallery from the corner of the page. */
export function GalleryButton() {
  const [{ open }] = useSimpleStore(GalleryState)
  const button = useRef<HTMLButtonElement>(null)
  const was = useRef(open)
  useEffect(() => {
    // The part that had the focus has gone with the gallery.
    if (was.current && !open && document.activeElement === document.body) button.current?.focus()
    was.current = open
  }, [open])
  if (open) return null
  return (
    <div className="gallery-bar">
      <button ref={button} type="button" aria-label="Open the gallery" onClick={() => openGallery()}>
        <LayoutGrid size={16} aria-hidden />
        <span>Gallery</span>
      </button>
    </div>
  )
}

/** A row of the settings that opens the gallery, on a page that has a place for it. */
export function GalleryRow({ style, onOpen }: { style: CSSProperties; onOpen: () => void }) {
  const [{ here }] = useSimpleStore(GalleryState)
  if (!here) return null
  return (
    <button
      type="button"
      style={style}
      onClick={() => {
        openGallery()
        onOpen()
      }}
    >
      Gallery of people, moves, voices and scenes
      <ChevronRight size={16} aria-hidden />
    </button>
  )
}
