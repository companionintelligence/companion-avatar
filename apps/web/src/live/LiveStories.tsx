import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CrisisHelp, MODEL_NOTICE } from '@ci-avatar/core'
import { Mic, ArrowUp, Square, RotateCcw, Eye, BookOpen, X, Footprints, ArrowLeft, Trash2 } from 'lucide-react'
import { LiveSession, type Mode } from './session'
import stories from './stories.json'
import { mount } from './stage.mjs'
import './live.css'

export function LiveStories() {
  const id = new URLSearchParams(location.search).get('story')
  const story = stories.find((s) => s.id === id) ?? stories[0]
  const [mode, setMode] = useState<Mode>('Ready')
  const [ready, setReady] = useState(false)
  const [host, setHost] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [detail, setDetail] = useState(false)
  const [history, setHistory] = useState<{ name: string; text: string }[]>([])
  const [open, setOpen] = useState(false)
  const screen = useRef<HTMLDivElement>(null)
  const agent = useRef<LiveSession | null>(null)
  useEffect(() => {
    const ctrl = new AbortController()
    const session = new LiveSession(story, {
      state: setMode,
      route: setHost,
      error: setError,
      caption: (name, text) => setHistory((old) => [...old.slice(-60), { name, text }])
    })
    agent.current = session
    const hide = () => {
      if (document.hidden) session.stop()
    }
    document.addEventListener('visibilitychange', hide)
    const warm = session.prepare(ctrl.signal).then(
      () => true,
      () => false
    )
    mount(screen.current!, story, ctrl.signal, session.frame)
      .then(async () => {
        const online = await warm
        if (ctrl.signal.aborted) return
        if (!online) setError('The Hub is busy. Retry when a slot opens.')
        setReady(true)
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          setError('3D view unavailable. You can still chat.')
          setReady(true)
        }
      })
    return () => {
      ctrl.abort()
      session.dispose()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [story])
  const busy = mode !== 'Ready'
  const last = history.at(-1)
  const mic = mode === 'Listening' ? 'Send voice' : busy ? 'Stop' : 'Talk'
  return (
    <main className="live-stories" style={{ '--ink': story.accent } as CSSProperties}>
      <div ref={screen} className="live-view" aria-hidden="true" />
      <header>
        <div className="live-brand">
          <a href="/?env=retrofutura" aria-label="Back to Companion Avatar">
            <ArrowLeft aria-hidden="true" />
            Companion Avatar
          </a>
          <a href={'/?walk=' + story.id} style={{ color: story.accent }}>
            <Footprints aria-hidden="true" />
            Walk
          </a>
          <span>{host ? 'Qwen4 · ' + host : 'Hub pool · Qwen4'}</span>
        </div>
        <div className="live-tools">
          <select
            aria-label="Switch conversation"
            value={story.id}
            onChange={(e) => {
              agent.current?.stop()
              location.assign('/?story=' + e.target.value)
            }}
          >
            {stories.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {s.subject}
              </option>
            ))}
          </select>
          <button
            aria-label="Scene detail"
            aria-pressed={detail}
            title="Scene detail"
            onClick={() => {
              if (agent.current) agent.current.detail = !detail
              setDetail(!detail)
            }}
          >
            <Eye />
          </button>
          <button aria-label="Conversation history" aria-expanded={open} onClick={() => setOpen(!open)}>
            <BookOpen />
          </button>
          <button aria-label="Fresh conversation" title="Fresh conversation" onClick={() => location.reload()}>
            <RotateCcw />
          </button>
        </div>
      </header>
      {open && (
        <section className="live-log" aria-label="Transcript">
          <button aria-label="Close history" onClick={() => setOpen(false)}>
            <X />
          </button>
          <h2>Conversation</h2>
          {!history.length && <p>Ask {story.name} a question to start.</p>}
          {history.map((l, i) => (
            <p key={i}>
              <b>{l.name}</b> {l.text}
            </p>
          ))}
        </section>
      )}
      <section className="live-foot">
        <div className="live-cue" aria-live="polite">
          <div>
            <b>{mode === 'Listening' ? 'You' : (last?.name ?? story.name)}</b>
            <span data-mode={ready ? mode : 'Loading'}>{ready ? mode : 'Getting ready…'}</span>
          </div>
          {error ? (
            <p role="alert">{error}</p>
          ) : mode === 'Listening' ? (
            <p>Listening…</p>
          ) : last ? (
            <p>{last.text}</p>
          ) : (
            <p>{story.hint}</p>
          )}
        </div>
        <p className="live-notice">{MODEL_NOTICE}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!ready || busy || !message.trim()) return
            agent.current?.ask(message)
            setMessage('')
          }}
        >
          <div>
            <input
              aria-label="Question"
              placeholder={'Ask ' + story.name + '…'}
              autoComplete="off"
              maxLength={500}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
            {/* Off by `disabled` it would drop the focus it was pressed with. */}
            <button type="submit" aria-label="Send message" aria-disabled={!message.trim() || !ready || busy}>
              <ArrowUp />
            </button>
          </div>
          <button
            type="button"
            disabled={!ready}
            aria-label={mic}
            className="live-talk"
            onClick={() => {
              if (mode === 'Listening') agent.current?.send()
              else if (busy) agent.current?.stop()
              else void agent.current?.record()
            }}
          >
            {mode === 'Listening' ? <ArrowUp size={18} /> : busy ? <Square size={15} /> : <Mic size={18} />}
            {mic}
          </button>
        </form>
        <div className="live-info">
          {mode === 'Listening' ? (
            <button onClick={() => agent.current?.stop()}>
              <Trash2 size={16} />
              Discard recording
            </button>
          ) : (
            'Send shares speech with the voice server and text with the Hub pool.'
          )}
        </div>
      </section>
      <CrisisHelp />
    </main>
  )
}
