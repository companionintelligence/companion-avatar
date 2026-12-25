interface LogoOverlayProps {
  logoSrc?: string
}

/**
 * The Companion Intelligence banner at the top of the screen, on its own with no box around it: the brand's current file
 * for dark backgrounds, as on ci.computer. The colours of the other one are lost in front of the machine room's ceiling.
 */
export const LogoOverlay = ({ logoSrc = '/assets/ci-logo-white-banner.svg' }: LogoOverlayProps) => {
  return (
    <div
      className="logo-overlay"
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
          // Keeps the white letters apart from the lamps they can stand in front of.
          filter: 'drop-shadow(0 0 1px rgba(0, 0, 0, 0.6)) drop-shadow(0 1px 3px rgba(0, 0, 0, 0.5))',
          pointerEvents: 'none'
        }}
        src={logoSrc}
        alt="Companion Intelligence"
      />
    </div>
  )
}
