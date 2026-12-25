import { useEffect, useState } from 'react'

import { urgentReply, type Danger } from '../../services/llm/config/urgentReply'
import type { ConversationMessage } from '../../services/conversation/conversationType'
import { openSafety } from '../../services/safety/aiNotice'
import { CrisisLines, EmergencyNumbers } from './Helplines'
import { sheetButtonStyle } from './sheetStyles'

/**
 * The numbers to call, over the scene, for somebody who has just written that they are in danger or want to hurt
 * themselves. The avatar says to call and cannot say whom. It stays until it is closed: the next message may be about
 * something else, and the danger is not over with it.
 */
export function HelpCard({
  message
}: {
  message?: Pick<ConversationMessage, 'id' | 'text' | 'isUser'> | null
}) {
  const [danger, setDanger] = useState<Danger>()
  const { id, text = '', isUser = false } = message ?? {}
  useEffect(() => {
    const found = isUser ? urgentReply(text)?.danger : undefined
    if (found) setDanger(found)
  }, [id, isUser, text])

  if (!danger) return null
  return (
    <section className="help-card" aria-labelledby="help-card-title">
      <div role="alert">
        <h2 id="help-card-title">
          {danger === 'emergency' ? 'Call for help now' : 'Please talk to a person now'}
        </h2>
      </div>
      {danger === 'emergency' ? (
        <EmergencyNumbers />
      ) : (
        <>
          <CrisisLines />
          <p>In danger right now? Call 911, 999, 112, 000 or 111, whichever is your emergency number.</p>
        </>
      )}
      <p>This app cannot call anybody, and it has told nobody.</p>
      <div className="help-card-buttons">
        <button type="button" onClick={openSafety} style={sheetButtonStyle}>
          All numbers
        </button>
        <button type="button" onClick={() => setDanger(undefined)} style={sheetButtonStyle}>
          Close
        </button>
      </div>
    </section>
  )
}
