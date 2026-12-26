import { useSimpleStore } from '@hexafield/simple-store/react'
import { useRef } from 'react'

import { SafetyState } from '../../services/safety/aiNotice'
import { SAFETY_PAGE_URL } from '../../services/safety/crisisLines'
import { openInAppBrowser } from '../../utils/inAppBrowser'
import { useVisibleViewportInsets } from '../../utils/useVisibleViewportInsets'
import { CrisisLines, EmergencyNumbers } from './Helplines'
import { sheetButtonStyle, sheetCardStyle, sheetOverlayStyle } from './sheetStyles'
import { useModal, usePressBeside } from './useModal'

interface SafetySheetProps {
  characterName?: string
  /** The replies were written in advance: no model is connected. */
  scripted: boolean
}

/**
 * What the avatar is, and what the app does for somebody in danger. Open it from About this session in Chat,
 * the gallery notice, Settings or the card with the first numbers (CrisisHelp).
 */
function SafetyCard({
  characterName = 'The avatar',
  scripted,
  onClose
}: SafetySheetProps & { onClose: () => void }) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const hiddenRows = useVisibleViewportInsets(overlayRef)
  useModal(dialogRef, onClose)

  return (
    <div
      ref={overlayRef}
      // As in CrisisHelp: an error report may not say that this was open, or which number was pressed.
      data-private
      style={{
        ...sheetOverlayStyle(1350),
        paddingTop: hiddenRows?.top ?? 0,
        paddingBottom: hiddenRows?.bottom ?? 0
      }}
      {...usePressBeside(onClose)}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="safety-sheet-title"
        tabIndex={-1}
        className="sheet safety-sheet"
        style={sheetCardStyle}
      >
        <h2 id="safety-sheet-title">{characterName} is not a person</h2>
        <div role="region" aria-label="About the avatar" tabIndex={0}>
          {scripted ? (
            <p>
              This is a computer character. Its replies were written in advance, and no AI model answers you.
            </p>
          ) : (
            <p>
              This is a computer character, and an AI model writes its replies. They can be wrong, so do not
              rely on them for your health, money or safety. If a reply is harmful, press Report under it in
              the chat.
            </p>
          )}
          <p>AI companions may not be suitable for some people under 18.</p>
          <h3>If you think of hurting yourself</h3>
          <p>Please talk to a person. These lines answer day and night.</p>
          <CrisisLines />
          <h3>If somebody is in danger right now</h3>
          <EmergencyNumbers />
          <h3>What this app does</h3>
          <p>
            It looks for messages about suicide, self-harm, eating disorders and emergencies, and shows a card
            with numbers to call. In the chat it also answers them itself, before any AI model does. It
            understands English, and for suicide and self-harm Spanish too, and it misses many. It cannot call
            anybody, and it tells nobody.
          </p>
          <p>
            While an AI model answers in the chat, the avatar says at the start and every hour that it is an AI.
          </p>
          <p>
            <a href={SAFETY_PAGE_URL} target="_blank" rel="noopener noreferrer" onClick={openInAppBrowser}>
              More about this, and the numbers to send on
            </a>
          </p>
        </div>
        <div className="sheet-buttons">
          <button type="button" onClick={onClose} style={sheetButtonStyle}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

/** Mount it once, above everything else. */
export const SafetySheet = (props: SafetySheetProps) => {
  const [{ open }, set] = useSimpleStore(SafetyState)
  return open ? <SafetyCard {...props} onClose={() => set({ open: false })} /> : null
}
