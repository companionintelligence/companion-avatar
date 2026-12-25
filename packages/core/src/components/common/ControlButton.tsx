import React from 'react'

import { Tooltip } from './Tooltip'

interface ControlButtonProps {
  /** On or off, for a button that is a switch. Leave it out for any other. */
  isActive?: boolean
  onClick: () => void
  children: React.ReactNode
  tooltipContent?: string
  tooltipPosition?: 'top' | 'bottom' | 'left' | 'right'
  disabled?: boolean
  size?: number
  /**
   * Accessible name for the button. Icon-only controls (lucide glyphs) have no
   * text node, so this is what screen readers announce. Falls back to the
   * tooltip content when omitted.
   */
  ariaLabel?: string
}

export const ControlButton = ({
  isActive,
  onClick,
  children,
  tooltipContent,
  tooltipPosition = 'top',
  disabled = false,
  size = 44,
  ariaLabel
}: ControlButtonProps) => {
  const buttonElement = (
    <button
      type="button"
      className="control-button"
      onClick={onClick}
      disabled={disabled}
      aria-label={ariaLabel ?? tooltipContent}
      aria-description={ariaLabel && tooltipContent}
      aria-pressed={isActive}
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      {children}
    </button>
  )

  // If tooltip content is provided, wrap the button with tooltip
  if (tooltipContent) {
    return (
      <Tooltip content={tooltipContent} position={tooltipPosition}>
        {buttonElement}
      </Tooltip>
    )
  }

  // Otherwise return just the button
  return buttonElement
}
