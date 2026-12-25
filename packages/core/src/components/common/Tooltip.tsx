import type { ReactNode } from 'react'

interface TooltipProps {
  children: ReactNode
  content: string
  position?: 'top' | 'bottom' | 'left' | 'right'
}

/** A word of explanation beside a control, for a mouse that rests on it and for the keyboard. The control has a name of its own. */
export const Tooltip = ({ children, content, position = 'top' }: TooltipProps) => (
  <div className="tooltip" data-side={position}>
    {children}
    <div aria-hidden>{content}</div>
  </div>
)
