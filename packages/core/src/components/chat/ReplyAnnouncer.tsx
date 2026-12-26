import { useSimpleStore } from '@hexafield/simple-store/react'
import type { Move } from '@ci-avatar/engine/walk'
import { useEffect, useState } from 'react'

import type { ConversationState } from '../../services/conversation/conversationType'
import { onStageEvent } from '../../services/stage'
import { AvatarState } from '../scene/avatar/avatarState'
import { floatsWithoutBody } from '../scene/avatar/orb/orbCatalog'

interface ReplyAnnouncerProps {
  characterName?: string
  conversation: Pick<ConversationState, 'messages' | 'messageMap' | 'openResponseId'>
}

/** Each gesture, after the name of whoever makes it. */
const deeds: Record<Move, string> = {
  wave: 'waves',
  bow: 'takes a bow',
  nod: 'nods',
  shake: 'gives a shake of the head',
  dance: 'dances',
  clap: 'claps',
  cheer: 'cheers',
  shrug: 'shrugs',
  think: 'thinks',
  salute: 'salutes',
  stretch: 'stretches',
  spin: 'spins round',
  pose: 'strikes a pose',
  drink: 'has a drink',
  phone: 'makes a phone call',
  text: 'types on a phone',
  read: 'reads',
  knock: 'knocks',
  squat: 'does a squat',
  jump: 'jumps for joy',
  gasp: 'gasps',
  whisper: 'whispers',
  wish: 'makes a wish',
  yawn: 'yawns',
  guns: 'does finger guns',
  peace: 'makes a peace sign',
  loosen: 'loosens up',
  scan: 'looks into the distance',
  amaze: 'looks amazed'
}

/** The gesture or the look that the avatar was last asked for, in words. An orb has neither. */
function useDeed() {
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  const [deed, setDeed] = useState({ count: 0, text: '' })
  const orb = floatsWithoutBody(selectedModel)
  useEffect(() => {
    const tell = (text: string) => setDeed(({ count }) => ({ count: count + 1, text }))
    tell('')
    if (orb) return
    return onStageEvent((event) => {
      if (event.type === 'perform') tell(deeds[event.move])
      if (event.type === 'feel') tell('looks ' + event.feeling)
      if (event.type === 'met') tell(event.way === 'five' ? 'gives you a high five' : 'shakes your hand')
    })
  }, [orb, selectedModel])
  return deed
}

/**
 * Has a screen reader read each reply out, once and whole. The captions cannot do that: they have a reply by the
 * sentence and the visitor's own words by the word. Gestures are named here as well, because nothing is said with
 * them. A live region is only read out when it was there before its text, so this one always is. It is a log, of which
 * only what is added is read, because two replies may come at once.
 */
export function ReplyAnnouncer({ characterName = 'Avatar', conversation }: ReplyAnnouncerProps) {
  const { messages, messageMap, openResponseId } = conversation
  const deed = useDeed()
  const asked = messages.map((id) => messageMap[id]?.isUser).lastIndexOf(true)
  const replies = messages.slice(asked + 1).map((id) => messageMap[id])
  return (
    <div role="log" className="visually-hidden">
      {replies.map(
        (reply) =>
          reply &&
          !reply.reported &&
          reply.id !== openResponseId && <p key={reply.id}>{`${reply.by ?? characterName}: ${reply.text}`}</p>
      )}
      {deed.text && <p key={'deed-' + deed.count}>{`${characterName} ${deed.text}.`}</p>}
    </div>
  )
}
