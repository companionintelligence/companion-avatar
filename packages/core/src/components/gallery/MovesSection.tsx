import { useSimpleStore } from '@hexafield/simple-store/react'
import type { Move } from '@ci-avatar/engine/walk'
import { Play, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { StageState, direct, type StageStatus } from '../../services/stage'
import { AvatarState } from '../scene/avatar/avatarState'
import { isOrbAvatarSource } from '../scene/avatar/orb/orbCatalog'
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
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  const [playing, setPlaying] = useState<Move>()
  const end = useRef<() => void>(undefined)
  useEffect(() => () => end.current?.(), [])

  if (!status.ready) return <p>The avatar is on its way.</p>

  const { gestures, together, orders } = movesFor(scene.stage, status)
  const moves = gestures.map(({ id }) => id as Move)
  const now = gestures.find(({ id }) => id === playing)
  return (
    <>
      <p>Press a move, or say its words to {name ?? 'the avatar'}.</p>
      {isOrbAvatarSource(selectedModel) ? (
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
                  else end.current = playMoves(moves, setPlaying)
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
                {now && `${now.label}, ${gestures.indexOf(now) + 1} of ${gestures.length}`}
              </span>
            </div>
            <ul className="gallery-moves">
              {gestures.map(({ id, label, say, actions }) => (
                <Choice
                  key={id}
                  label={label}
                  say={say}
                  playing={id === playing}
                  onPress={() => {
                    end.current?.()
                    direct(actions)
                  }}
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
