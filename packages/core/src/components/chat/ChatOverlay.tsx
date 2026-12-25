import { memo, useCallback, useEffect, useState } from 'react'

import { ChatInput } from './ChatInput'
import { type AppConfig } from '../../app/appConfig'
import type { AgentService } from '../../services/useAgent'

interface ChatOverlayProps {
  config: AppConfig
  agent: AgentService
  characterName?: string
  /** The replies were written in advance: no model is connected. */
  scripted?: boolean
}


export const ChatOverlay = memo(({
  config,
  agent,
  characterName,
  scripted
}: ChatOverlayProps) => {
  const [currentInputMessage, setCurrentInputMessage] = useState('')
  const { dictated } = agent.state
  useEffect(() => {
    if (dictated) setCurrentInputMessage((draft) => `${draft} ${dictated.text}`.trim())
  }, [dictated])
  const handleSubmit = useCallback((message: string) => {
    if (!message.trim()) return
    // A phone's keyboard takes half of the page. It closes on send, so that the
    // reply and the speaker have all of it.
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
  }, [currentInputMessage, handleSubmit])

  return (
    <ChatInput
      characterName={characterName}
      scripted={scripted}
      message={currentInputMessage}
      onMessageChange={setCurrentInputMessage}
      onSubmit={handleSubmit}
      onKeyPress={handleKeyPress}
      isRecording={config.microphone}
      vadListening={agent.state.vadIsListening}
      vadDetecting={agent.state.vadIsDetecting}
      sttTranscript={agent.state.currentTranscript}
      sttListening={agent.state.sttIsListening}
    />
  )
})
