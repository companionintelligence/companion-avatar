import { useEffect, useRef, useState } from 'react'
import {
  Bike,
  BookOpen,
  Camera,
  CookingPot,
  Play,
  RotateCcw,
  Square,
  Users,
  Mic,
  ArrowUp,
  MessageCircle,
  X,
  Disc3,
  Leaf,
  Monitor,
  MoonStar,
  Music,
  Telescope,
  Wrench,
  Volume2,
  VolumeX,
  RefreshCw
} from 'lucide-react'
import { useSimpleStore } from '@hexafield/simple-store/react'
import {
  AvatarState,
  nobodyHere,
  type JuneTalk,
  type SceneConfig,
  type SceneSpec,
  type TourPlayback
} from '@ci-avatar/core'
import './console.css'

type Framing = NonNullable<SceneConfig['bayFraming']>

const transport = {
  Intro: { label: 'Play tour introduction', Icon: Play },
  Stop: { label: 'Stop tour audio', Icon: Square },
  Replay: { label: 'Replay tour answer', Icon: RotateCcw }
}

/** The pictures a scene can give its questions. */
const icons = {
  bike: Bike,
  book: BookOpen,
  disc: Disc3,
  leaf: Leaf,
  moon: MoonStar,
  music: Music,
  pot: CookingPot,
  screen: Monitor,
  telescope: Telescope,
  wrench: Wrench
}

/** The panel of a scene with a host: the camera, the transport of the scripted tour, two questions and the room's sound. */
export function SceneConsole({
  scene,
  host,
  framing,
  onFramingChange,
  talk,
  scripted,
  talking,
  playback,
  ask
}: {
  scene: SceneSpec
  /** The avatar's name. */
  host: string
  framing: Framing
  onFramingChange: (framing: Framing) => void
  talk?: JuneTalk
  scripted: boolean
  talking: boolean
  playback?: TourPlayback
  ask: (q: string) => void
}) {
  const control = playback && transport[playback.action]
  const nobody = nobodyHere(useSimpleStore(AvatarState)[0])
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
    <section className="bay-console" aria-label={`${scene.title ?? scene.label} tour`}>
      <div className="bay-label">
        <div>
          <strong>{scene.title ?? scene.label}</strong>
          <span>
            {host} · {scripted ? 'Scripted tour' : 'Model chat'}
          </span>
        </div>
        {!nobody && (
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
        )}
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
            <button data-on={talk.stage === 'recording'} onClick={talk.toggle}>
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
            {scene.guide?.asks.map(({ label, ask: question, icon }) => {
              const Icon = icons[icon as keyof typeof icons] ?? MessageCircle
              return (
                <button key={label} onClick={() => ask(question)}>
                  <Icon />
                  {label}
                </button>
              )
            })}
          </>
        )}
        {scene.sound && (
          <>
            <audio
              ref={bed}
              preload="none"
              loop
              src={scene.sound}
              onPlaying={() => setSound(true)}
              onPause={() => setSound(false)}
            />
            <button
              // Not aria-pressed: its label changes, and "Mute room, pressed" would say the opposite.
              data-on={sound}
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
          </>
        )}
      </div>
      {talk?.error && <p role="alert">{talk.error}</p>}
    </section>
  )
}
