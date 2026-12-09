import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { useVisibleViewportInsets } from '../../utils/useVisibleViewportInsets'
import { licenceDocuments, type LicenceDocument } from './licenceDocuments'
import { sheetButtonStyle, sheetCardStyle, sheetOverlayStyle } from './sheetStyles'

const rowStyle: CSSProperties = {
  ...sheetButtonStyle,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: '0.75rem',
  width: '100%',
  textAlign: 'left'
}

interface Loaded {
  url: string
  text?: string
}

/** The licences and notices, read from the app's own files: a list, then one document at a time. */
export function LicencesSheet({ onClose, documents = licenceDocuments() }: { onClose: () => void; documents?: LicenceDocument[] }) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const hiddenRows = useVisibleViewportInsets(overlayRef)
  const [open, setOpen] = useState<LicenceDocument | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)

  useEffect(() => dialogRef.current?.focus(), [open])

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    fetch(open.url, { signal: controller.signal })
      .then(async (response) => {
        const text = await response.text()
        // A missing file can come back as the app's own page, which is not the document.
        if (!response.ok || /^\s*<!doctype html/i.test(text)) throw new Error('missing')
        setLoaded({ url: open.url, text })
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ url: open.url })
      })
    return () => controller.abort()
  }, [open])

  const current = open && loaded?.url === open.url ? loaded : null

  return (
    <div
      ref={overlayRef}
      style={{ ...sheetOverlayStyle(1350), paddingTop: hiddenRows?.top ?? 0, paddingBottom: hiddenRows?.bottom ?? 0 }}
      onClick={(event) => {
        // A tap beside the card closes this sheet only, not Settings underneath it.
        event.stopPropagation()
        onClose()
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="licences-sheet-title"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.key === 'Escape' && onClose()}
        style={{ ...sheetCardStyle, width: '42rem', height: open ? '100%' : undefined }}
      >
        <h2 id="licences-sheet-title" style={{ fontSize: '1.05rem', fontWeight: 700, margin: '0 0 0.75rem' }}>
          {open ? open.title : 'Licences and notices'}
        </h2>

        {open ? (
          <div key={open.url} role="region" aria-label={open.title} tabIndex={0} style={{ flex: '1 1 auto', minHeight: 0, overflow: 'auto' }}>
            {!current ? (
              <p role="status">Loading…</p>
            ) : current.text === undefined ? (
              <p role="alert">This build does not include this file.</p>
            ) : (
              <pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '0.72rem', lineHeight: 1.45, userSelect: 'text' }}>
                {current.text}
              </pre>
            )}
          </div>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '0.5rem', overflowY: 'auto', minHeight: 0 }}>
            {documents.map((item) => (
              <li key={item.url}>
                <button type="button" style={rowStyle} onClick={() => setOpen(item)}>
                  {item.title}
                  <ChevronRight size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '1rem' }}>
          {open && (
            <button type="button" style={sheetButtonStyle} onClick={() => setOpen(null)}>
              Back
            </button>
          )}
          <button type="button" style={sheetButtonStyle} onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
