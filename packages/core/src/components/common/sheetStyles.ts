/** The look shared by the modal sheets (consent and report), matching the Settings card. */
import type { CSSProperties } from 'react'

export const sheetOverlayStyle = (zIndex: number): CSSProperties => ({
  // The whole window, with the gallery that stands beside the avatar.
  position: 'fixed',
  inset: 0,
  boxSizing: 'border-box',
  zIndex,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--xr-scrim-bg)',
  backdropFilter: 'var(--xr-scrim-filter)'
})

export const sheetCardStyle: CSSProperties = {
  boxSizing: 'border-box',
  width: '24rem',
  maxWidth: '92vw',
  maxHeight: 'calc(100% - 2rem - env(safe-area-inset-top) - env(safe-area-inset-bottom))',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  padding: '1.25rem',
  borderRadius: 'var(--radius-xl)',
  background: 'var(--card)',
  border: '0.0625rem solid var(--xr-glass-border)',
  boxShadow: 'var(--xr-elevation)',
  color: 'var(--card-foreground)',
  outline: 'none'
}

export const sheetButtonStyle: CSSProperties = {
  background: 'transparent',
  // --border is nearly invisible on the card; a button has to read as one.
  border: '0.0625rem solid color-mix(in srgb, var(--card-foreground) 35%, transparent)',
  color: 'var(--card-foreground)',
  minHeight: '2.75rem',
  padding: '0.55rem 1rem',
  borderRadius: 'var(--radius-md)',
  fontFamily: 'inherit',
  fontSize: '0.9rem',
  cursor: 'pointer'
}

export const sheetPrimaryButtonStyle: CSSProperties = {
  ...sheetButtonStyle,
  background: 'var(--primary)',
  border: '0.0625rem solid var(--primary)',
  color: 'var(--primary-foreground)',
  fontWeight: 600
}
