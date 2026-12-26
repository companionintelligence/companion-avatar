import { Info } from 'lucide-react'
import { openSafety } from '../../services/safety/aiNotice'
import { useAnswerNotice } from '../../services/llm/useModelAnswers'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useXRLayout } from '../../utils/useXRLayout'

import type { ConversationMessage } from '../../services/conversation/conversationType'
import { activationStateLabel, type ActivationState } from '../../services/connection/connectionHealth'
import { ToggleButton } from '../common/ToggleButton'
import { ChatBubble } from './ChatBubble'

interface ChatPanelProps {
  characterName?: string
  startCollapsed?: boolean
  /** Something else stands beside the avatar. The panel is closed until a press opens it, and afterwards as it was. */
  makeRoom?: boolean
  /** The page is low, as beside a phone's keyboard. The same, but the press takes the keyboard away: the panel stays open. */
  low?: boolean
  /** On a phone, stand on the message box and not under the logo. For a scene whose console is up there. */
  dockAboveInput?: boolean
  onVisibilityChange?: (open: boolean) => void
  messages: ConversationMessage[]
  activationState?: ActivationState
  /** Given, every reply offers a Report button. */
  onReport?: (message: ConversationMessage) => void
}

/** What has been said, and the button that shows and hides it. Its place on each page is in globals.css. */
export const ChatPanel = ({ messages, characterName, startCollapsed = false, makeRoom = false, low = false, dockAboveInput = false, onVisibilityChange, activationState = 'unverified', onReport }: ChatPanelProps) => {
  const { isXR } = useXRLayout()
  const log = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)

  const [usual, setUsual] = useState(!startCollapsed)
  const [inLessRoom, setInLessRoom] = useState(false)
  const lessRoom = makeRoom || low
  const open = lessRoom ? inLessRoom : usual
  const toggle = () => {
    if (lessRoom) setInLessRoom(!open)
    if (low || !makeRoom) setUsual(!open)
  }
  // The next keyboard finds the panel out of its way.
  useEffect(() => {
    if (!low) setInLessRoom(false)
  }, [low])
  useEffect(() => onVisibilityChange?.(open), [open, onVisibilityChange])

  // The end stays in view until the reader scrolls back. Opening the log and speaking go to the end again.
  const notice = useAnswerNotice()
  const spoken = messages.filter((message) => message.isUser).at(-1)?.id
  useLayoutEffect(() => {
    atEnd.current = true
  }, [open, spoken])
  useLayoutEffect(() => {
    const box = log.current
    if (box && atEnd.current) box.scrollTop = box.scrollHeight
  })
  const noteWhere = () => {
    const box = log.current
    if (box) atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 24
  }
  // The arrow keys scroll here. They must not also walk the avatar.
  const keepArrows = (event: KeyboardEvent) => {
    if (event.key.startsWith('Arrow')) event.stopPropagation()
  }

  return (
    <>
      <ToggleButton isVisible={open} onToggle={toggle} label="Chat" position="right" />
      <div
        className="chat-panel"
        data-open={open}
        data-docked={dockAboveInput || undefined}
        data-xr={isXR || undefined}
      >
        {/* Out of sight, the history is inert too: it leaves the tab order and the accessibility tree. */}
        <div inert={!open}>
          <div className="chat-head">
            <strong>Chat</strong>
            <span role="status" aria-label={`Session: ${activationStateLabel(activationState)}`}>
              Session: {activationStateLabel(activationState)}
            </span>
            <button
              className="session-info"
              type="button"
              aria-label="About this session"
              aria-haspopup="dialog"
              title={notice}
              onClick={openSafety}
            >
              <Info size={16} aria-hidden />
            </button>
          </div>
          {/* The history scrolls, so it takes keyboard focus: without it a keyboard user cannot
              scroll back (axe: scrollable-region-focusable). */}
          <div
            ref={log}
            className="chat-log custom-scrollbar"
            role="region"
            aria-label="Chat log"
            tabIndex={0}
            onScroll={noteWhere}
            onKeyDown={keepArrows}
          >
            {messages.length === 0 ? (
              <p>
                {activationState === 'demo-only'
                  ? 'Replies are scripted, with no AI model or server. Say hello, or type below.'
                  : 'Nothing here yet. Say hello, or type below.'}
              </p>
            ) : (
              messages.map((message) => (
                <ChatBubble characterName={characterName} key={message.id} message={message} onReport={onReport && (() => onReport(message))} />
              ))
            )}
          </div>
        </div>
      </div>
    </>
  )
}
