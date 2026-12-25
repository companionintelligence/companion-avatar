import { useRef } from 'react'
import { Ban, CircleHelp, Gamepad2, Hand, MousePointer2, Mic, X } from 'lucide-react'

export function Guide({ voice }: { voice: boolean }) {
  const guide = useRef<HTMLDialogElement>(null)
  return (
    <>
      <button
        className="walk-help"
        type="button"
        aria-label="How to walk"
        title="How to walk"
        aria-haspopup="dialog"
        onClick={() => guide.current?.showModal()}
      >
        <CircleHelp aria-hidden="true" />
      </button>
      <dialog className="walk-guide" aria-labelledby="walk-guide-title" ref={guide}>
        <div className="guide-title">
          <h2 id="walk-guide-title">How to walk</h2>
          <button type="button" aria-label="Close guide" onClick={() => guide.current?.close()}>
            <X />
          </button>
        </div>
        <p>Place your companion on clear floor. Select another spot to walk there.</p>
        <dl>
          <dt>
            <Hand /> Hands
          </dt>
          <dd>Point, then pinch and release to select. Choose Stay to stop the walk.</dd>
          <dt>
            <Gamepad2 /> Controllers
          </dt>
          <dd>
            Point and press the trigger. Squeeze and release the grip to stop walking on supported controllers.
          </dd>
          <dt>
            <MousePointer2 /> Touch or mouse
          </dt>
          <dd>Tap or click the ground. Choose Follow, then More → Move me to move your marker.</dd>
          {voice && (
            <>
              <dt>
                <Mic /> Voice
              </dt>
              <dd>Select Talk, say “follow me” or “step back”, then Send. Stay cancels a pending move.</dd>
            </>
          )}
          <dt>
            <Ban /> Obstacles
          </dt>
          <dd>
            Use More → Mark obstacle for objects the room missed. Select the mark again to clear it. Stay inside a
            clear, level play area.
          </dd>
        </dl>
      </dialog>
    </>
  )
}
