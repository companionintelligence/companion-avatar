import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  Play,
  RotateCcw,
  Square,
  Users,
  Mic,
  ArrowUp,
  MessageCircle,
  X,
  Disc3,
  Monitor,
  Volume2,
  VolumeX,
  RefreshCw
} from 'lucide-react'
import type { JuneTalk, SceneConfig, TourPlayback } from '@ci-avatar/core'
import './bay.css'

type Framing = NonNullable<SceneConfig['bayFraming']>

const transport = {
  Intro: { label: 'Play tour introduction', Icon: Play },
  Stop: { label: 'Stop tour audio', Icon: Square },
  Replay: { label: 'Replay tour answer', Icon: RotateCcw }
}

export function BayControls({
  framing,
  onFramingChange,
  talk,
  scripted,
  talking,
  playback,
  ask
}: {
  framing: Framing
  onFramingChange: (framing: Framing) => void
  talk?: JuneTalk
  scripted: boolean
  talking: boolean
  playback?: TourPlayback
  ask: (q: string) => void
}) {
  const control = playback && transport[playback.action]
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
        <div>
          <strong>Night shift</strong>
          <span>June · {scripted ? 'Scripted tour' : 'Model chat'}</span>
        </div>
        <div className="bay-camera">
          <Camera aria-hidden="true" size={17} />
          <select
            className="bay-framing"
            aria-label="Camera framing"
            title="Camera framing"
            value={framing}
            onChange={(event) => onFramingChange(event.currentTarget.value as Framing)}
          >
            <option value="room">Room</option>
            <option value="full">Full body</option>
            <option value="mid">Waist up</option>
            <option value="upper">Portrait</option>
            <option value="head">Close-up</option>
          </select>
        </div>
      </div>
      <div className="bay-switches">
        {document.querySelector('meta[name="avatar-live-stories"]') && (
          <button onClick={() => location.assign('/?story=supper')}>
            <Users />
            Live stories
          </button>
        )}
        {playback && control && (
          <button
            type="button"
            className="bay-playback"
            aria-label={control.label}
            title={control.label}
            onClick={playback.run}
          >
            <control.Icon
              aria-hidden="true"
              size={17}
              fill={playback.action === 'Replay' ? 'none' : 'currentColor'}
            />
            <span>{playback.action}</span>
          </button>
        )}
        {talk ? (
          <>
            <button aria-pressed={talk.stage === 'recording'} onClick={talk.toggle}>
              {talk.stage === 'recording' ? <ArrowUp /> : <Mic />}
              {talk.label}
            </button>
            {talk.stage === 'idle' ? (
              <button onClick={() => ask('What is Companion Intelligence and how can I try it?')}>
                <MessageCircle />
                Meet CI
              </button>
            ) : (
              <button onClick={talk.cancel}>
                <X />
                Discard
              </button>
            )}
          </>
        ) : (
          <>
            <button onClick={() => ask('Show me the tape drives')}>
              <Disc3 />
              Tape drives
            </button>
            <button onClick={() => ask('What is on the green screen?')}>
              <Monitor />
              Green screen
            </button>
          </>
        )}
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
          {error ? <RefreshCw /> : sound ? <VolumeX /> : <Volume2 />}
          {error ? 'Retry sound' : sound ? 'Mute room' : 'Room sound'}
        </button>
      </div>
      {talk?.error && <p role="alert">{talk.error}</p>}
    </section>
  )
}
