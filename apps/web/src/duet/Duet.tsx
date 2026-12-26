import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, ArrowLeftRight, ChevronRight, Play, Square } from 'lucide-react'
import { characterFor, duetSources, rehearsals } from '@ci-avatar/core/components/duet'
import { CinemaExport } from '../cinema/CinemaExport'
import { Stage } from './Stage'
import { type Cast, type Line, type Part, DuetPlayer, readScript } from './audio'
import './duet.css'

const actors = duetSources.map((source) => characterFor(source)!)
const sample = JSON.stringify(
  [
    { speaker: 1, text: 'Did you hear that?', audio: 'one.wav' },
    { speaker: 2, text: 'The tape just finished.', audio: 'two.wav' }
  ],
  null,
  2
)
const voice = (name: string) =>
  name
    .split('_')
    .at(-1)!
    .replace(/^./, (letter) => letter.toUpperCase())

export function Duet() {
  const [player] = useState(() => new DuetPlayer())
  const [cast, setCast] = useState<Cast>([actors[0], actors[1]])
  const [take, setTake] = useState(0)
  const [custom, setCustom] = useState<Line[]>()
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null)
  const [visible, setVisible] = useState(false)
  const [prepared, setPrepared] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [cursor, setCursor] = useState(-1)
  const [problem, setProblem] = useState('')
  const [importError, setImportError] = useState('')
  const [reading, setReading] = useState(false)
  const [retry, setRetry] = useState(0)
  const active = playing ? cursor : -1
  const ready = visible && prepared && !reading
  const lines = useMemo<Line[]>(
    () => (take < 0 ? custom! : rehearsals[take].lines.map((text, i) => ({ text, part: (i % 2) as Part }))),
    [custom, take]
  )
  const stop = useCallback(() => player.stop(), [player])
  useEffect(() => {
    const hide = () => {
      if (document.hidden) stop()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') stop()
    }
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('keydown', escape)
      player.dispose()
    }
  }, [player, stop])
  useEffect(() => {
    const ctrl = new AbortController()
    setPrepared(false)
    setProblem('')
    void player.prepare(lines, cast, ctrl.signal).then(
      () => {
        if (!ctrl.signal.aborted) setPrepared(true)
      },
      () => {
        if (!ctrl.signal.aborted)
          setProblem(
            take < 0
              ? 'Check your audio files. Each line can run up to 30 seconds, the conversation up to two minutes.'
              : 'Could not load the recordings. Check your connection and try again.'
          )
      }
    )
    return () => {
      ctrl.abort()
      player.stop()
    }
  }, [player, lines, cast, take, retry])
  useEffect(() => {
    if (!playing) return
    let frame = 0
    const tick = () => {
      setCursor(player.index)
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [player, playing])
  async function play() {
    if (!ready || playing) return false
    setPlaying(true)
    const completed = await player.play()
    setPlaying(false)
    setCursor(-1)
    return completed
  }
  async function load(files: File[]) {
    setImportError('')
    setReading(true)
    try {
      const scripts = files.filter((file) => file.name.toLowerCase().endsWith('.json'))
      if (scripts.length !== 1 || scripts[0].size > 16384)
        throw Error('Choose one small JSON script with its recordings.')
      const imported = readScript(await scripts[0].text(), files)
      setCustom(imported)
      setTake(-1)
    } catch (e) {
      setImportError(e instanceof Error ? e.message : 'Could not read that script.')
    } finally {
      setReading(false)
    }
  }
  function choose(part: Part, id: string) {
    const actor = actors.find((actor) => actor.id === id)!
    setVisible(false)
    setCast(part === 0 ? [actor, cast[1]] : [cast[0], actor])
  }
  return (
    <main className="duet">
      <header>
        <a href="?gallery=people">
          <ArrowLeft size={18} aria-hidden />
          Companion Avatar
        </a>
        <span>Machine room</span>
      </header>
      <div className="duet-body">
        <section aria-label="Preview and playback">
          <div className="duet-stage">
            <Stage cast={cast} player={player} canvas={setCanvas} ready={setVisible} />
            {!visible && <p role="status">Preparing the room…</p>}
          </div>
          <div className="duet-transport">
            <button type="button" disabled={!ready && !playing} onClick={playing ? stop : play}>
              {playing ? (
                <Square size={16} fill="currentColor" aria-hidden />
              ) : (
                <Play size={17} fill="currentColor" aria-hidden />
              )}
              {playing ? 'Stop' : 'Play scene'}
            </button>
            <span aria-live="polite">
              {active >= 0
                ? cast[lines[active].part].name + ' · ' + lines[active].text
                : playing
                  ? '…'
                  : take < 0
                    ? 'Local audio · ' + lines.length + ' lines'
                    : 'Scripted · 4 lines'}
            </span>
          </div>
          {problem && (
            <p role="alert">
              {problem}{' '}
              <button type="button" onClick={() => setRetry((value) => value + 1)}>
                Retry
              </button>
            </p>
          )}
          <CinemaExport canvas={ready ? canvas : null} mix={player.mix} playing={playing} onPlay={play} onStop={stop} />
        </section>
        <section aria-labelledby="duet-title">
          <h1 id="duet-title">Two voices</h1>
          <p>Pair two presenters for a short conversation.</p>
          <fieldset disabled={playing || reading}>
            <label>
              Script
              <select aria-label="Script" value={take} onChange={(event) => setTake(Number(event.target.value))}>
                {rehearsals.map(({ title }, i) => (
                  <option key={title} value={i}>
                    {title}
                  </option>
                ))}
                {custom && <option value="-1">My recordings</option>}
              </select>
            </label>
            <div className="duet-cast">
              {cast.map((actor, i) => (
                <label key={i}>
                  {i === 0 ? 'Left' : 'Right'}
                  <select
                    aria-label={i === 0 ? 'Left' : 'Right'}
                    value={actor.id}
                    onChange={(event) => choose(i as Part, event.target.value)}
                  >
                    {actors.map((person) => (
                      <option key={person.id} value={person.id} disabled={person === cast[1 - i]}>
                        {person.name}
                        {take < 0 ? '' : ' · ' + voice(person.voice.kokoro)}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <button
                type="button"
                aria-label="Swap presenters"
                onClick={() => {
                  setVisible(false)
                  setCast([cast[1], cast[0]])
                }}
              >
                <ArrowLeftRight size={18} aria-hidden />
              </button>
            </div>
          </fieldset>
          <ol aria-label="Conversation">
            {lines.map((line, i) => (
              <li key={i} data-part={line.part} aria-current={active === i ? 'step' : undefined}>
                <b>{cast[line.part].name}</b>
                <span>{line.text}</span>
              </li>
            ))}
          </ol>
          <details>
            <summary>
              <ChevronRight size={17} aria-hidden /> Use your own recordings
            </summary>
            <p>
              Select a JSON script and its audio files together. Use speaker 1 for the left presenter and 2 for the
              right. Audio and captions stay in this tab.
            </p>
            <a href={'data:application/json;charset=utf-8,' + encodeURIComponent(sample)} download="duet.json">
              Download a sample script
            </a>
            <label>
              2–12 lines · WAV, M4A, MP3 or OGG · 24 MB total
              <input
                type="file"
                multiple
                disabled={playing || reading}
                accept=".json,.wav,.m4a,.mp3,.ogg"
                onChange={(event) => {
                  const files = Array.from(event.currentTarget.files ?? [])
                  event.currentTarget.value = ''
                  if (files.length) void load(files)
                }}
              />
            </label>
            {importError && <p role="alert">{importError}</p>}
          </details>
        </section>
      </div>
    </main>
  )
}
