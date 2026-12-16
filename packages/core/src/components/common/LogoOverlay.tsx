interface LogoOverlayProps {
  logoSrc?: string
}

/**
 * The Companion Intelligence banner at the top of the screen: the current brand file (ci-logo-color-banner.svg, the one
 * ci.computer uses), on its own with no box around it.
 */
export const LogoOverlay = ({ logoSrc = '/assets/ci-logo-color-banner.svg' }: LogoOverlayProps) => {
  return (
    <div
      style={{
        position: 'absolute',
        top: 'env(safe-area-inset-top)',
        left: 0,
        right: 0,
        zIndex: 1002,
        padding: 'clamp(14px, 2.4vw, 24px)',
        display: 'flex',
        justifyContent: 'center',
        pointerEvents: 'none'
      }}
    >
      <img
        style={{
          width: 'clamp(110px, 12vw, 170px)',
          height: 'auto',
          maxWidth: '100%',
          filter: 'drop-shadow(0 1px 2px rgba(0, 0, 0, 0.35))',
          pointerEvents: 'none'
        }}
        src={logoSrc}
        alt="Companion Intelligence"
      />
    </div>
  )
}
