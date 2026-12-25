import { useMemo, memo, useCallback, useRef } from "react"
import { ArrowUp } from 'lucide-react'
import { useXRLayout } from '../../utils/useXRLayout'
import { useHeightVariable } from '../common/useHeightVariable'
import { AiLabel } from './AiLabel'

interface ChatInputProps {
  characterName?: string
  /** The replies were written in advance: no model is connected. */
  scripted?: boolean
  message: string
  onMessageChange: (message: string) => void
  onSubmit: (message: string) => void
  onKeyPress: (e: React.KeyboardEvent) => void
  isRecording: boolean
  vadListening?: boolean
  vadDetecting?: boolean
  sttTranscript?: string
  sttListening?: boolean
}

/** The message box. Its place on each page and its look are in globals.css. */
export const ChatInput = memo(({
  characterName,
  scripted = false,
  message,
  onMessageChange,
  onSubmit,
  onKeyPress,
  isRecording,
  vadListening = false,
  vadDetecting = false,
  sttTranscript = '',
  sttListening = false
}: ChatInputProps) => {
  const { isXR } = useXRLayout()
  const composer = useRef<HTMLDivElement>(null)
  // The captions stand on it, and it grows with a long message.
  useHeightVariable('--composer-height', composer)

  // The detector can listen for minutes between utterances. Only the live
  // utterance owns the field. Preserve any typed draft while showing it.
  const dictating = isRecording && (vadDetecting || sttListening)
  const displayValue = dictating && sttTranscript ? (message + ' ' + sttTranscript).trim() : message

  const placeholder = useMemo(() => {
    if (!isRecording) return 'Type your message here...'
    if (vadDetecting) return 'Listening…'
    if (sttListening) return 'Writing down what you said…'
    if (vadListening) return 'Mic on · Speak or type'
    return 'Mic starting… You can type'
  }, [isRecording, vadListening, vadDetecting, sttListening])

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    if (!dictating) onMessageChange(e.target.value)
  }, [dictating, onMessageChange])

  const handleSubmit = useCallback(() => {
    onSubmit(message)
  }, [message, onSubmit])

  return (
    <div
      ref={composer}
      className="chat-composer"
      data-xr={isXR || undefined}
      data-hearing={vadDetecting ? 'voice' : sttListening ? 'words' : undefined}
    >
      <AiLabel characterName={characterName} scripted={scripted} />
      <div className="chat-box">
        <textarea
          className="chat-input"
          aria-label="Message"
          rows={1}
          placeholder={placeholder}
          value={displayValue}
          onChange={handleInputChange}
          onKeyPress={onKeyPress}
          readOnly={dictating}
        />
        <button type="button" aria-label="Send message" onClick={handleSubmit}>
          <ArrowUp size={20} aria-hidden />
        </button>
      </div>
    </div>
  )
})

ChatInput.displayName = 'ChatInput'
