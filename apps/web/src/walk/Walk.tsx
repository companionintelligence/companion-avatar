import { useCallback, useEffect, useRef, useState } from 'react'
import { CrisisHelp, MODEL_NOTICE } from '@ci-avatar/core'
import {
  Glasses,
  Footprints,
  Hand,
  Compass,
  MapPin,
  Move,
  Mic,
  Square,
  Ellipsis,
  ArrowUp,
  AudioLines,
  Ban,
  ArrowLeft,
  ArrowRight,
  ChevronsDown,
  ChevronsUp,
  ArrowDownToLine,
  Play,
  Minimize2,
  Maximize2,
  ScanLine,
  UserRound,
  X
} from 'lucide-react'
import stories from '../live/stories.json'
import { LiveSession, type Mode, type WalkAction } from '../live/session'
import { createWalk, type WalkState } from './engine'
import { Guide } from './Guide'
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
  const moreButton = useRef<HTMLButtonElement>(null)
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
          Front: 'Stand in front of me',
          Come: 'Come here',
          Closer: 'Come closer',
          Back: 'Step back',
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
        answers: live,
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
  // What is pressed in the menu goes with it, so the focus returns to the button that opened it.
  const closeMore = () => {
    setMore(false)
    moreButton.current?.focus()
  }
  const choose = (c: string) => {
    engine.current?.command(c)
    closeMore()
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
    state?.held ? (['Resume', Play] as const) : (['Follow', Footprints] as const),
    ['Stay', Hand],
    ['Come', ArrowDownToLine],
    ['Explore', Compass]
  ] as const
  const steps = [
    ['Closer', 'Closer', ChevronsDown],
    ['Back', 'Step back', ChevronsUp],
    ['Left', 'To my left', ArrowLeft],
    ['Right', 'To my right', ArrowRight]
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
        <div className="walk-picker">
          <UserRound aria-hidden="true" />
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
        </div>
        <Guide voice={enabled} />
        <button className="enter" onClick={enter} disabled={!ar || !state || entering}>
          <Glasses />
          {entering ? 'Check headset…' : ar ? 'Enter AR' : 'AR unavailable'}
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
        {/* With voice commands only, nobody answers. */}
        {live && <p className="walk-notice">{MODEL_NOTICE}</p>}
        <div
          className="walk-card"
          onKeyDown={(e) => {
            if (more && e.key === 'Escape') closeMore()
          }}
        >
          <div className="walk-state" aria-live="polite">
            <strong>
              <ScanLine aria-hidden="true" />
              {state?.source ?? 'Loading the scene…'}
            </strong>
            <span>{state?.message}</span>
          </div>
          <div className="walk-actions">
            {actions.map(([name, Icon], place) => (
              <button
                key={place}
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
                <AudioLines />
                Move
              </button>
            )}
            {label && (
              <button className="walk-talk" type="button" disabled={!state || pending} onClick={speak}>
                {label === 'Stop' ? <Square /> : label === 'Send' ? <ArrowUp /> : <Mic />}
                {pending ? 'Connecting' : label}
              </button>
            )}
            <button
              ref={moreButton}
              aria-label="More walk options"
              aria-expanded={more}
              onClick={() => setMore(!more)}
            >
              {more ? <X /> : <Ellipsis />}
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
                closeMore()
              }}
            >
              <input
                aria-label="Type a command"
                value={typed}
                placeholder={only ? 'Walk right' : 'Follow me and tell me…'}
                maxLength={500}
                onChange={(e) => setTyped(e.target.value)}
              />
              <button disabled={pending || status !== 'Ready' || !typed.trim()}>
                <ArrowUp />
                Send
              </button>
            </form>
          )}
          {more && (
            <div className="walk-actions extra">
              {steps.map(([name, words, Icon]) => (
                <button key={name} onClick={() => engine.current?.command(name)}>
                  <Icon />
                  {words}
                </button>
              ))}
              <button onClick={() => choose('Move me')}>
                <Move />
                Move me
              </button>
              <button onClick={() => choose('Mark')}>
                <Ban />
                Mark obstacle
              </button>
              <button onClick={() => choose('Place')}>
                <MapPin />
                Place
              </button>
              <button
                onClick={() => {
                  choose(small ? 'Full size' : 'Small')
                  setSmall(!small)
                }}
              >
                {small ? <Maximize2 /> : <Minimize2 />}
                {small ? 'Full size' : 'Small'}
              </button>
              <a href={live ? '/?story=' + story.id : '/?env=retrofutura'}>
                <ArrowLeft />
                Back to Avatar
              </a>
            </div>
          )}
          <p>
            {state?.mode === 'Follow'
              ? 'Choose More → Move me to move your marker.'
              : state?.xr
                ? 'Point at the floor, then pinch or press the trigger to select.'
                : 'Select the paving to walk. Choose Follow to walk together.'}
          </p>
          {ar && <p>Before entering AR, check for obstacles the headset may miss.</p>}
          {enabled && (
            <p className="walk-tip">
              {status === 'Listening'
                ? 'Listening · Select Send when you finish.'
                : canDirect
                  ? 'Select Move to give a walking command without stopping the answer.'
                  : only
                    ? 'Try “walk right”, then Send. No Hub requests.'
                    : 'Talk, then Send. Questions go to the Hub pool.'}
            </p>
          )}
        </div>
      </div>
      <CrisisHelp />
    </main>
  )
}
