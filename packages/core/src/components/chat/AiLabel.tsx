import { Info } from 'lucide-react'

import { openSafety } from '../../services/safety/aiNotice'

interface AiLabelProps {
  characterName?: string
  /** The replies were written in advance: no model is connected. */
  scripted: boolean
}

/** Always on the message box: whoever writes to the avatar can see that nobody is there. It opens SafetySheet. */
export const AiLabel = ({ characterName = 'This', scripted }: AiLabelProps) => (
  <button type="button" className="ai-label" aria-haspopup="dialog" onClick={openSafety}>
    <span>
      {characterName} is {scripted ? 'a character' : 'an AI'}, not a person
    </span>
    <Info size={14} aria-hidden />
  </button>
)
