import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'

interface ToggleButtonProps {
  isVisible: boolean
  onToggle: () => void
  label: string
  position: 'left' | 'right' | 'bottom-left'
  isMobile?: boolean
  /** How far from the edge a button on the left goes while its panel is open. */
  panelWidth?: { mobile: string; desktop: string }
}

/** Shows and hides a panel. Its look and its corner of the page are in globals.css. */
export const ToggleButton = ({ isVisible, onToggle, label, position, isMobile = false, panelWidth }: ToggleButtonProps) => {
  // Collapsed, the arrow points to where the panel opens. Expanded, it points back to the edge it goes to.
  const [open, collapse] = {
    'bottom-left': [ChevronUp, ChevronDown],
    left: [ChevronRight, ChevronLeft],
    right: [ChevronLeft, ChevronRight]
  }[position]
  const Icon = isVisible ? collapse : open
  const edge = position === 'left' && isVisible && panelWidth

  return (
    <button
      type="button"
      className="panel-toggle"
      data-corner={position}
      onClick={onToggle}
      aria-label={`${isVisible ? 'Hide' : 'Show'} ${label}`}
      aria-expanded={isVisible}
      style={edge ? { left: isMobile ? edge.mobile : edge.desktop } : undefined}
    >
      <Icon size={20} aria-hidden />
      {!isVisible && <span>{label}</span>}
    </button>
  )
}
