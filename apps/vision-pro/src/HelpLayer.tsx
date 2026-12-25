import type { CSSProperties } from 'react'
import { CrisisHelp, useCrisisHelpShown } from '@ci-avatar/core'

const box: CSSProperties = { position: 'absolute', top: 0, left: 0, right: 0 }

/**
 * The card that says where to find help, on a spatial layer of its own, `depth` points in front of the page.
 *
 * A layer is as large as its element. The card hangs in the element and gives it no height, so the element brings one,
 * or the layer would show nothing. It is there only while the card is: nothing behind a layer can be pinched. For the crisis
 * line it has room for that card and the space above it. The numbers for an emergency need the height of the page.
 */
export function HelpLayer({ depth, onAllNumbers }: { depth: number; onAllNumbers?: () => void }) {
  const dangers = useCrisisHelpShown()
  if (!dangers.length) return null
  const height = dangers.includes('emergency') ? '100%' : '24rem'
  return (
    <div {...{ 'enable-xr': true }} style={{ ...box, height, ['--xr-back' as string]: depth }}>
      <CrisisHelp onAllNumbers={onAllNumbers} />
    </div>
  )
}
