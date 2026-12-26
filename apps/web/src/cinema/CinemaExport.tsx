import { useEffect, useRef, useState } from 'react'
import { Download, Film, X } from 'lucide-react'
import { recordScene, resumeForCapture, videoFormat, type Recording } from './record'
import './cinema.css'

export type CinemaProps = {
  canvas: HTMLCanvasElement | null
  mix: GainNode | null
  playing: boolean
  onPlay: () => Promise<boolean>
  onStop: () => void
}

export function CinemaExport({ canvas, mix, playing, onPlay, onStop }: CinemaProps) {
  const opening = useRef<AbortController | null>(null)
  const active = useRef<Recording | null>(null)
  const [busy, setBusy] = useState(false)
  const [video, setVideo] = useState<{ url: string; extension: string }>()
  const [message, setMessage] = useState('')
  const [webm, setWebm] = useState(false)
  const mp4Format = videoFormat('mp4')
  const webmFormat = videoFormat('webm')
  const format = webm || !mp4Format ? webmFormat : mp4Format
  useEffect(
    () => () => {
      if (video) URL.revokeObjectURL(video.url)
    },
    [video]
  )
  useEffect(
    () => () => {
      opening.current?.abort()
      active.current?.finish(false)
      active.current = null
    },
    []
  )

  const preview = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (playing) preview.current?.pause()
  }, [playing])
  const cancel = () => {
    opening.current?.abort()
    active.current?.finish(false)
    onStop()
  }
  async function render() {
    if (!canvas || !mix || playing || opening.current || active.current || !format) return
    setBusy(true)
    setMessage('Recording the scene and both voices. Keep this tab visible.')
    const controller = new AbortController()
    opening.current = controller
    let take: Recording | undefined
    const hidden = () => {
      if (document.hidden) cancel()
    }
    document.addEventListener('visibilitychange', hidden)
    try {
      // On a first visit the context may still be suspended. Chromium's AAC encoder
      // can reject a track created before the context is running, even with a valid format.
      await resumeForCapture(mix.context, controller.signal)
      controller.signal.throwIfAborted()
      take = recordScene(canvas, mix, format)
      active.current = take
      const finished = take.finish
      void onPlay().then(finished, () => finished(false))
      const file = await take.result
      if (active.current !== take) return
      if (file) {
        setVideo({ url: URL.createObjectURL(file), extension: file.type === 'video/mp4' ? 'mp4' : 'webm' })
        setMessage('Ready to save. This recording stays in this tab.')
      } else setMessage('Export stopped. No file was saved.')
    } catch {
      take?.finish(false)
      if (take && active.current !== take) return
      if (take) onStop()
      if (controller.signal.aborted) setMessage('Export stopped. No file was saved.')
      else if (format === mp4Format && webmFormat) {
        setWebm(true)
        setMessage('MP4 recording stopped. Try again with WebM at 24 fps.')
      } else setMessage('Recording failed. Close other video apps or try a shorter scene.')
    } finally {
      document.removeEventListener('visibilitychange', hidden)
      opening.current = null
      if (!take || active.current === take) {
        active.current = null
        setBusy(false)
      }
    }
  }

  if (!format || (canvas && typeof canvas.captureStream !== 'function')) {
    return <p className="cinema-note">Video export needs a browser that can record a canvas with audio.</p>
  }
  return (
    <div className="cinema-tool">
      <div className="cinema-actions">
        {mp4Format && webmFormat && !busy && (
          <select
            aria-label="Video format"
            value={webm ? 'webm' : 'mp4'}
            disabled={playing}
            onChange={(event) => {
              setWebm(event.target.value === 'webm')
              setMessage('')
            }}
          >
            <option value="mp4">MP4 · 30 fps</option>
            <option value="webm">WebM · 24 fps</option>
          </select>
        )}
        {busy ? (
          <button type="button" onClick={cancel}>
            <X size={17} aria-hidden />
            Cancel export
          </button>
        ) : (
          <button type="button" onClick={render} disabled={!mix || !canvas || playing}>
            <Film size={17} aria-hidden />
            {video ? 'Record again' : 'Export video'}
          </button>
        )}
        {video && !busy && (
          <a href={video.url} download={'companion-duet.' + video.extension}>
            <Download size={17} aria-hidden />
            Save {video.extension.toUpperCase()}
          </a>
        )}
      </div>
      <p role="status" className="cinema-note">
        {message || 'Plays and records this scene locally, up to 3 minutes. Microphone excluded.'}
      </p>
      {video && !busy && (
        <video
          ref={preview}
          controls
          playsInline
          preload="metadata"
          src={video.url}
          aria-label="Review exported scene"
        />
      )}
    </div>
  )
}
