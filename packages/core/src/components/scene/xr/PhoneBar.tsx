import type { XRStore } from '@react-three/xr'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { MapPin, Minus, Play, Plus, RotateCcw, RotateCw, Undo2, X } from 'lucide-react'
import { useEffect } from 'react'
import { AvatarState } from '../avatar/avatarState'
import { characterName } from '../../../services/characters'
import { StageState, direct, type StageStatus } from '../../../services/stage'
import { RealRoomState, realRoom, type RealRoomStatus } from '../../../services/stage/realRoom'
import { useHeadset } from './headsetStore'

/** One press of a turning button, radians. */
const nudge = Math.PI / 8

/** A tap on any of these is for the page, and not for the floor behind it. So is one on where to find help. */
const controls =
  'button, a, input, textarea, select, label, summary, [role$="dialog"], .camera-bar, .move-panel, .chat-input, ' +
  '[data-private]'

/**
 * The page over a phone's camera. The buttons it always has stay within reach, and this bar adds what only
 * a real room needs: what to do next, another place for the avatar, its size and the way it faces, and the
 * way out.
 */
export function PhoneBar({ store }: { store: XRStore }) {
  const session = useHeadset(store, ({ session }) => session)
  const shown = session?.domOverlayState?.type === 'screen'
  const [{ selectedModel }] = useSimpleStore(AvatarState)
  const [{ ready, busy, text }] = useSimpleStore(StageState) as [StageStatus, unknown]
  const [{ state, hint, waiting }] = useSimpleStore(RealRoomState) as [RealRoomStatus, unknown]

  useEffect(() => {
    if (!shown) return
    const { dataset } = document.documentElement
    dataset.overCamera = ''
    const ours = (event: Event) => {
      if (event.target instanceof Element && event.target.closest(controls)) event.preventDefault()
    }
    document.body.addEventListener('beforexrselect', ours)
    return () => {
      delete dataset.overCamera
      document.body.removeEventListener('beforexrselect', ours)
    }
  }, [shown])
  if (!shown) return null

  const who = characterName(selectedModel) ?? 'the avatar'
  const line = hint || (busy ? text : `Tap the floor to send ${who} there.`)
  return (
    <section className="camera-bar" aria-label="Augmented reality">
      <p role="status">{line}</p>
      <button type="button" aria-label="Leave augmented reality" onClick={() => void session.end()}>
        <X size={18} aria-hidden />
      </button>
      <div>
        {waiting && (
          <button type="button" className="camera-main" onClick={() => realRoom.resume()}>
            <Play size={16} aria-hidden />
            Keep going
          </button>
        )}
        {ready &&
          (state === 'placing' ? (
            <button type="button" onClick={() => realRoom.keep()}>
              <Undo2 size={16} aria-hidden />
              Keep the old place
            </button>
          ) : (
            <button type="button" onClick={() => realRoom.place()}>
              <MapPin size={16} aria-hidden />
              Choose a place
            </button>
          ))}
        {(ready || state === 'placing') && (
          <>
            <button type="button" aria-label="Turn left" onClick={() => realRoom.turn(nudge)}>
              <RotateCcw size={16} aria-hidden />
            </button>
            <button type="button" aria-label="Turn right" onClick={() => realRoom.turn(-nudge)}>
              <RotateCw size={16} aria-hidden />
            </button>
          </>
        )}
        {ready && state !== 'placing' && (
          <>
            <button
              type="button"
              aria-label="Smaller"
              onClick={() => direct({ do: 'size', size: 'smaller' })}
            >
              <Minus size={16} aria-hidden />
            </button>
            <button type="button" aria-label="Bigger" onClick={() => direct({ do: 'size', size: 'bigger' })}>
              <Plus size={16} aria-hidden />
            </button>
          </>
        )}
      </div>
    </section>
  )
}
