import { useEffect, useRef, useState } from 'react'
import './bay.css'

export function BayControls({
  scripted,
  talking,
  ask
}: {
  scripted: boolean
  talking: boolean
  ask: (q: string) => void
}) {
  const [sound, setSound] = useState(false)
  const [error, setError] = useState(false)
  const bed = useRef<HTMLAudioElement>(null)
  useEffect(() => {
    if (bed.current) bed.current.volume = talking ? 0.09 : 0.34
  }, [talking])
  useEffect(() => {
    const pause = () => {
      if (document.hidden) bed.current?.pause()
    }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [])
  return (
    <section className="bay-console" aria-label="Bay 07 tour">
      <div className="bay-label">
        <strong>Night shift</strong> <span>June · {scripted ? 'Scripted tour' : 'Model chat'}</span>
      </div>
      <div className="bay-switches">
        <button onClick={() => ask('Show me the tape drives')}>Tape drives</button>
        <button onClick={() => ask('What is on the green screen?')}>Green screen</button>
        <audio
          ref={bed}
          preload="none"
          loop
          src="/assets/environments/bay07.wav"
          onPlaying={() => setSound(true)}
          onPause={() => setSound(false)}
        />
        <button
          aria-pressed={sound}
          onClick={() => {
            const audio = bed.current
            if (!audio) return
            setError(false)
            if (!audio.paused) audio.pause()
            else void audio.play().catch(() => setError(true))
          }}
        >
          {error ? 'Retry sound' : sound ? 'Mute room' : 'Room sound'}
        </button>
      </div>
    </section>
  )
}
