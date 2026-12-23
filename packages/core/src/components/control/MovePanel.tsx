import { useSimpleStore } from '@hexafield/simple-store/react'
import type { Stage } from '@ci-avatar/engine/walk'
import { Footprints, Square, X } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type WheelEvent } from 'react'

import { StageState, commandsFor, direct, type StageStatus } from '../../services/stage'

interface MovePanelProps {
  /** What the avatar answers to. */
  name?: string
  /** What there is in the scene to walk to and sit on. */
  stage: Pick<Stage, 'things' | 'seats'>
  open: boolean
  onOpenChange: (open: boolean) => void
}

type Tab = 'walk' | 'show' | 'gestures'
const titles: Record<Tab, string> = { walk: 'Walk', show: 'Show me', gestures: 'Gestures' }

/**
 * Buttons for where the avatar goes and what its body does: a toggle in the corner of the page, and a strip under the
 * message box. Everything here can also be typed, said, or done by tapping the floor. Each row of buttons starts with
 * words that say so, and stopping is one tap away whether the strip is open or not.
 */
export function MovePanel({ name, stage, open, onOpenChange }: MovePanelProps) {
  const [status] = useSimpleStore(StageState) as [StageStatus, unknown]
  const [tab, setTab] = useState<Tab>('walk')
  const id = useId()
  const tabs = useRef<HTMLDivElement>(null)
  const strip = useRef<HTMLElement>(null)
  // The message box stands on the strip, and some moves have more rows of buttons than others.
  useLayoutEffect(() => {
    const page = strip.current?.parentElement
    if (!strip.current || !page) return
    const size = new ResizeObserver(([{ target }]) => {
      page.style.setProperty('--strip-height', `${(target as HTMLElement).offsetHeight}px`)
    })
    size.observe(strip.current)
    return () => size.disconnect()
  }, [open, status.ready])
  if (!status.ready) return null

  const commands = commandsFor(stage, status)
  const shown = (Object.keys(titles) as Tab[]).filter((key) => commands[key].length)
  const current = shown.includes(tab) ? tab : 'walk'
  const lead = {
    walk: 'Tap the floor, or',
    show: name ? `${name} can show you` : 'See',
    gestures: name ? `Ask ${name} to` : 'Ask for'
  }[current]

  // One stop in the tab order, and the arrows move between the tabs. They must not also walk the avatar.
  const arrows = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    event.preventDefault()
    event.stopPropagation()
    const next = shown[(shown.indexOf(current) + step + shown.length) % shown.length]
    setTab(next)
    tabs.current?.querySelector<HTMLElement>(`[data-tab="${next}"]`)?.focus()
  }
  // A mouse wheel has no sideways turn, and the row is wider than the page.
  const sideways = ({ currentTarget, deltaX, deltaY }: WheelEvent) => {
    if (Math.abs(deltaY) > Math.abs(deltaX)) currentTarget.scrollLeft += deltaY
  }
  const stop = status.busy && (
    <button type="button" className="move-stop" aria-label="Stop" onClick={() => direct({ do: 'stop' })}>
      <Square size={12} fill="currentColor" aria-hidden />
      <span>Stop</span>
    </button>
  )

  return (
    <>
      <div className="move-bar">
        {!open && stop}
        <button
          type="button"
          className="move-toggle"
          aria-expanded={open}
          aria-controls={open ? id : undefined}
          aria-label={open ? 'Hide moves' : 'Show moves'}
          onClick={() => onOpenChange(!open)}
        >
          {open ? <X size={16} aria-hidden /> : <Footprints size={16} aria-hidden />}
          <span>Move</span>
        </button>
      </div>
      {open && (
        <section ref={strip} id={id} className="move-panel" aria-label={name ? `Move ${name}` : 'Move the avatar'}>
          <div role="tablist" aria-label="Kinds of move" ref={tabs} onKeyDown={arrows}>
            {shown.map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`${id}-${key}`}
                data-tab={key}
                aria-selected={key === current}
                aria-controls={`${id}-commands`}
                tabIndex={key === current ? 0 : -1}
                onClick={() => setTab(key)}
              >
                {titles[key]}
              </button>
            ))}
          </div>
          <div
            key={current}
            role="tabpanel"
            id={`${id}-commands`}
            aria-labelledby={`${id}-${current}`}
            className="move-commands"
            onWheel={sideways}
          >
            <span>{lead}</span>
            {commands[current].map(({ id: key, label, say, actions }) => (
              <button key={key} type="button" title={`Or say “${say}”`} onClick={() => direct(actions)}>
                {label}
              </button>
            ))}
          </div>
          {stop}
        </section>
      )}
      <span role="status" className="move-status">
        {status.busy ? status.text : ''}
      </span>
    </>
  )
}
