import { useSimpleStore } from '@hexafield/simple-store/react'
import { useRef, type CSSProperties, type MouseEvent } from 'react'

import {
  closeCrisisHelp,
  CRISIS_TEXT,
  EMERGENCY_TEXT,
  EMERGENCY_TITLE,
  talkTitle,
  useCrisisHelpFor
} from '../../services/crisis/crisisHelp'
import type { Danger } from '../../services/llm/config/urgentReply'
import { SafetyState } from '../../services/safety/aiNotice'
import { openInAppBrowser } from '../../utils/inAppBrowser'
import { useVisibleViewportInsets } from '../../utils/useVisibleViewportInsets'
import { EmergencyNumbers } from './Helplines'
import { sheetButtonStyle, sheetPrimaryButtonStyle } from './sheetStyles'

const titleStyle: CSSProperties = { margin: '0 0 0.375rem', fontSize: '1rem', lineHeight: 1.3 }
const textStyle: CSSProperties = { margin: '0 0 0.625rem', fontSize: '0.9rem', lineHeight: 1.4 }
const linkStyle: CSSProperties = {
  boxSizing: 'border-box',
  flex: '1 1 auto',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  textDecoration: 'none'
}

interface CrisisHelpProps {
  /** Opens the sheet with the numbers of more countries (SafetySheet), where the app has it. */
  onAllNumbers?: () => void
}

interface CardProps extends CrisisHelpProps {
  dangers: readonly Danger[]
  /** The sheet with all the numbers is open. The card stays behind it, unseen, so that the focus can go back to it. */
  aside: boolean
}

/** The card. It is not modal and takes no focus: the conversation goes on around it, and it stays until it is closed. */
function Card({ dangers, aside, onAllNumbers }: CardProps) {
  const layerRef = useRef<HTMLDivElement>(null)
  /** What had the focus before the person came to the card. */
  const before = useRef<HTMLElement>(null)
  const close = ({ detail }: MouseEvent) => {
    closeCrisisHelp()
    // For somebody at a keyboard. After a tap it would open the one of a phone.
    if (detail === 0) before.current?.focus()
  }
  // With the on-screen keyboard open the page's top may be out of sight, and the card has to be seen. Otherwise it
  // hangs below the logo, and higher on a short screen, so that the field to type in stays free.
  const hiddenRows = useVisibleViewportInsets(layerRef)
  const talk = talkTitle(dangers)
  return (
    <div
      ref={layerRef}
      // Error reports list what was clicked before the error. They leave out what carries this mark
      // (apps/web/src/lib/telemetry.ts), so none says that this card was open.
      data-private
      // A sheet that is open keeps the focus, but not from here (useModal.ts).
      data-above-sheets
      style={{
        position: 'absolute',
        inset: 0,
        boxSizing: 'border-box',
        paddingTop: hiddenRows
          ? `calc(max(${hiddenRows.top}px, env(safe-area-inset-top)) + 0.5rem)`
          : 'calc(env(safe-area-inset-top) + clamp(0.5rem, 50vh - 18rem, 5rem))',
        paddingBottom: hiddenRows?.bottom ?? 0,
        // Above every sheet: a question about where the chat may go must not hide it.
        zIndex: 1500,
        visibility: aside ? 'hidden' : undefined,
        pointerEvents: 'none'
      }}
      onFocus={({ currentTarget, relatedTarget }) => {
        // Coming back from the sheet with all the numbers is no new visit.
        if (relatedTarget && !currentTarget.contains(relatedTarget) && !relatedTarget.closest('[role="dialog"]'))
          before.current = relatedTarget as HTMLElement
      }}
    >
      <div
        role="alert"
        className="crisis-card"
        style={{
          pointerEvents: 'auto',
          maxHeight: '100%',
          margin: '0 auto',
          overflowY: 'auto',
          padding: '0.875rem',
          borderRadius: 'var(--radius-lg)',
          background: 'var(--card)',
          border: '0.0625rem solid var(--xr-glass-border)',
          boxShadow: 'var(--xr-elevation)',
          color: 'var(--card-foreground)'
        }}
      >
        {dangers.includes('emergency') && (
          <>
            <h2 style={titleStyle}>{EMERGENCY_TITLE}</h2>
            <EmergencyNumbers />
            <p style={textStyle}>{EMERGENCY_TEXT}</p>
          </>
        )}
        {talk && (
          <>
            <h2 style={titleStyle}>{talk}</h2>
            <p style={textStyle}>{CRISIS_TEXT}</p>
          </>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {talk && (
            <>
              <a href="tel:988" style={{ ...sheetPrimaryButtonStyle, ...linkStyle }}>
                Call 988
              </a>
              <a href="sms:988" style={{ ...sheetButtonStyle, ...linkStyle }}>
                Text 988
              </a>
              <a
                href="https://findahelpline.com"
                target="_blank"
                rel="noopener noreferrer"
                onClick={openInAppBrowser}
                style={{ ...sheetButtonStyle, ...linkStyle }}
              >
                findahelpline.com
              </a>
            </>
          )}
          {onAllNumbers && (
            <button type="button" onClick={onAllNumbers} style={{ ...sheetButtonStyle, flex: '1 1 auto' }}>
              All numbers
            </button>
          )}
          <button type="button" onClick={close} style={{ ...sheetButtonStyle, flex: '1 1 auto' }}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Where to find help, shown by the app itself when the person says that they may kill or hurt themselves, or that
 * somebody is in danger, whatever the model answers and also when it cannot be reached
 * (services/crisis/crisisHelp.ts). Mount it once in every app shell.
 */
export const CrisisHelp = (props: CrisisHelpProps) => {
  const dangers = useCrisisHelpFor()
  const [{ open }] = useSimpleStore(SafetyState)
  return dangers.length > 0 ? <Card {...props} dangers={dangers} aside={open} /> : null
}
