import { useState } from 'react'
import type { JuneTalk, SceneConfig, TourPlayback } from '@ci-avatar/core'

type Framing = NonNullable<SceneConfig['bayFraming']>
const icons = {
  Intro: 'M7 4l13 8-13 8z',
  Replay: 'M4 9a8.5 8.5 0 1 1 .4 7M4 3v6h6',
  Stop: 'M6 6h12v12H6z',
  microphone: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4M9 22h6',
  tape: 'M2 5h20v14H2zM6 15h12M9 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M20 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  screen: 'M3 4h18v14H3zM7 21h10M6 12h3l2-5 2 8 2-5h3',
  room: 'M3 20V4h18v16zM3 4l5 5h8l5-5M3 20l5-5h8l5 5M8 9v6M16 9v6',
  full: 'M3 7V3h4M17 3h4v4M3 17v4h4M17 21h4v-4M14 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M7 11h10M12 11v4l-3 4M12 15l3 4',
  upper: 'M3 7V3h4M17 3h4v4M3 17v4h4M17 21h4v-4M15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0M6 18a7 7 0 0 1 12 0',
  hand: 'M7 13V5a1.6 1.6 0 0 1 3.2 0v6-2a1.6 1.6 0 0 1 3.2 0v2-1a1.6 1.6 0 0 1 3.2 0v2a1.6 1.6 0 0 1 3.2 0v4a6 6 0 0 1-6 6h-2q-3 0-5-3l-4-6q.6-2 2.5-.6L7 14',
  close: 'M6 6l12 12M18 6L6 18'
}
function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="23"
      height="23"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  )
}
const views = [
  ['room', 'Room'],
  ['full', 'Full body'],
  ['upper', 'Portrait']
] as const

export function SpatialGuide({
  playback,
  talk,
  scripted,
  framing,
  changeView,
  ask
}: {
  playback?: TourPlayback
  talk?: JuneTalk
  scripted: boolean
  framing: Framing
  changeView: (view: Framing) => void
  ask: (text: string) => void
}) {
  const [help, setHelp] = useState(false)
  const stop = playback?.action === 'Stop'
  return (
    <section className="vision-guide" aria-label="June’s tour">
      <header>
        <div>
          <strong>Bay 07</strong>
          <span>June · {scripted ? 'Recorded tour' : 'Model chat'}</span>
        </div>
        <button
          aria-expanded={help}
          aria-label="How to interact"
          aria-controls="vision-inputs"
          onClick={() => setHelp(!help)}
        >
          <Icon name={help ? 'close' : 'hand'} />
        </button>
      </header>
      <div id="vision-inputs" hidden={!help}>
        <strong>Look and pinch</strong>
        <p>Look at a button, then touch your thumb and index finger together. You can also point and click.</p>
        <p>Choose a topic to hear June. Use Chat to read past replies.</p>
      </div>
      <div className="vision-options" role="group" aria-label="Camera framing">
        {views.map(([id, name]) => (
          <button key={id} onClick={() => changeView(id)} aria-pressed={framing === id}>
            <Icon name={id} />
            {name}
          </button>
        ))}
      </div>
      {playback && (
        <button className="vision-primary" onClick={playback.run}>
          <Icon name={playback.action} />
          {stop ? 'Stop audio' : playback.action === 'Intro' ? 'Meet June' : 'Replay answer'}
        </button>
      )}
      {talk && (
        <button className="vision-primary" onClick={talk.toggle} aria-pressed={talk.stage === 'recording'}>
          <Icon name="microphone" />
          {talk.label}
        </button>
      )}
      {talk?.error && <p role="alert">{talk.error}</p>}
      {talk && talk.stage !== 'idle' ? (
        <button onClick={talk.cancel}>
          <Icon name="close" />
          Discard
        </button>
      ) : (
        <div className="vision-topics">
          <button disabled={stop} onClick={() => ask('Show me the tape drives')}>
            <Icon name="tape" />
            Tape drives
          </button>
          <button disabled={stop} onClick={() => ask('What is on the green screen?')}>
            <Icon name="screen" />
            Green screen
          </button>
        </div>
      )}
    </section>
  )
}
