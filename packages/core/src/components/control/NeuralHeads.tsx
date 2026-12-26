import { useSimpleStore } from '@hexafield/simple-store/react'
import { ScanFace, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AvatarOptions } from '../scene/avatar/AvatarOptions'
import { importHeads, localHeads } from '../scene/splats/localHeads'

export function NeuralHeads({ current, onChoose }: { current: string; onChoose: (source: string) => void }) {
  const [heads] = useSimpleStore(localHeads)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const request = useRef(0)
  useEffect(
    () => () => {
      request.current++
    },
    []
  )
  const load = async (files: File[]) => {
    if (!files.length) return
    const id = ++request.current
    setPending(true)
    setError('')
    try {
      const pack = await importHeads(files)
      if (id !== request.current) return
      localHeads.set(pack)
      onChoose(pack[0].source)
    } catch (reason) {
      if (id === request.current) setError(reason instanceof Error ? reason.message : 'Could not open the heads.')
    } finally {
      if (id === request.current) setPending(false)
    }
  }
  return (
    <div className="neural-heads">
      <input
        hidden
        ref={input}
        type="file"
        accept=".splat,.face"
        multiple
        aria-label="Neural head files"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? [])
          event.currentTarget.value = ''
          void load(files)
        }}
      />
      <button type="button" onClick={() => input.current?.click()} disabled={pending}>
        <ScanFace size={18} aria-hidden />
        {pending ? 'Opening…' : heads.length ? 'Replace neural heads' : 'Add neural heads'}
      </button>
      {heads.map((head) => (
        <button
          key={head.source}
          type="button"
          aria-pressed={current === head.source}
          onClick={() => onChoose(head.source)}
        >
          {head.name}
        </button>
      ))}
      {!!heads.length && (
        <button
          type="button"
          disabled={pending}
          aria-label="Remove local heads"
          onClick={() => {
            if (heads.some((h) => h.source === current)) onChoose(AvatarOptions.Greg)
            localHeads.set([])
            setError('')
          }}
        >
          <Trash2 size={17} aria-hidden />
        </button>
      )}
      <small>Select matching .splat and .face files together. Up to four heads, local to this session.</small>
      {error && <span role="alert">{error}</span>}
    </div>
  )
}
