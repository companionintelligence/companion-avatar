// A 24-unit line set for the XR canvas. Labels are always drawn as well.
const symbols: Record<string, string> = {
  Follow: 'M6 16C2 14 4 4 7 4S10 10 9 14L6 16ZM6 19L9 18M16 12C13 9 13 2 16 2S21 10 19 12ZM16 15L19 16',
  Stay: 'M6 12V6A1.5 1.5 0 0 1 9 6V11V4A1.5 1.5 0 0 1 12 4V11V5A1.5 1.5 0 0 1 15 5V11V7A1.5 1.5 0 0 1 18 7V15Q18 22 12 22Q8 22 6 18L3 13Q2 10 6 12Z',
  Explore: 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12ZM17 7L14 14L7 17L10 10Z',
  Block: 'M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12ZM5 5L19 19',
  Place: 'M12 22Q4 14 4 9A8 8 0 1 1 20 9Q20 14 12 22ZM15 9A3 3 0 1 1 9 9A3 3 0 1 1 15 9Z',
  Talk: 'M9 5A3 3 0 0 1 15 5V11A3 3 0 0 1 9 11ZM5 10V11A7 7 0 0 0 19 11V10M12 18V22M9 22H15',
  Move: 'M2 10V14M7 5V19M12 2V22M17 6V18M22 10V14',
  Stop: 'M5 5H19V19H5Z',
  Send: 'M3 3L22 12L3 21L6 12ZM6 12H21',
  Exit: 'M10 3H4V21H10M8 12H22M17 7L22 12L17 17',
  Undo: 'M8 4L2 10L8 16M2 10H15Q22 10 22 19',
  Reset: 'M3 4V10H9M3 10A9 9 0 1 1 5 18',
  Resume: 'M7 4L20 12L7 20Z',
  Come: 'M12 3V16M6 11L12 17L18 11M5 21H19',
  Closer: 'M6 5L12 11L18 5M6 13L12 19L18 13',
  Back: 'M6 11L12 5L18 11M6 19L12 13L18 19',
  Left: 'M20 12H4M10 6L4 12L10 18',
  Right: 'M4 12H20M14 6L20 12L14 18',
  More: 'M6 12A1 1 0 1 1 4 12A1 1 0 1 1 6 12ZM13 12A1 1 0 1 1 11 12A1 1 0 1 1 13 12ZM20 12A1 1 0 1 1 18 12A1 1 0 1 1 20 12Z',
  Less: 'M5 12H19'
}
const paths = new Map<string, Path2D>()
export function symbol(c: CanvasRenderingContext2D, name: string, x: number, y: number, size: number) {
  if (typeof Path2D === 'undefined' || !symbols[name]) return
  let path = paths.get(name)
  if (!path) paths.set(name, (path = new Path2D(symbols[name])))
  c.save()
  c.translate(x - size / 2, y - size / 2)
  c.scale(size / 24, size / 24)
  c.lineWidth = 1.85
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.strokeStyle = c.fillStyle
  c.stroke(path)
  c.restore()
}
