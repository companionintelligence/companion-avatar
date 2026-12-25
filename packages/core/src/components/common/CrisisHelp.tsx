import { useRef, type CSSProperties } from 'react'

import { closeCrisisHelp, useCrisisHelp } from '../../services/crisis/crisisHelp'
import { openInAppBrowser } from '../../utils/inAppBrowser'
import { useVisibleViewportInsets } from '../../utils/useVisibleViewportInsets'
import { sheetButtonStyle, sheetPrimaryButtonStyle } from './sheetStyles'

const linkStyle: CSSProperties = {
  boxSizing: 'border-box',
  flex: '1 1 auto',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  textDecoration: 'none'
}

/**
 * The card. It is not modal and takes no focus: the conversation goes on around it, and it stays until it is closed.
 *
 * Nothing in here has an id, a class, a label or a title. Error reports list the elements that were clicked before the
 * error, by exactly those names (apps/web/src/lib/telemetry.ts), and a report must not say that this card was open.
 */
function Card() {
  const layerRef = useRef<HTMLDivElement>(null)
  // With the on-screen keyboard open the page's top may be out of sight, and the card has to be seen. Otherwise it
  // hangs below the logo, and higher on a short screen, so that the field to type in stays free.
  const hiddenRows = useVisibleViewportInsets(layerRef)
  return (
    <div
      ref={layerRef}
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
        pointerEvents: 'none'
      }}
    >
      <div
        role="alert"
        style={{
          pointerEvents: 'auto',
          boxSizing: 'border-box',
          width: 'min(32rem, calc(100% - 2rem))',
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
        <h2 style={{ margin: '0 0 0.375rem', fontSize: '1rem', lineHeight: 1.3 }}>
          If you are thinking about suicide or hurting yourself, you can talk to someone now.
        </h2>
        <p style={{ margin: '0 0 0.625rem', fontSize: '0.9rem', lineHeight: 1.4 }}>
          In the US and Canada, call or text 988, any time, free. If someone is in danger right now, call 911. Anywhere
          else, find a helpline at findahelpline.com.
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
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
          <button type="button" onClick={closeCrisisHelp} style={{ ...sheetButtonStyle, flex: '1 1 auto' }}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Where to find help, shown by the app itself when the person says that they may kill or hurt themselves, whatever the
 * model answers and also when it cannot be reached (services/crisis/crisisHelp.ts). Mount it once in every app shell.
 */
export const CrisisHelp = () => (useCrisisHelp() ? <Card /> : null)
