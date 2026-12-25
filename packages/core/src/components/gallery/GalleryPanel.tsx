import { useSimpleStore } from '@hexafield/simple-store/react'
import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type FC, type KeyboardEvent, type RefObject } from 'react'

import { useAnswerNotice } from '../../services/llm/useModelAnswers'
import { StageState } from '../../services/stage'
import { AiLabel } from '../chat/AiLabel'
import type { GalleryProps } from './Gallery'
import { GalleryState, SECTIONS, closeGallery, showSection, type Section } from './galleryState'
import { MovesSection } from './MovesSection'
import { PeopleSection } from './PeopleSection'
import { SaySection } from './SaySection'
import { ScenesSection } from './ScenesSection'
import { VoicesSection } from './VoicesSection'

const sections: Record<Section, { title: string; Body: FC<GalleryProps> }> = {
  people: { title: 'People', Body: PeopleSection },
  moves: { title: 'Moves', Body: MovesSection },
  voices: { title: 'Voices', Body: VoicesSection },
  scenes: { title: 'Scenes', Body: ScenesSection },
  say: { title: 'Things to say', Body: SaySection }
}

/** Where Escape already means something else. */
const taken = 'input, textarea, select, [role="dialog"]'

interface GripProps {
  sheet: RefObject<HTMLElement | null>
  tall: boolean
  onTall: (tall: boolean) => void
}

/** What a phone's sheet is held by. A press turns it from half the page to most of it and back, and a drag does too. */
function Grip({ sheet, tall, onTall }: GripProps) {
  const held = useRef({ from: 0, height: 0, dragged: false })
  const settle = () => {
    const panel = sheet.current
    if (!panel || !held.current.dragged) return
    const share = panel.offsetHeight / window.innerHeight
    panel.style.height = panel.style.transition = ''
    if (share < 0.3) closeGallery()
    else onTall(share > 0.7)
  }
  return (
    <button
      type="button"
      className="gallery-grip"
      aria-label={tall ? 'Make the gallery smaller' : 'Make the gallery larger'}
      onPointerDown={({ currentTarget, pointerId, clientY }) => {
        currentTarget.setPointerCapture(pointerId)
        held.current = { from: clientY, height: sheet.current?.offsetHeight ?? 0, dragged: false }
      }}
      onPointerMove={({ clientY, buttons }) => {
        const grab = held.current
        const by = grab.from - clientY
        if (!buttons || !sheet.current || (!grab.dragged && Math.abs(by) < 6)) return
        grab.dragged = true
        sheet.current.style.transition = 'none'
        sheet.current.style.height = `${grab.height + by}px`
      }}
      onPointerUp={settle}
      onPointerCancel={settle}
      // The end of a drag counts as a click too. Only a key's click has no detail.
      onClick={({ detail }) => (!detail || !held.current.dragged) && onTall(!tall)}
    />
  )
}

export default function GalleryPanel(props: GalleryProps) {
  const [{ section, pressed }] = useSimpleStore(GalleryState)
  const [tall, setTall] = useState(false)
  const id = useId()
  const panel = useRef<HTMLElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const { Body } = sections[section]
  const notice = useAnswerNotice()

  useEffect(() => {
    if (pressed) tabs.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()
  }, [pressed])

  // Away from the gallery, Escape first stops an avatar that is on its way somewhere, or in a dance.
  useEffect(() => {
    const down = (event: globalThis.KeyboardEvent) => {
      const { busy, gesturing } = StageState.get()
      if (event.key !== 'Escape' || event.defaultPrevented || busy || gesturing) return
      if (event.target instanceof Element && event.target.closest(taken)) return
      event.preventDefault()
      closeGallery()
    }
    window.addEventListener('keydown', down)
    return () => window.removeEventListener('keydown', down)
  }, [])

  // One stop in the tab order, and the arrows move between the tabs.
  const arrows = (event: KeyboardEvent) => {
    const last = SECTIONS.length - 1
    const at = SECTIONS.indexOf(section)
    const to = {
      ArrowRight: at === last ? 0 : at + 1,
      ArrowLeft: at === 0 ? last : at - 1,
      Home: 0,
      End: last
    }[event.key]
    if (to === undefined) return
    event.preventDefault()
    showSection(SECTIONS[to])
    tabs.current?.querySelector<HTMLElement>(`[data-tab="${SECTIONS[to]}"]`)?.focus()
  }

  return (
    <section
      ref={panel}
      className="gallery"
      data-tall={tall}
      aria-label="Gallery"
      onKeyDown={(event) => {
        // The arrow keys scroll here. They must not also walk the avatar.
        if (event.key.startsWith('Arrow')) event.stopPropagation()
        if (event.key !== 'Escape') return
        event.preventDefault()
        closeGallery()
      }}
    >
      <header>
        <h2>Gallery</h2>
        <Grip sheet={panel} tall={tall} onTall={setTall} />
        {/* Seen where the gallery hides the message box, which has the same line. */}
        <AiLabel notice={notice} />
        <button type="button" className="gallery-close" aria-label="Close the gallery" onClick={closeGallery}>
          <X size={18} aria-hidden />
        </button>
      </header>
      <div role="tablist" aria-label="In the gallery" ref={tabs} onKeyDown={arrows}>
        {SECTIONS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`${id}-${key}`}
            data-tab={key}
            aria-selected={key === section}
            aria-controls={`${id}-body`}
            tabIndex={key === section ? 0 : -1}
            onClick={() => showSection(key)}
          >
            {sections[key].title}
          </button>
        ))}
      </div>
      <div
        key={section}
        role="tabpanel"
        id={`${id}-body`}
        aria-labelledby={`${id}-${section}`}
        className="gallery-body"
      >
        <Body {...props} />
      </div>
    </section>
  )
}
