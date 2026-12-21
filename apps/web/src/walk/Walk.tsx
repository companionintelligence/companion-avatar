import { useEffect, useRef, useState } from 'react'
import { Glasses, Footprints, Hand, Compass, MapPin, Move, MessageCircle, Ellipsis } from 'lucide-react'
import stories from '../live/stories.json'
import { LiveSession, type Mode } from '../live/session'
import { createWalk, type WalkState } from './engine'
import './walk.css'

export function Walk() {
  const story = stories.find((s) => s.id === new URLSearchParams(location.search).get('walk')) ?? stories[0]
  const live = !!document.querySelector('meta[name="avatar-live-stories"]')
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
  const mode = useRef<Mode>('Ready')
  const [voice, setVoice] = useState('')
  const voiceLabel = () => (mode.current === 'Listening' ? 'Send' : mode.current === 'Ready' ? 'Talk' : 'Stop')
  const speak = () => {
    if (mode.current === 'Listening') chat.current?.send()
    else if (mode.current === 'Ready') void chat.current?.record()
    else chat.current?.stop()
  }
  useEffect(() => {
    const ctrl = new AbortController()
    if (live)
      chat.current = new LiveSession(story, {
        state: (s) => {
          mode.current = s
          setVoice(voiceLabel())
        },
        error: setError,
        route: () => {},
        caption: (n, t) => setLine(n + ' · ' + t)
      })
    if (live) setVoice('Talk')
    if (!navigator.xr) setAR(false)
    else void navigator.xr.isSessionSupported('immersive-ar').then(setAR, () => setAR(false))
    void createWalk(
      screen.current!,
      story,
      { update: setState, session: chat.current, speak, voice: () => (live ? voiceLabel() : '') },
      ctrl.signal
    )
      .then((e) => {
        engine.current = e
      })
      .catch(() => setError('Unable to load the 3D view. Check WebGL and reload.'))
    return () => {
      ctrl.abort()
      chat.current?.dispose()
    }
    // A new walk always opens on a fresh URL.
  }, [story, live])
  const command = (c: string) => {
    engine.current?.command(c)
    setMore(false)
  }
  async function enter() {
    setError('')
    setMore(false)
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
          <small>Companion Avatar</small>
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
      <div className="walk-bottom">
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
            {voice && (
              <button onClick={speak}>
                <MessageCircle />
                {voice}
              </button>
            )}
            <button aria-label="More walk options" aria-expanded={more} onClick={() => setMore(!more)}>
              <Ellipsis />
            </button>
          </div>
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
          {live && <p>Send shares speech with your voice server and text with the Hub pool.</p>}
        </div>
      </div>
    </main>
  )
}
