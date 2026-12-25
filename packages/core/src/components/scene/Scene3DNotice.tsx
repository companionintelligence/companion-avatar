import { useProgress } from '@react-three/drei'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { sheetButtonStyle } from '../common/sheetStyles'
import { AvatarState, keepStandIn, nobodyHere } from './avatar/avatarState'

/** The models a room is made of. Its light is replaced when it is missing, and nobody needs to hear of it. */
const ofRoom = /\/assets\/(environments|props)\/.*\.glb$/

const standIn = 'That avatar could not be loaded. Here is the usual one instead.'

const box: CSSProperties = {
  position: 'absolute',
  // Below the scene's own card on a phone.
  top: 'calc(env(safe-area-inset-top) + 8rem)',
  left: 0,
  right: 0,
  margin: '0 auto',
  boxSizing: 'border-box',
  background: 'var(--card)',
  border: '0.0625rem solid var(--xr-glass-border)',
  color: 'var(--card-foreground)',
  fontSize: '0.9rem',
  lineHeight: 1.5
}

/** True once something has gone on for a moment: most waits are over before anybody would read about them. */
function useLasting(now: boolean): boolean {
  const [lasting, setLasting] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLasting(now), now ? 1200 : 0)
    return () => clearTimeout(timer)
  }, [now])
  return now && lasting
}

/**
 * Says what the picture cannot: that a part of it is still on its way or did not come, or that the graphics
 * chip has let go of all of it, as it does on a phone that is short of memory.
 */
export function Scene3DNotice({ lost }: { lost: boolean }) {
  const missing = useProgress((state) => state.errors)
  const loading = useLasting(useProgress((state) => state.active))
  const gone = useLasting(lost)
  const [avatar] = useSimpleStore(AvatarState)
  /** What had the focus before the notice. OK goes with the notice, and hands it back. */
  const before = useRef<HTMLElement>(null)

  let trouble
  if (gone) trouble = 'The 3D view has stopped.'
  else if (nobodyHere(avatar)) trouble = 'The avatar could not be loaded.'
  else if (missing.some((url) => ofRoom.test(url))) trouble = 'The room could not be loaded.'
  else if (avatar.failedModel) trouble = standIn

  if (trouble)
    return (
      <div
        role="alert"
        onFocus={({ currentTarget, relatedTarget }) => {
          if (relatedTarget instanceof HTMLElement && !currentTarget.contains(relatedTarget))
            before.current = relatedTarget
        }}
        style={{
          ...box,
          // Over the chat, which a phone has at the top of the page.
          zIndex: 1100,
          width: 'min(22rem, calc(100% - 2rem))',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: '0.5rem 1rem',
          padding: '0.75rem 1rem',
          borderRadius: 'var(--radius-lg)'
        }}
      >
        <span style={{ flex: '1 1 12rem' }}>{trouble}</span>
        <span style={{ display: 'flex', gap: '0.5rem', marginLeft: 'auto' }}>
          <button type="button" onClick={() => window.location.reload()} style={sheetButtonStyle}>
            Reload
          </button>
          {trouble === standIn && (
            <button
              type="button"
              onClick={() => {
                keepStandIn()
                before.current?.focus()
              }}
              style={sheetButtonStyle}
            >
              OK
            </button>
          )}
        </span>
      </div>
    )
  return loading ? (
    <p
      role="status"
      style={{ ...box, width: 'max-content', padding: '0.25rem 0.9rem', borderRadius: 'var(--radius-sm, 3px)' }}
    >
      Loading the scene…
    </p>
  ) : null
}
