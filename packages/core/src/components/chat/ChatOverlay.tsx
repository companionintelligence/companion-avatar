import { memo, useCallback, useState } from 'react'

import { ChatInput } from './ChatInput'
import { type AppConfig } from '../../app/appConfig'
import { useModelAnswers } from '../../services/llm/useModelAnswers'
import type { AgentService } from '../../services/useAgent'

const MODEL_NOTICE = 'You are talking to an AI, not a person. It can be wrong.'
/** For the scripted demo, where no model answers. */
const SCRIPT_NOTICE = 'The replies here are scripted. No AI or person is answering.'

interface ChatOverlayProps {
  config: AppConfig
  agent: AgentService
  /** Whether the control bar is open; the message box drops into the bottom row while it is collapsed. */
  controlsOpen?: boolean
}


export const ChatOverlay = memo(({
  config,
  agent,
  controlsOpen = true,
}: ChatOverlayProps) => {
  const [currentInputMessage, setCurrentInputMessage] = useState('')
  const modelAnswers = useModelAnswers()
  const handleSubmit = useCallback((message: string) => {
    if (!message.trim()) return
    // On phones WebKit pans the entire scene to reveal the field. Dismiss the
    // soft keyboard on send so the reply and the speaker are visible together.
    const active = document.activeElement
    if (active instanceof HTMLTextAreaElement && active.classList.contains('chat-input')
      && window.matchMedia?.('(pointer: coarse)')?.matches) {
      active.blur()
    }
    // Submitting cancels the turn in progress, so a typed "stop" needs nothing more.
    agent.actions.submitMessage(message)
    setCurrentInputMessage('')
  }, [agent.actions])
  
  const handleKeyPress = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      handleSubmit(currentInputMessage)
    }
  }, [agent.actions, currentInputMessage, handleSubmit])



  return (
    <>
      {/* Chat Input */}
      <ChatInput
        message={currentInputMessage}
        onMessageChange={setCurrentInputMessage}
        onSubmit={handleSubmit}
        onKeyPress={handleKeyPress}
        isRecording={config.microphone}
        vadListening={agent.state.vadIsListening}
        vadDetecting={agent.state.vadIsDetecting}
        sttTranscript={agent.state.currentTranscript}
        sttListening={agent.state.sttIsListening}
        controlsOpen={controlsOpen}
        notice={modelAnswers ? MODEL_NOTICE : SCRIPT_NOTICE}
      />
    </>
  )
})
