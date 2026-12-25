import { useXR, XRSpace } from '@react-three/xr'
import { useEffect, useMemo } from 'react'

import { closeCrisisHelp, useCrisisHelpFor } from '../../services/crisis/crisisHelp'
import { useAnswerNotice } from '../../services/llm/useModelAnswers'
import { HELP_SIGNS, noticeSign, paintSign, SIGN_PIXELS_PER_METRE, type Paragraph } from './signs'

/** A sign one metre ahead of the viewer, over everything else. `bottom` is its lower edge, in metres from eye level. */
function Sign({ paragraphs, bottom, onSelect }: { paragraphs: Paragraph[]; bottom: number; onSelect?: () => void }) {
  const texture = useMemo(() => paintSign(paragraphs), [paragraphs])
  useEffect(() => () => texture.dispose(), [texture])
  const width = texture.image.width / SIGN_PIXELS_PER_METRE
  const height = texture.image.height / SIGN_PIXELS_PER_METRE
  return (
    <mesh position={[0, bottom + height / 2, -1]} renderOrder={1000} onClick={onSelect}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent depthTest={false} toneMapped={false} />
    </mesh>
  )
}

function Signs() {
  const notice = useAnswerNotice()
  const paragraphs = useMemo(() => noticeSign(notice), [notice])
  const [danger] = useCrisisHelpFor()
  return (
    <XRSpace space="viewer">
      <Sign paragraphs={paragraphs} bottom={-0.4} />
      {danger && <Sign paragraphs={HELP_SIGNS[danger]} bottom={-0.3} onSelect={closeCrisisHelp} />}
    </XRSpace>
  )
}

/**
 * What the page says above the chat field, and where to find help (CrisisHelp), as signs in the scene. In VR and AR
 * nothing of the page is in sight, and entering either turns the microphone on. The signs keep to the lower part of the
 * view. The links are on the page, where the card is still open when the person comes back to it. A phone shows the page
 * over its camera, and so needs no signs.
 */
export function XRNotice() {
  const alone = useXR(({ session }) => Boolean(session) && session?.domOverlayState?.type !== 'screen')
  return alone ? <Signs /> : null
}
