/**
 * Signs in a scene. In VR and AR nothing of the page is in sight, so they say what the page says itself: who answers, and
 * where to find help (CrisisHelp).
 */
import * as THREE from 'three'

import { CRISIS_TEXT, EMERGENCY_TEXT, EMERGENCY_TITLE, talkTitle } from '../../services/crisis/crisisHelp'
import type { Danger } from '../../services/llm/config/urgentReply'
import { EMERGENCY_NUMBERS } from '../../services/safety/crisisLines'

/** A paragraph on a sign: its text, and its letters' size in canvas pixels. */
export interface Paragraph {
  text: string
  size: number
  bold?: boolean
}

const WIDTH = 900
const PADDING = 32
/** Letters of 36 pixels are two centimetres high, which is easy to read from one metre. */
export const SIGN_PIXELS_PER_METRE = 1800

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

/** Draws a sign: dark, with white letters. */
export function paintSign(paragraphs: Paragraph[]): THREE.DataTexture {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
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
  // The pixels, not the canvas: on Android XR the copy of a canvas can leave half a sign with an older picture, which is
  // why the walk's panel hands over its pixels too.
  const { width, height } = canvas
  const pixels = context?.getImageData(0, 0, width, height).data ?? new Uint8Array(width * height * 4)
  const texture = new THREE.DataTexture(pixels, width, height)
  texture.flipY = true
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

/** Who answers, one sentence to a row. */
export const noticeSign = (notice: string): Paragraph[] =>
  (notice.match(/[^.]+\./g) ?? []).map((text) => ({ text: text.trim(), size: 36 }))

const section = (title: string, lines: readonly string[]): Paragraph[] => [
  { text: title, size: 44, bold: true },
  ...lines.map((text) => ({ text, size: 38 }))
]
const numbers = EMERGENCY_NUMBERS.map(({ places, call }) => `${places}: ${call}`)

/** Where to find help: all that the card on the page says about these dangers, because selecting the sign closes both. */
export function helpSign(dangers: readonly Danger[]): Paragraph[] {
  const talk = talkTitle(dangers)
  return [
    ...(dangers.includes('emergency') ? section(EMERGENCY_TITLE, [...numbers, EMERGENCY_TEXT]) : []),
    ...(talk ? section(talk, [CRISIS_TEXT]) : []),
    { text: 'Close', size: 44, bold: true }
  ]
}
