import { Info } from 'lucide-react'

import { openSafety } from '../../services/safety/aiNotice'

/** Always on the message box: who, or what, is answering. It opens SafetySheet, which says more. */
export const AiLabel = ({ notice }: { notice: string }) => (
  <button type="button" className="ai-label" aria-haspopup="dialog" onClick={openSafety}>
    <span>{notice}</span>
    <Info size={14} aria-hidden />
  </button>
)
