import { slip } from './onlooker'

/**
 * Tells when the visitor takes hold of the picture: a drag, a second finger, or the wheel. A tap is an order, or
 * nothing at all, and leaves the view as it is.
 */
export function onGrasp(surface: HTMLElement, grasped: () => void): () => void {
  let from: { x: number; y: number } | undefined
  const press = ({ isPrimary, clientX: x, clientY: y }: PointerEvent) => {
    from = isPrimary ? { x, y } : undefined
    if (!isPrimary) grasped()
  }
  const drag = ({ isPrimary, clientX, clientY }: PointerEvent) => {
    if (!from || !isPrimary || Math.hypot(clientX - from.x, clientY - from.y) <= slip) return
    from = undefined
    grasped()
  }
  const lift = () => {
    from = undefined
  }
  const listening = new AbortController()
  const options = { passive: true, signal: listening.signal }
  surface.addEventListener('pointerdown', press, options)
  surface.addEventListener('pointermove', drag, options)
  surface.addEventListener('pointerup', lift, options)
  surface.addEventListener('pointercancel', lift, options)
  surface.addEventListener('wheel', grasped, options)
  return () => listening.abort()
}
