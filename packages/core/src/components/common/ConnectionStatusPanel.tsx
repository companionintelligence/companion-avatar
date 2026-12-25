import type { ActivationState, LLMProvider } from '../../services/llm/config/llmConfig'
import { activationStateLabel, type ConnectionTarget } from '../../services/connection/connectionHealth'
import { useConnectionCheck } from '../../services/connection/useConnectionCheck'
import { sheetButtonStyle } from './sheetStyles'

interface ConnectionStatusPanelProps {
  activationState: ActivationState
  provider: LLMProvider
  target?: ConnectionTarget
  onActivationStateChange?: (state: ActivationState) => void
}

/**
 * Whether chat, memory and voice can be reached, with a button to find out. What it found is about one server: give
 * it another `key` when the provider or the address changes.
 */
export const ConnectionStatusPanel = ({
  activationState,
  provider,
  target,
  onActivationStateChange
}: ConnectionStatusPanelProps) => {
  const { healthState, health, healthError, checkConnection } = useConnectionCheck(
    provider,
    onActivationStateChange,
    target
  )
  const checking = healthState === 'checking'
  return (
    <div
      style={{
        padding: '0.75rem',
        borderRadius: 'var(--radius-md)',
        border: '0.0625rem solid var(--border)',
        background: 'color-mix(in srgb, var(--popover) 75%, transparent)',
        fontSize: '0.8rem',
        color: 'var(--muted-foreground)'
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.5rem 0.75rem',
          marginBottom: '0.5rem'
        }}
      >
        <div style={{ flex: '1 1 8.5rem' }}>
          <h3 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600, color: 'var(--card-foreground)' }}>
            Connection check
          </h3>
          Can chat, memory and voice be reached?
        </div>
        <button
          type="button"
          onClick={() => {
            if (!checking) void checkConnection()
          }}
          // Off by `disabled` it would drop the focus it was pressed with.
          aria-disabled={checking}
          style={{ ...sheetButtonStyle, padding: '0.5rem 0.75rem', opacity: checking ? 0.65 : 1 }}
        >
          {checking ? 'Checking…' : 'Check connection'}
        </button>
      </div>
      <div role="status">
        <div style={{ marginBottom: '0.35rem' }}>Session: {activationStateLabel(activationState)}</div>
        {healthState === 'idle' && 'Not checked yet.'}
        {checking && 'Checking the configured services…'}
        {healthState === 'healthy' && 'Chat and voice are reachable.'}
        {healthState === 'degraded' &&
          'Chat is connected. Server speech is unavailable. Device voices can still work.'}
        {healthState === 'error' && (healthError || 'Chat is unreachable. Check the service and try again.')}
        {healthState === 'demo' && 'Scripted replies: there is no server to check.'}
        {health && (
          <div style={{ display: 'grid', gap: '0.2rem', marginTop: '0.45rem' }}>
            <div>Chat: {health.reachable ? 'reachable' : 'unreachable'}</div>
            <div>
              Memory:{' '}
              {health.memory
                ? health.memory.configured
                  ? health.memory.reachable
                    ? 'connected'
                    : 'configured but unreachable'
                  : 'not configured'
                : 'not reported'}
            </div>
            <div>
              Voice: {health.tts ? (health.tts.reachable ? 'reachable' : 'unreachable') : 'not reported'}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
