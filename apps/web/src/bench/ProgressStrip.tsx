import type { Progress } from './run'

/** What the test is doing, along the bottom edge. A plain strip, so that it costs the graphics chip next to nothing. */
export const ProgressStrip = ({ done, text, awake }: Progress & { awake: boolean }) => (
  <div className="bench-strip" role="status">
    <div className="bench-bar" style={{ transform: `scaleX(${done})` }} />
    <strong>Device test: about 90 seconds</strong>
    <span>{text}</span>
    {!awake && (
      <span className="bench-touch">Touch this {'wakeLock' in navigator ? 'once' : 'now and then'}, so that the screen stays on.</span>
    )}
    <span>Please leave the page open until the result appears. Nothing is sent anywhere.</span>
  </div>
)
