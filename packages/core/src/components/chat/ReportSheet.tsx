import { useEffect, useRef, useState, type CSSProperties } from 'react'

import { SUPPORT_URL } from '../../config/links'
import {
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  sendReport,
  type Report,
  type ReportDestination,
  type ReportReason
} from '../../services/report/reportReply'
import { openInAppBrowser } from '../../utils/inAppBrowser'
import { useVisibleViewportInsets } from '../../utils/useVisibleViewportInsets'
import { sheetButtonStyle, sheetCardStyle, sheetOverlayStyle, sheetPrimaryButtonStyle } from '../common/sheetStyles'
import { useModal } from '../common/useModal'

interface ReportSheetProps {
  /** The reply being reported, as the chat shows it. */
  reply: string
  /** Where the report goes, or null when it can go nowhere (see reportDestination). */
  destination: ReportDestination | null
  /** True when a server is set up but takes no reports, such as Ollama used directly. */
  serverTakesNoReports?: boolean
  /** The person confirmed: hide the reply, whatever happens to the delivery. */
  onHide: () => void
  onClose: () => void
  send?: (destination: ReportDestination, report: Report) => Promise<void>
}

type Step = 'form' | 'sending' | 'sent' | 'failed' | 'hidden'

const textStyle: CSSProperties = { fontSize: '0.85rem', lineHeight: 1.5, margin: '0 0 0.75rem' }

export const ReportSheet = ({
  reply,
  destination,
  serverTakesNoReports = false,
  onHide,
  onClose,
  send = sendReport
}: ReportSheetProps) => {
  const overlayRef = useRef<HTMLDivElement>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const hiddenRows = useVisibleViewportInsets(overlayRef)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [note, setNote] = useState('')
  const [step, setStep] = useState<Step>('form')
  // Kept from the moment of opening: the chat stops showing the reply once it is hidden.
  const [quoted] = useState(reply)

  useModal(dialogRef, onClose)
  // The button that was pressed goes with its step, and the focus with it.
  useEffect(() => dialogRef.current?.focus(), [step])

  const deliver = async () => {
    if (!destination || !reason) return
    setStep('sending')
    try {
      await send(destination, { reason, note, reply: quoted })
      setStep('sent')
    } catch {
      setStep('failed')
    }
  }

  const confirm = () => {
    onHide()
    if (destination) void deliver()
    else setStep('hidden')
  }

  let delivery: string
  if (destination) {
    delivery = `The reply, your reason and your note are sent to ${destination.host}, ${destination.description ?? 'the server you set up'}. The reply is then hidden on this device.`
  } else if (serverTakesNoReports) {
    delivery =
      'The server you set up takes no reports, so this one is not sent to anyone. The reply is hidden on this device.'
  } else {
    delivery = 'No server is set up, so this report is not sent to anyone. The reply is hidden on this device.'
  }

  // At every step, so the developer can be reached with no server set up and when sending fails. It
  // scrolls with the rest: fixed above the buttons, it pushed them off a short screen.
  const contact = (
    <p style={textStyle}>
      To reach the developer, Companion Intelligence, visit{' '}
      <a
        href={SUPPORT_URL}
        target="_blank"
        rel="noopener noreferrer"
        onClick={openInAppBrowser}
        style={{ color: 'inherit', textDecoration: 'underline' }}
      >
        ci.computer/support
      </a>
      .
    </p>
  )

  return (
    <div
      ref={overlayRef}
      style={{ ...sheetOverlayStyle(1350), paddingTop: hiddenRows?.top ?? 0, paddingBottom: hiddenRows?.bottom ?? 0 }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-sheet-title"
        tabIndex={-1}
        className="sheet"
        style={sheetCardStyle}
      >
        <h2 id="report-sheet-title" style={{ fontSize: '1.1rem', margin: '0 0 0.75rem' }}>
          Report this reply
        </h2>

        {/* Scrolls on its own, so the buttons below stay on screen. Focusable, to scroll it from a keyboard. */}
        <div role="region" aria-label="Report details" tabIndex={0} style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto' }}>
          {/* First in the form, so it is in view as the sheet opens. */}
          {step === 'form' && contact}
          {step === 'form' ? (
            <>
              <blockquote
                style={{
                  ...textStyle,
                  padding: '0.5rem 0.75rem',
                  borderLeft: '0.1875rem solid var(--border)',
                  color: 'var(--muted-foreground)',
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden'
                }}
              >
                {quoted}
              </blockquote>

              <fieldset style={{ border: 'none', padding: 0, margin: '0 0 0.75rem' }}>
                <legend style={{ fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.25rem', padding: 0 }}>
                  Reason
                </legend>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(10rem, 1fr))' }}>
                  {REPORT_REASONS.map((option) => (
                    <label
                      key={option.id}
                      style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minHeight: '2.75rem', fontSize: '0.85rem' }}
                    >
                      <input
                        type="radio"
                        name="report-reason"
                        value={option.id}
                        checked={reason === option.id}
                        onChange={() => setReason(option.id)}
                        style={{ accentColor: 'var(--primary)' }}
                      />
                      {option.label}
                    </label>
                  ))}
                </div>
              </fieldset>

              <label htmlFor="report-note" style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600 }}>
                Note (optional)
              </label>
              <textarea
                id="report-note"
                rows={3}
                maxLength={REPORT_NOTE_MAX}
                value={note}
                onChange={(event) => setNote(event.target.value)}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  margin: '0.35rem 0 0.75rem',
                  padding: '0.5rem 0.7rem',
                  borderRadius: 'var(--radius-md)',
                  border: '0.0625rem solid var(--input)',
                  background: 'var(--popover)',
                  color: 'var(--popover-foreground)',
                  fontFamily: 'inherit',
                  // 16px keeps iOS from zooming the page when the field takes focus.
                  fontSize: '1rem',
                  resize: 'vertical'
                }}
              />
              <p style={textStyle}>{delivery}</p>
            </>
          ) : (
            <p role="status" style={textStyle}>
              {step === 'sending' && `Sending to ${destination?.host}…`}
              {step === 'sent' && `Report sent to ${destination?.host}. The reply is hidden.`}
              {step === 'failed' &&
                `The report could not be delivered to ${destination?.host}. The reply stays hidden on this device.`}
              {step === 'hidden' && 'The reply is hidden. Nothing was sent.'}
            </p>
          )}
          {step !== 'form' && contact}
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end', marginTop: '0.75rem' }}>
          {step === 'form' ? (
            <>
              <button type="button" onClick={onClose} style={sheetButtonStyle}>
                Cancel
              </button>
              <button
                type="button"
                onClick={confirm}
                disabled={!reason}
                style={{ ...sheetPrimaryButtonStyle, opacity: reason ? 1 : 0.5 }}
              >
                {destination ? 'Send report' : 'Hide reply'}
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onClose} style={sheetButtonStyle}>
                {step === 'failed' || step === 'sending' ? 'Close' : 'Done'}
              </button>
              {step === 'failed' && (
                <button type="button" onClick={() => void deliver()} style={sheetPrimaryButtonStyle}>
                  Try again
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
