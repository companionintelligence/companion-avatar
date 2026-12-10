import { useEffect, useRef, type CSSProperties } from 'react'

import {
  answerConsent,
  registerConsentPresenter,
  SYSTEM_SPEECH_ID,
  useConsentState,
  type ConsentQuestion
} from '../../services/consent/remoteConsent'
import { useVisibleViewportInsets } from '../../utils/useVisibleViewportInsets'
import { sheetButtonStyle, sheetCardStyle, sheetOverlayStyle, sheetPrimaryButtonStyle } from './sheetStyles'

/** The words of a question: who gets what, and what to expect of them. */
function wording({ destination, kind }: ConsentQuestion) {
  const { id, name } = destination
  const operator = 'Whoever runs that server decides what happens to it. It may keep it or pass it to an AI provider.'

  // Never asked on iOS, where the system's own alert does (askedByIOS).
  if (id === SYSTEM_SPEECH_ID) {
    return {
      title: `Send your voice to ${name}?`,
      lead: 'Voice input uses your device’s speech recognition to turn what you say into text. It sends:',
      items: [`Audio from your microphone while you speak, to ${name}`],
      after: 'Companion Avatar does not record or keep the audio. You can type instead.',
      refuse: 'Not now'
    }
  }
  if (kind === 'audio') {
    return {
      title: `Send your voice to ${name}?`,
      lead: `To turn your speech into text, Companion Avatar sends this to the server at ${name}:`,
      items: ['A recording of what you say while the microphone is on'],
      after: operator,
      refuse: 'Don’t send'
    }
  }
  if (kind === 'speech') {
    return {
      title: `Send replies to ${name}?`,
      lead: `To speak the replies, Companion Avatar sends this to the server at ${name}:`,
      items: ['The text of each reply'],
      after: operator,
      refuse: 'Don’t send'
    }
  }
  return {
    title: `Send your chat to ${name}?`,
    lead: `To get replies, Companion Avatar sends this to the server at ${name}:`,
    items: [
      'What you type, and the text of what you say',
      'The earlier messages of this conversation, and the app’s instructions to the model',
      'The model name, if you set one, and with a proxy a random conversation ID'
    ],
    after: operator,
    refuse: 'Don’t send'
  }
}

const textStyle: CSSProperties = { fontSize: '0.9rem', lineHeight: 1.5, margin: '0 0 0.75rem' }

function ConsentCard({ question }: { question: ConsentQuestion }) {
  const overlayRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const hiddenRows = useVisibleViewportInsets(overlayRef)
  const { title, lead, items, after, refuse } = wording(question)
  const unencrypted = /^(http|ws):/.test(question.destination.id)

  // Takes focus, which also puts away a keyboard that would cover the buttons.
  useEffect(() => dialogRef.current?.focus(), [])

  return (
    <div
      ref={overlayRef}
      style={{ ...sheetOverlayStyle(1400), paddingTop: hiddenRows?.top ?? 0, paddingBottom: hiddenRows?.bottom ?? 0 }}
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="consent-sheet-title"
        aria-describedby="consent-sheet-body"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') answerConsent(false)
        }}
        style={sheetCardStyle}
      >
        <h2 id="consent-sheet-title" style={{ fontSize: '1.1rem', margin: '0 0 0.75rem', overflowWrap: 'anywhere' }}>
          {title}
        </h2>
        {/* Scrolls on its own, so the buttons below stay on screen. Focusable, to scroll it from a keyboard. */}
        <div
          id="consent-sheet-body"
          role="region"
          aria-label="What is sent"
          tabIndex={0}
          style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', overflowWrap: 'anywhere' }}
        >
          <p style={textStyle}>{lead}</p>
          <ul style={{ ...textStyle, paddingLeft: '1.1rem' }}>
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p style={textStyle}>{after}</p>
          {unencrypted && (
            <p style={textStyle}>
              <strong>This address is not encrypted, so others on the network could read what is sent.</strong>
            </p>
          )}
          <p style={{ ...textStyle, color: 'var(--muted-foreground)' }}>You can withdraw this in Settings.</p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end', marginTop: '0.75rem' }}>
          <button type="button" onClick={() => answerConsent(false)} style={sheetButtonStyle}>
            {refuse}
          </button>
          <button type="button" onClick={() => answerConsent(true)} style={sheetPrimaryButtonStyle}>
            Allow
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * Asks before anything the person types or says leaves the app (remoteConsent.ts). Mount it once,
 * above everything else. While none is mounted, nothing that needs a yes is sent.
 */
export const ConsentSheet = () => {
  const { question } = useConsentState()
  useEffect(() => registerConsentPresenter(), [])
  if (!question) return null
  return <ConsentCard key={`${question.destination.id} ${question.kind}`} question={question} />
}
