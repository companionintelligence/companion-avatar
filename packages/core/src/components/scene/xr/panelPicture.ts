import { DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import type { Box, Look, PanelButton } from './panelLayout'

/** Dots to a millimetre: more than a headset can show at a hand's reach, so letters keep their edges. */
const scale = 3
const font = (size: number) => `600 ${size}px Manrope, system-ui, sans-serif`

const paper = '#0d1f27'
const ink = '#eef8f5'
const looks: Record<Look, { fill?: string; ink: string }> = {
  main: { fill: '#5fd6c4', ink: '#06231f' },
  live: { fill: '#ffb168', ink: '#2a1605' },
  stop: { fill: '#5b2b2b', ink: '#ffe3dd' },
  tab: { ink: '#a9c6c8' },
  plain: { fill: '#1f3e4a', ink }
}

export interface Words {
  text: string
  box: Box
  /** Letters, millimetres. They get smaller, as far as `least`, before a word is cut short. */
  size: number
  least: number
  lines: number
  middle?: boolean
}

type Pen = CanvasRenderingContext2D

/** The words in lines no wider than this. */
function wrap(pen: Pen, text: string, width: number): string[] {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const longer = lines.length ? `${lines.at(-1)} ${word}` : word
    if (lines.length && pen.measureText(longer).width <= width) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

function write(pen: Pen, { text, box, size, least, lines: most, middle }: Words, colour: string) {
  let lines: string[] = []
  for (; ; size -= 0.5) {
    pen.font = font(size)
    lines = wrap(pen, text, box.w)
    const fits = lines.length <= most && lines.every((line) => pen.measureText(line).width <= box.w)
    if (fits || size <= least) break
  }
  const over = lines.length > most
  lines = lines.slice(0, most)
  lines = lines.map((line, i) => {
    let kept = over && i === most - 1 ? line + '…' : line
    while (kept.length > 2 && pen.measureText(kept).width > box.w) kept = kept.slice(0, -2) + '…'
    return kept
  })
  pen.fillStyle = colour
  pen.textAlign = middle ? 'center' : 'left'
  pen.textBaseline = 'middle'
  const leading = size * 1.25
  const x = box.x + (middle ? box.w / 2 : 0)
  // The middle of a line is a little above the middle of its small letters.
  const y = box.y + box.h / 2 + size * 0.06 - ((lines.length - 1) * leading) / 2
  lines.forEach((line, i) => pen.fillText(line, x, y + i * leading))
}

function plate(pen: Pen, { x, y, w, h }: Box, radius: number, fill: string) {
  pen.fillStyle = fill
  pen.beginPath()
  pen.roundRect(x, y, w, h, radius)
  pen.fill()
}

/** The panel's face, drawn with the page's own font. */
export class PanelPicture {
  readonly texture: DataTexture
  private readonly pen: Pen | null
  private readonly pixels: Uint8Array

  constructor({ width, height }: { width: number; height: number }) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    // The pixels are copied by hand. A canvas that the graphics chip draws can reach a headset half updated.
    this.pen = canvas.getContext('2d', { willReadFrequently: true })
    this.pen?.scale(scale, scale)
    this.pixels = new Uint8Array(canvas.width * canvas.height * 4)
    this.texture = new DataTexture(this.pixels, canvas.width, canvas.height)
    Object.assign(this.texture, {
      flipY: true,
      colorSpace: SRGBColorSpace,
      generateMipmaps: true,
      minFilter: LinearMipmapLinearFilter,
      magFilter: LinearFilter,
      anisotropy: 8
    })
  }

  draw(buttons: readonly PanelButton[], words: readonly Words[]) {
    const { pen, texture } = this
    if (!pen) return
    const { width, height } = pen.canvas
    pen.clearRect(0, 0, width, height)
    plate(pen, { x: 0, y: 0, w: width / scale, h: height / scale }, 12, paper)
    for (const { label, look, on, off, ...box } of buttons) {
      const { fill, ink } = looks[off ? 'plain' : look]
      pen.globalAlpha = off ? 0.35 : 1
      if (fill) plate(pen, box, 7, fill)
      if (on)
        plate(
          pen,
          { ...box, x: box.x + 10, y: box.y + box.h - 2.4, w: box.w - 20, h: 1.8 },
          0.9,
          looks.main.fill!
        )
      const inner = { ...box, x: box.x + 5, w: box.w - 10 }
      write(
        pen,
        { text: label, box: inner, size: 10.5, least: 8.5, lines: 2, middle: true },
        on ? '#ffffff' : ink
      )
    }
    pen.globalAlpha = 1
    for (const line of words) write(pen, line, ink)
    this.pixels.set(pen.getImageData(0, 0, width, height).data)
    texture.needsUpdate = true
  }

  dispose() {
    this.texture.dispose()
  }
}
