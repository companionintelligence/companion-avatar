import { useSimpleStore } from '@hexafield/simple-store/react'
import type { Move } from '@ci-avatar/engine/walk'
import { Play, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { StageState, direct, type StageStatus } from '../../services/stage'
import { AvatarState, nobodyHere } from '../scene/avatar/avatarState'
import { floatsWithoutBody } from '../scene/avatar/orb/orbCatalog'
import type { GalleryProps } from './Gallery'
import { FACES, movesFor } from './galleryContent'
import { Group } from './Group'
import { playMoves } from './playMoves'

interface ChoiceProps {
  label: string
  /** The words that do the same, unless the label says them already. */
  say?: string
  playing?: boolean
  onPress: () => void
}

function Choice({ label, say, playing, onPress }: ChoiceProps) {
  return (
    <li>
      <button type="button" aria-current={playing || undefined} onClick={onPress}>
        <strong>{label}</strong>
        {say && say.toLowerCase() !== label.toLowerCase() && <small>“{say}”</small>}
      </button>
    </li>
  )
}

export function MovesSection({ name, scene }: GalleryProps) {
  const [status] = useSimpleStore(StageState) as [StageStatus, unknown]
  const [avatar] = useSimpleStore(AvatarState)
  const [playing, setPlaying] = useState<{ move: Move; all: boolean }>()
  const end = useRef<() => void>(undefined)
  useEffect(() => () => end.current?.(), [])
  const play = (moves: readonly Move[]) => {
    end.current?.()
    end.current = playMoves(moves, (move) => setPlaying(move && { move, all: moves.length > 1 }))
  }

  if (nobodyHere(avatar))
    return <p>The avatar can’t be shown here, so there is nobody to move. You can still talk in the chat.</p>
  if (!status.ready) return <p>The avatar is on its way.</p>

  const { gestures, together, orders } = movesFor(scene.stage, status)
  const at = gestures.findIndex(({ id }) => id === playing?.move)
  return (
    <>
      <p>Press a move, or say its words to {name ?? 'the avatar'}.</p>
      {floatsWithoutBody(avatar.selectedModel) ? (
        <p>The orb has no arms and no face. Choose somebody under People to see gestures and feelings.</p>
      ) : (
        <>
          <Group title="Gestures">
            <div className="gallery-reel">
              <button
                type="button"
                className="gallery-main"
                onClick={() => {
                  if (playing) direct({ do: 'stop' })
                  else play(gestures.map(({ id }) => id as Move))
                }}
              >
                {playing ? (
                  <Square size={12} fill="currentColor" aria-hidden />
                ) : (
                  <Play size={14} aria-hidden />
                )}
                {playing ? 'Stop' : 'Play them all'}
              </button>
              <span role="status">
                {playing?.all && `${gestures[at].label}, ${at + 1} of ${gestures.length}`}
              </span>
            </div>
            <ul className="gallery-moves">
              {gestures.map(({ id, label, say }) => (
                <Choice
                  key={id}
                  label={label}
                  say={say}
                  playing={id === playing?.move}
                  onPress={() => play([id as Move])}
                />
              ))}
            </ul>
          </Group>
          <Group title="Together">
            <ul className="gallery-moves">
              {together.map(({ id, label, say, actions }) => (
                <Choice key={id} label={label} say={say} onPress={() => direct(actions)} />
              ))}
            </ul>
          </Group>
          <Group title="Feelings">
            <ul className="gallery-moves">
              {FACES.map(({ id, label, say, actions }) => (
                <Choice key={id} label={label} say={say} onPress={() => direct(actions)} />
              ))}
            </ul>
          </Group>
        </>
      )}
      {orders.map((group) => (
        <Group key={group.title} title={group.title}>
          <ul className="gallery-moves">
            {group.moves.map(({ id, label, say, actions }) => (
              <Choice key={id} label={label} say={say} onPress={() => direct(actions)} />
            ))}
          </ul>
        </Group>
      ))}
    </>
  )
}
