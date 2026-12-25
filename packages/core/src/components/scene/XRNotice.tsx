import { useXR, XRSpace } from '@react-three/xr'
import { useEffect, useMemo } from 'react'
import * as THREE from 'three'

import { closeCrisisHelp, CRISIS_TEXT, CRISIS_TITLE, useCrisisHelp } from '../../services/crisis/crisisHelp'
import { useAnswerNotice } from '../../services/llm/useModelAnswers'

/** A paragraph on a sign: its text, and its letters' size in canvas pixels. */
interface Paragraph {
  text: string
  size: number
  bold?: boolean
}

const WIDTH = 900
const PADDING = 32
const PIXELS_PER_METRE = 1800

const font = ({ size, bold }: Paragraph) => `${bold ? 700 : 500} ${size}px Manrope, system-ui, sans-serif`

function wrap(context: CanvasRenderingContext2D, text: string): string[] {
  const rows: string[] = []
  for (const word of text.split(' ')) {
    const longer = rows.length ? `${rows[rows.length - 1]} ${word}` : word
    if (rows.length && context.measureText(longer).width <= WIDTH - 2 * PADDING) rows[rows.length - 1] = longer
    else rows.push(word)
  }
  return rows
}

function paint(paragraphs: Paragraph[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (context) {
    const rows = paragraphs.flatMap((paragraph) => {
      context.font = font(paragraph)
      return wrap(context, paragraph.text).map((text) => ({ ...paragraph, text }))
    })
    canvas.width = WIDTH
    canvas.height = rows.reduce((height, { size }) => height + size * 1.35, 2 * PADDING)
    context.fillStyle = 'rgba(16, 35, 37, 0.92)'
    context.roundRect(0, 0, canvas.width, canvas.height, PADDING)
    context.fill()
    context.fillStyle = '#ffffff'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    let top = PADDING
    for (const row of rows) {
      context.font = font(row)
      context.fillText(row.text, WIDTH / 2, top + row.size * 0.675)
      top += row.size * 1.35
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** A sign one metre ahead of the viewer, over everything else. `bottom` is its lower edge, in metres from eye level. */
function Sign({ paragraphs, bottom, onSelect }: { paragraphs: Paragraph[]; bottom: number; onSelect?: () => void }) {
  const texture = useMemo(() => paint(paragraphs), [paragraphs])
  useEffect(() => () => texture.dispose(), [texture])
  const width = texture.image.width / PIXELS_PER_METRE
  const height = texture.image.height / PIXELS_PER_METRE
  return (
    <mesh position={[0, bottom + height / 2, -1]} renderOrder={1000} onClick={onSelect}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent depthTest={false} toneMapped={false} />
    </mesh>
  )
}

const CRISIS: Paragraph[] = [
  { text: CRISIS_TITLE, size: 44, bold: true },
  { text: CRISIS_TEXT, size: 38 },
  { text: 'Close', size: 44, bold: true }
]

function Signs() {
  const notice = useAnswerNotice()
  // One sentence to a row.
  const paragraphs = useMemo(() => (notice.match(/[^.]+\./g) ?? []).map((text) => ({ text: text.trim(), size: 36 })), [notice])
  const help = useCrisisHelp()
  return (
    <XRSpace space="viewer">
      <Sign paragraphs={paragraphs} bottom={-0.4} />
      {help && <Sign paragraphs={CRISIS} bottom={-0.3} onSelect={closeCrisisHelp} />}
    </XRSpace>
  )
}

/**
 * What the page says above the chat field, and where to find help (CrisisHelp), as signs in the scene. In VR and AR
 * nothing of the page is in sight, and entering either turns the microphone on. The signs keep to the lower part of the
 * view. The links are on the page, where the card is still open when the person comes back to it.
 */
export function XRNotice() {
  return useXR((xr) => Boolean(xr.session)) ? <Signs /> : null
}
