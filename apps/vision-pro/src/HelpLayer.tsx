import type { CSSProperties } from 'react'
import { CrisisHelp, useCrisisHelp } from '@ci-avatar/core'

/** Room for the card at its highest, with the space above it. */
const box: CSSProperties = { position: 'absolute', top: 0, left: 0, right: 0, height: '24rem' }

/**
 * The card that says where to find help, on a spatial layer of its own, `depth` points in front of the page.
 *
 * A layer is as large as its element. The card hangs in the element and gives it no height, so the element brings one,
 * or the layer would show nothing. It is there only while the card is open: nothing behind a layer can be pinched.
 */
export function HelpLayer({ depth }: { depth: number }) {
  if (!useCrisisHelp()) return null
  return (
    <div {...{ 'enable-xr': true }} style={{ ...box, ['--xr-back' as string]: depth }}>
      <CrisisHelp />
    </div>
  )
}
