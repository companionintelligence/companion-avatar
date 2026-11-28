import { memo, useCallback, useState } from 'react'

import { ChatInput } from './ChatInput'
import { type AppConfig } from '../../app/appConfig'
import type { AgentService } from '../../services/useAgent'

interface ChatOverlayProps {
  config: AppConfig
  agent: AgentService
}


export const ChatOverlay = memo(({
  config,
  agent,
}: ChatOverlayProps) => {
  const [currentInputMessage, setCurrentInputMessage] = useState('')
  const handleSubmit = useCallback((message: string) => {
    // Submitting cancels the turn in progress, so a typed "stop" needs nothing more.
    agent.actions.submitMessage(message)
    setCurrentInputMessage('')
  }, [agent.actions])
  
  const handleKeyPress = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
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
        vadDetecting={agent.state.vadIsDetecting}
        sttTranscript={agent.state.currentTranscript}
        sttListening={agent.state.sttIsListening}
      />
    </>
  )
})
