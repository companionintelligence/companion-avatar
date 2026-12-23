import { ROCKETBOX_CREDIT, ROCKETBOX_LICENCE } from './rocketboxCreditText'

/** The credit for the Rocketbox avatars, with their licence text, under the avatar picker. */
export function RocketboxCredits() {
  return (
    <div style={{ display: 'grid', gap: 4, fontSize: 11, lineHeight: 1.45, opacity: 0.8 }}>
      <p style={{ margin: 0 }}>{ROCKETBOX_CREDIT}</p>
      <details>
        <summary style={{ padding: '0.9rem 0', cursor: 'pointer' }}>MIT licence text</summary>
        <pre
          style={{
            margin: 0,
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            fontSize: 10,
            userSelect: 'text'
          }}
        >
          {ROCKETBOX_LICENCE}
        </pre>
      </details>
    </div>
  )
}
