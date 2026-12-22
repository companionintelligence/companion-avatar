import { useCallback, useEffect, useRef, useState } from 'react'
import { Glasses, Footprints, Hand, Compass, MapPin, Move, Mic, Square, Ellipsis } from 'lucide-react'
import stories from '../live/stories.json'
import { LiveSession, type Mode, type WalkAction } from '../live/session'
import { createWalk, type WalkState } from './engine'
import './walk.css'

export function Walk() {
  const story = stories.find((s) => s.id === new URLSearchParams(location.search).get('walk')) ?? stories[0]
  const live = !!document.querySelector('meta[name="avatar-live-stories"]')
  const only = !!document.querySelector('meta[name="avatar-walk-only"]')
  const enabled = live || only
  const screen = useRef<HTMLDivElement>(null)
  const engine = useRef<Awaited<ReturnType<typeof createWalk>> | undefined>(undefined)
  const chat = useRef<LiveSession | undefined>(undefined)
  const [ar, setAR] = useState<boolean>()
  const [entering, setEntering] = useState(false)
  const [state, setState] = useState<WalkState>()
  const [error, setError] = useState('')
  const [line, setLine] = useState('')
  const [small, setSmall] = useState(false)
  const [more, setMore] = useState(false)
  const motion = useRef<LiveSession | undefined>(undefined)
  const mode = useRef<Mode>('Ready')
  const side = useRef<Mode>('Ready')
  const [label, setLabel] = useState('')
  const [canDirect, setCanDirect] = useState(false)
  const [host, setHost] = useState('')
  const [hint, setHint] = useState('')
  const [typed, setTyped] = useState('')
  const waiting = useRef(live)
  const [pending, setPending] = useState(live)
  const [status, setStatus] = useState<Mode>('Ready')
  const direct = useCallback(
    () =>
      !!motion.current && side.current === 'Ready' && (mode.current === 'Thinking' || mode.current === 'Speaking'),
    []
  )
  const voiceLabel = () => {
    const active = side.current !== 'Ready' ? side.current : mode.current
    return active === 'Listening' ? 'Send' : active === 'Ready' ? 'Talk' : 'Stop'
  }
  const speak = () => {
    const aux = side.current !== 'Ready'
    const session = aux ? motion.current : chat.current
    const active = aux ? side.current : mode.current
    if (active === 'Listening') session?.send()
    else if (active === 'Ready') void session?.record()
    else session?.stop()
  }
  const directVoice = useCallback(() => {
    if (direct()) {
      chat.current?.supersedeMovement()
      void motion.current?.record()
    }
  }, [direct])
  useEffect(() => {
    const ctrl = new AbortController()
    let timer = 0
    const apply = (action: WalkAction) => {
      engine.current?.command(action, true)
      setHint(
        {
          Follow: 'Follow me',
          Left: 'Walk left',
          Right: 'Walk right',
          Come: 'Come here',
          Stay: 'Stay here',
          Explore: 'Walk around'
        }[action]
      )
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setHint(''), 3200)
    }
    const refresh = () => {
      setLabel(voiceLabel())
      setCanDirect(direct())
      setStatus(side.current === 'Ready' ? mode.current : side.current)
    }
    if (enabled) {
      const main = (chat.current = new LiveSession(story, {
        state: (s) => {
          mode.current = s
          refresh()
        },
        movement: { mode: only ? 'only' : 'mixed', apply },
        error: setError,
        route: setHost,
        caption: (n, t) => setLine(n + ' · ' + t)
      }))
      if (live) {
        motion.current = new LiveSession(story, {
          state: (s) => {
            side.current = s
            refresh()
          },
          movement: { mode: 'only', apply },
          error: setError,
          route: () => {},
          caption: () => {}
        })
        void main
          .prepare(ctrl.signal)
          .catch(() => {
            if (!ctrl.signal.aborted) setError('Hub route pending. Walking is available.')
          })
          .finally(() => {
            if (!ctrl.signal.aborted) {
              waiting.current = false
              setPending(false)
            }
          })
      }
      refresh()
    }
    if (!navigator.xr) setAR(false)
    else void navigator.xr.isSessionSupported('immersive-ar').then(setAR, () => setAR(false))
    void createWalk(
      screen.current!,
      story,
      {
        update: setState,
        session: chat.current,
        speak,
        voice: () => (enabled && !waiting.current ? voiceLabel() : ''),
        motion: motion.current,
        direct,
        directVoice
      },
      ctrl.signal
    )
      .then((e) => {
        engine.current = e
      })
      .catch(() => setError('Unable to load the 3D view. Check WebGL and reload.'))
    return () => {
      ctrl.abort()
      window.clearTimeout(timer)
      motion.current?.dispose()
      chat.current?.dispose()
    }
    // A new walk always opens on a fresh URL.
  }, [story, live, only, enabled, direct, directVoice])
  const command = (c: string) => {
    engine.current?.command(c)
    setMore(false)
  }
  async function enter() {
    setError('')
    setMore(false)
    motion.current?.stop()
    chat.current?.stop()
    setEntering(true)
    try {
      await engine.current?.enter()
    } catch {
      setError('AR could not start. Allow immersive access and confirm floor tracking in the headset.')
    } finally {
      setEntering(false)
    }
  }
  const actions = [
    ['Follow', Footprints],
    ['Stay', Hand],
    ['Explore', Compass]
  ] as const
  return (
    <main className="walking" style={{ '--walk-ink': story.accent } as React.CSSProperties}>
      <div className="walk-view" ref={screen} aria-label="Select a spot on the paving to walk there" />
      <header>
        <div>
          <small>
            {only
              ? 'Local voice controls'
              : host
                ? 'Qwen4 · ' + host
                : live
                  ? 'Companion · Qwen4'
                  : 'Companion Avatar'}
          </small>
          <h1>Walk with {story.name}</h1>
        </div>
        <select
          value={story.id}
          aria-label="Choose a companion"
          onChange={(e) => location.assign('/?walk=' + e.target.value)}
        >
          {stories.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.subject}
            </option>
          ))}
        </select>
        <button className="enter" onClick={enter} disabled={!ar || !state || entering}>
          <Glasses />
          {entering ? 'Check headset…' : ar ? 'Enter AR' : 'AR headset required'}
        </button>
      </header>
      <div className="walk-bottom" data-mode={status}>
        {hint && (
          <div className="walk-heard" role="status">
            <Mic /> {hint}
          </div>
        )}
        {(error || line) && (
          <div className="walk-quote" role={error ? 'alert' : 'status'}>
            {error || line}
          </div>
        )}
        <div className="walk-card">
          <div className="walk-state" aria-live="polite">
            <strong>{state?.source ?? 'Loading the scene…'}</strong>
            <span>{state?.message}</span>
          </div>
          <div className="walk-actions">
            {actions.map(([name, Icon]) => (
              <button
                key={name}
                onClick={() => command(name)}
                aria-pressed={state?.mode === name}
                disabled={!state}
              >
                <Icon />
                {name}
              </button>
            ))}
            {canDirect && (
              <button type="button" onClick={directVoice} title="Speak a movement command while the answer plays">
                <Footprints />
                Move
              </button>
            )}
            {label && (
              <button className="walk-talk" type="button" disabled={!state || pending} onClick={speak}>
                {label === 'Stop' ? <Square /> : <Mic />}
                {pending ? 'Connecting' : label}
              </button>
            )}
            <button aria-label="More walk options" aria-expanded={more} onClick={() => setMore(!more)}>
              <Ellipsis />
            </button>
          </div>
          {more && enabled && (
            <form
              className="walk-type"
              onSubmit={(e) => {
                e.preventDefault()
                if (pending || !typed.trim() || status !== 'Ready') return
                chat.current?.ask(typed)
                setTyped('')
                setMore(false)
              }}
            >
              <input
                aria-label="Type a command"
                value={typed}
                placeholder={only ? 'Walk right' : 'Follow me and tell me…'}
                maxLength={500}
                onChange={(e) => setTyped(e.target.value)}
              />
              <button disabled={pending || status !== 'Ready' || !typed.trim()}>Send</button>
            </form>
          )}
          {more && (
            <div className="walk-actions extra">
              <button onClick={() => command('Move me')}>
                <Move />
                Move me
              </button>
              <button onClick={() => command('Block')}>Mark obstacle</button>
              <button onClick={() => command('Place')}>
                <MapPin />
                Place
              </button>
              <button
                onClick={() => {
                  command(small ? 'Full size' : 'Small')
                  setSmall(!small)
                }}
              >
                {small ? 'Full size' : 'Small'}
              </button>
              <a href={live ? '/?story=' + story.id : '/?env=retrofutura'}>Back to Avatar</a>
            </div>
          )}
          <p>
            {state?.mode === 'Follow'
              ? 'Use More → Move me to simulate a change of position.'
              : ar
                ? 'Select the ground to walk. In AR, mark four clear corners if prompted, then place your companion.'
                : 'Select the paving to walk around the planter. Try Follow, then More → Move me.'}
          </p>
          {ar && (
            <p>
              Stay in a clear, level indoor space. Check the floor yourself. Room detection can miss obstacles.
            </p>
          )}
          {enabled && (
            <p className="walk-tip">
              {status === 'Listening'
                ? 'Listening · Select Send when you finish.'
                : canDirect
                  ? 'Select Move to give a walking command without stopping the answer.'
                  : only
                    ? 'Talk, then Send · Try “follow me”, “walk right” or “stay here”. Speech stays on the voice server. No Hub requests.'
                    : 'Talk, then Send · Your voice server transcribes speech. Questions go to the Hub pool.'}
            </p>
          )}
        </div>
      </div>
    </main>
  )
}
