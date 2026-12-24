import { useSimpleStore } from '@hexafield/simple-store/react'
import { memo, useEffect } from 'react'
import { AvatarState } from './avatar/avatarState'

export const GraphicsFallback = memo(() => {
  // Whoever is chosen cannot be shown here, and the rest of the page has to know.
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  useEffect(() => {
    AvatarState.set((now) => ({ ...now, failedModel: selectedModel }))
  }, [selectedModel])
  return (
    <div style={{
      height: '100%',
      width: '100%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'linear-gradient(135deg, var(--background) 0%, var(--card) 100%)',
      color: '#f5f5f5',
      fontFamily: 'var(--font-sans, system-ui, -apple-system, sans-serif)'
    }}>
      <div style={{
        margin: '0 16px',
        maxWidth: '512px',
        width: '100%',
        borderRadius: '16px',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        background: 'rgba(255, 255, 255, 0.05)',
        backdropFilter: 'blur(12px)',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
        padding: '32px',
        textAlign: 'center'
      }}>
        <div style={{
          margin: '0 auto 16px',
          height: '48px',
          width: '48px',
          borderRadius: '50%',
          background: 'rgba(255, 255, 255, 0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'rgba(255, 255, 255, 0.8)',
          fontSize: '20px'
        }}>
          ⚠️
        </div>
        <h2 style={{
          fontSize: '20px',
          fontWeight: '600',
          marginBottom: '8px',
          color: '#f5f5f5'
        }}>
          WebGL unavailable
        </h2>
        <p style={{
          fontSize: '14px',
          color: '#d4d4d8',
          marginBottom: '16px',
          lineHeight: '1.5'
        }}>
          The 3D view could not start. You can still use text chat.
        </p>
        <button type="button" style={{ minHeight: 44, padding: '0 16px', cursor: 'pointer' }}
          onClick={() => window.location.reload()}>
          Reload app
        </button>
      </div>
    </div>
  )
})


