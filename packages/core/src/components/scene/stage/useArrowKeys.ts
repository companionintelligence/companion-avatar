import { useEffect } from 'react'
import { StageState, direct, stick } from '../../../services/stage'

const keys = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as const
type Key = keyof typeof keys

/** Where the arrow keys already mean something else. */
const taken = [
  'input',
  'textarea',
  'select',
  'video',
  'audio',
  'dialog',
  '[contenteditable]:not([contenteditable="false"])',
  ...['dialog', 'slider', 'listbox', 'menu', 'radiogroup', 'tablist', 'tree', 'grid', 'log', 'combobox'].map(
    (role) => `[role="${role}"]`
  )
].join(',')

/** The arrow keys walk the avatar about, up being away from the visitor. Escape stops it. */
export function useArrowKeys() {
  useEffect(() => {
    const held = new Set<Key>()
    const steer = () => {
      const [right, forward] = [...held].reduce(([x, y], key) => [x + keys[key][0], y + keys[key][1]], [0, 0])
      const length = Math.max(1, Math.hypot(right, forward))
      stick.right = right / length
      stick.forward = forward / length
    }
    const down = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest(taken)) return
      const { busy, gesturing } = StageState.get()
      if (event.key === 'Escape' && (busy || gesturing)) direct({ do: 'stop' })
      if (!(event.key in keys)) return
      event.preventDefault()
      held.add(event.key as Key)
      steer()
    }
    const up = (event: KeyboardEvent) => {
      if (held.delete(event.key as Key)) steer()
    }
    // A key let go while the window is away is never heard of.
    const release = () => {
      held.clear()
      steer()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', release)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', release)
      release()
    }
  }, [])
}
