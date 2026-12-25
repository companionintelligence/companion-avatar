import { useState } from 'react'

import { xrDiagnostics } from '../../services/telemetry/xrDiagnostics'

export function ErrorSharing() {
  const [enabled, setEnabled] = useState(() => xrDiagnostics?.sharing() ?? false)
  const [failed, setFailed] = useState(false)
  const client = xrDiagnostics
  if (!client) return null

  return (
    <section aria-label="Optional diagnostics" style={{ marginBottom: '1rem' }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minHeight: '48px', cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={enabled}
          aria-describedby="avatar-errors-description"
          onChange={(event) => {
            setFailed(!client.setSharing(event.currentTarget.checked))
            setEnabled(client.sharing())
          }}
        />
        Share error codes
      </label>
      <p id="avatar-errors-description" style={{ margin: 0, lineHeight: 1.5 }}>
        Optional. Sentry receives the app version, platform, error category, time, random event ID and network
        address. No conversations, camera images or raw logs. This setting takes effect immediately.
        {client.operatorManaged && ' Your server can block reports.'}
      </p>
      {failed && <p role="alert">Could not save this setting. Check that local storage is available.</p>}
    </section>
  )
}
