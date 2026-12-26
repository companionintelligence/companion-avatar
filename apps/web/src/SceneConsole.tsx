import { useEffect, useRef, useState } from 'react'
import {
  Bike,
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  ScanSearch,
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
  SCENES,
  StageState,
  MuseumView,
  exhibitNames,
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
  const museum = scene.id.startsWith('museum-')
  const [reveal, setReveal] = useState(false)
  const [view] = useSimpleStore(MuseumView)
  const [{ using }] = useSimpleStore(StageState)
  const cases = scene.stage.things
  const index = museum && view.room === scene.id ? cases.findIndex(({ id }) => id === view.exhibit) : -1
  const exhibit = cases[index]
  const inspect = (i: number) =>
    MuseumView.set({ room: scene.id, exhibit: cases[(i + cases.length) % cases.length].id })
  const action = exhibit?.use && (using.includes(exhibit.id) ? exhibit.use.off : exhibit.use.on)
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
    <section
      className={museum ? 'bay-console museum-console' : 'bay-console'}
      aria-label={`${scene.title ?? scene.label} tour`}
    >
      <div className="bay-label">
        <div>
          {museum ? (
            <select
              className="museum-rooms"
              aria-label="Museum room"
              title="Changing rooms starts a new conversation"
              value={scene.id}
              onChange={(event) => location.assign('?env=' + event.currentTarget.value)}
            >
              {SCENES.filter(({ id }) => id.startsWith('museum-')).map(({ id, title }) => (
                <option key={id} value={id}>
                  {id.slice(7)} · {id === 'museum-1980s' ? 'Pixels' : title}
                </option>
              ))}
              <optgroup label="Working rooms">
                <option value="datacenter-1970s">Machine room</option>
                <option value="retrofutura">Bay 07 · Night shift</option>
              </optgroup>
            </select>
          ) : (
            <strong>{scene.title ?? scene.label}</strong>
          )}
          <span>
            {host} · {scripted ? 'Scripted tour' : 'Model chat'}
          </span>
        </div>
        {exhibit ? (
          <button className="museum-exit" onClick={() => MuseumView.set({})}>
            <X size={17} aria-hidden="true" /> Room
          </button>
        ) : (
          !nobody && (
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
          )
        )}
      </div>
      {exhibit && (
        <div className="museum-exhibit">
          <button aria-label="Previous exhibit" onClick={() => inspect(index - 1)}>
            <ChevronLeft />
          </button>
          <select
            aria-label="Exhibit"
            value={index}
            onChange={(event) => inspect(Number(event.currentTarget.value))}
          >
            {cases.map(({ id }, i) => (
              <option key={id} value={i}>
                {i + 1} / {cases.length} · {exhibitNames[id]}
              </option>
            ))}
          </select>
          <button aria-label="Next exhibit" onClick={() => inspect(index + 1)}>
            <ChevronRight />
          </button>
        </div>
      )}
      <div className="bay-switches">
        {museum && !exhibit && (
          <button onClick={() => inspect(0)}>
            <ScanSearch /> Exhibits
          </button>
        )}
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
        {exhibit ? (
          <>
            <button onClick={() => ask('Tell me about the ' + exhibit.label)}>
              <BookOpen /> {exhibit.id === 'apple' ? 'Apple II' : 'Explain'}
            </button>
            {exhibit.id === 'apple' && (
              <button onClick={() => ask('Tell me about the IBM 5110')}>IBM 5110</button>
            )}
            {action && <button onClick={() => ask(action)}>{action}</button>}
          </>
        ) : talk ? (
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
            {museum && scripted && (
              <button
                onClick={() => {
                  ask(reveal ? 'What’s the answer?' : 'Quiz me')
                  setReveal(!reveal)
                }}
              >
                {reveal ? 'Answer' : 'Quiz me'}
              </button>
            )}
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
