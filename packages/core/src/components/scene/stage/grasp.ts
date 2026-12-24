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
  const listeners = {
    pointerdown: press,
    pointermove: drag,
    pointerup: lift,
    pointercancel: lift,
    wheel: grasped
  } as Record<string, EventListener>
  for (const [type, listener] of Object.entries(listeners))
    surface.addEventListener(type, listener, { passive: true })
  return () => {
    for (const [type, listener] of Object.entries(listeners)) surface.removeEventListener(type, listener)
  }
}
