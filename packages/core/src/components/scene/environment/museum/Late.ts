import {
  BufferGeometry,
  CanvasTexture,
  Color,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  TubeGeometry,
  type Group
} from 'three'
import { contact } from './architecture'
import { box, cyl, group, label, lamp, motion, ring, wire } from './kit'

// Local dimensions are in metres. The display tables face +Z. The artwork is drawn at exhibit load,
// including the screen curvature, key legends and small demonstrations of period software.
const black = '#1b1c21'
const rubber = '#343237'
const grey = '#797772'
const beige = '#cec6aa'
const cream = '#ece6d3'
const porcelain = '#ede9de'
const darkTeal = '#136b74'
const bondi = '#28b3bd'
const green = '#93f870'
const amber = '#ffb043'
type Pen = CanvasRenderingContext2D
type Point = [number, number, number]

function draw(width: number, height: number, paint: (c: Pen) => void) {
  if (typeof document === 'undefined' || typeof CanvasRenderingContext2D === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d')
  if (!c) return null
  paint(c)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

type Display = 'c64' | 'workbench' | 'paint' | 'vms' | 'mac' | 'next' | 'web' | 'finder' | 'online' | 'atlas'

function artwork(c: Pen, mode: Display) {
  const ink = '#171c26'
  const paper = '#fbf8ed'
  const sky = '#264eae'
  const text = (words: string, x: number, y: number, size: number, color = ink, face = 'monospace') => {
    c.font = 'bold ' + size + 'px ' + face
    c.fillStyle = color
    c.fillText(words, x, y)
  }
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const disk = (x: number, y: number, r: number, color: string) => {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fillStyle = color
    c.fill()
  }
  const fill = (color: string) => rect(0, 0, 560, 420, color)
  const rows = (strings: string[], x: number, y: number, color: string, step = 32, pixels = 23) =>
    strings.forEach((line, i) => text(line, x, y + i * step, pixels, color))
  const win = (x: number, y: number, w: number, h: number, title: string, bar: string, ground = paper) => {
    rect(x + 4, y + 4, w, h, ink)
    rect(x, y, w, h, ink)
    rect(x + 2, y + 2, w - 4, h - 4, ground)
    rect(x + 3, y + 3, w - 6, 28, bar)
    rect(x + 9, y + 10, 14, 14, paper)
    text(title, x + 32, y + 24, 19, paper, 'sans-serif')
  }
  if (mode === 'c64') {
    fill('#9589f3')
    rect(34, 32, 492, 356, '#342c98')
    rows(
      ['**** COMMODORE 64 BASIC V2 ****', '64K RAM SYSTEM   38911 BASIC BYTES FREE'],
      48,
      74,
      '#c3b9ff',
      26,
      19
    )
    rows(
      ['READY.', '10 FOR I = 1 TO 64', '20 PRINT CHR$(205.5+RND(1));', '30 NEXT I', 'RUN'],
      49,
      154,
      '#c3b9ff',
      28,
      22
    )
    for (let i = 0; i < 64; i++) {
      const x = 51 + (i % 32) * 14,
        y = 282 + Math.floor(i / 32) * 14
      const reverse = (i * 7) % 13 < 6
      c.beginPath()
      c.moveTo(x, y + (reverse ? 14 : 0))
      c.lineTo(x + 14, y + (reverse ? 0 : 14))
      c.strokeStyle = '#beb3ff'
      c.lineWidth = 3
      c.stroke()
    }
    text('READY.', 48, 342, 21, '#c3b9ff')
    rect(49, 348, 13, 21, '#c3b9ff')
  } else if (mode === 'vms') {
    const phosphor = '#94ffab'
    fill('#0d251b')
    rows(
      [
        'VAX/VMS     NODE BAY07     VT220',
        '',
        '$ SHOW USERS',
        '    3 interactive users',
        '',
        ' USERNAME     PROCESS      PORT',
        ' ADA          _TTA0:       01',
        ' SAM          _TTA1:       02',
        ' OPERATOR     _OPA0:       00',
        '',
        '$ SHOW TIME',
        '  5-NOV-1985  08:14:32.06'
      ],
      27,
      42,
      phosphor,
      27,
      23
    )
    text('$', 27, 377, 24, phosphor)
    rect(58, 358, 14, 23, phosphor)
  } else if (mode === 'workbench' || mode === 'paint') {
    fill('#1751a5')
    rect(0, 0, 560, 36, paper)
    text('Workbench  1.3', 27, 26, 22, sky)
    text('Chip RAM', 391, 26, 20, sky)
    if (mode === 'workbench') {
      win(36, 73, 459, 244, 'Workbench', sky)
      ;['System', 'Tools', 'Prefs', 'Demos'].forEach((s, i) => {
        const x = 65 + i * 108
        rect(x, 139, 32, 13, sky)
        rect(x, 148, 66, 47, sky)
        rect(x + 6, 155, 54, 27, '#fa962e')
        rect(x + 6, 182, 54, 9, paper)
        text(s, x - 2, 222, 19, sky)
      })
      text('DF0:  880K disk', 67, 289, 21, sky)
      text('Select Demos', 168, 368, 30, paper)
    } else {
      win(23, 52, 509, 342, 'Demos  /  Palette', sky)
      for (let i = 0; i < 15; i++)
        rect(46, 99 + i * 14, 408, 14, 'hsl(' + (249 + i * 9) + ' 68% ' + (32 + i * 2) + '%)')
      disk(280, 213, 62, '#ffce5d')
      for (let i = 0; i < 12; i++) rect(216, 209 + i * 6, 128, 1 + i * 0.27, '#ce4562')
      for (let i = 0; i < 102; i++) {
        const y = 236 + Math.round(Math.cos(i * 0.18) * 6 + Math.sin(i * 0.23) * 3) * 4
        rect(46 + i * 4, y, 4, 310 - y, '#251453')
      }
      for (let i = 0; i < 10; i++) rect(470, 100 + i * 21, 37, 19, 'hsl(' + (216 + i * 19) + ' 82% 56%)')
      text('320 x 256   /   32 colours', 49, 362, 24, sky)
    }
  } else if (mode === 'mac') {
    fill('#e9eedc')
    for (let y = 32; y < 420; y += 4) for (let x = y % 8 ? 0 : 2; x < 560; x += 4) rect(x, y, 2, 2, ink)
    text('File   Edit   View   Special', 29, 24, 20)
    win(44, 69, 451, 263, 'The desktop', ink, '#eff4e4')
    for (let n = 0; n < 3; n++) {
      const x = 80 + n * 138
      rect(x, 145, 27, 9, ink)
      rect(x, 152, 67, 48, ink)
      rect(x + 3, 156, 61, 41, paper)
      text(['Letters', 'Pictures', 'System'][n], x - 6, 226, 18)
    }
    text('3 items', 68, 306, 20)
    text('128K', 394, 306, 20)
    rect(505, 351, 27, 33, ink)
    rect(502, 344, 33, 5, ink)
    for (let n = 0; n < 4; n++) rect(508 + n * 6, 354, 3, 27, paper)
  } else if (mode === 'next') {
    // An abbreviated, hand-set view of the early CERN page, inside a NeXT-style document window.
    fill('#76787b')
    win(17, 23, 518, 377, 'WorldWideWeb', ink, '#f8f8f8')
    text('World Wide Web', 37, 107, 44, ink, 'serif')
    ;[
      'Hypertext connects documents on',
      'different computers. Follow a link',
      'to explore the project at CERN.'
    ].forEach((line, i) => text(line, 40, 150 + i * 27, 23, ink, 'serif'))
    ;['What is hypertext?', 'Technical details', 'Other servers'].forEach((line, i) => {
      text(line, 42, 251 + i * 37, 24, ink, 'serif')
      rect(42, 254 + i * 37, c.measureText(line).width, 2, ink)
    })
    rect(22, 353, 506, 40, '#d0d1d1')
    text('http://info.cern.ch/', 39, 381, 22)
  } else if (mode === 'web') {
    fill('#007a7b')
    win(20, 21, 514, 361, 'Navigator', '#151d78', '#dadad4')
    text('Back     Forward     Home     Reload', 39, 77, 20)
    rect(35, 90, 483, 31, paper)
    text('http://museum.example/', 44, 113, 21)
    rect(35, 131, 483, 227, '#fbf4d9')
    text('The Computer Museum', 55, 178, 34, '#3a285b', 'serif')
    rect(54, 190, 443, 3, '#643b7c')
    rows(['Exhibits', 'Opening hours', 'Sign guestbook'], 59, 234, '#2039b3', 43, 23)
    disk(408, 269, 63, '#104e92')
    for (let i = -1; i <= 1; i++) {
      c.beginPath()
      c.ellipse(408, 269, 14 + Math.abs(i) * 31, 62, i * 0.25, 0, 2 * Math.PI)
      c.strokeStyle = '#89f6de'
      c.lineWidth = 3
      c.stroke()
      rect(353, 268 + i * 26, 110, 2, '#89f6de')
    }
  } else if (mode === 'atlas') {
    fill('#0d2b5e')
    win(20, 20, 517, 369, 'CD-ROM   /   Night sky atlas', sky, '#071638')
    for (let i = 0; i < 80; i++) disk(40 + ((i * 83) % 470), 70 + ((i * 139) % 270), 1 + (i % 2), paper)
    for (const r of [37, 78, 121, 161]) {
      c.beginPath()
      c.ellipse(262, 215, r * 1.35, r * 0.68, -0.23, 0, Math.PI * 2)
      c.strokeStyle = '#75a4d8'
      c.lineWidth = 2
      c.stroke()
    }
    disk(262, 215, 24, '#ffdb6d')
    disk(203, 168, 10, bondi)
    disk(407, 149, 12, '#fb7145')
    text('Mars', 427, 137, 23, paper)
    text('Earth', 128, 166, 23, paper)
    text('D:   The inner planets', 53, 363, 24, paper)
  } else {
    fill('#3a7fc2')
    for (let i = 0; i < 19; i++)
      rect(0, 40 + i * 20, 560, 20, 'hsl(' + (209 - i * 0.4) + ' 55% ' + (39 + i * 1.3) + '%)')
    rect(0, 0, 560, 32, paper)
    text('File    Edit    View    Special', 27, 25, 20)
    win(48, 76, 453, 258, mode === 'online' ? 'Museum Online' : 'Macintosh HD', '#526778')
    if (mode === 'online') {
      rect(50, 107, 447, 39, '#d0d5d5')
      text('http://museum.example/', 65, 134, 21)
      text('Hello, world!', 67, 196, 40, darkTeal, 'serif')
      text('Your browser received a page.', 67, 236, 22, ink, 'sans-serif')
      text('Explore the Web', 67, 292, 23, sky)
      rect(67, 297, 208, 2, sky)
      disk(444, 281, 20, darkTeal)
      disk(444, 281, 12, bondi)
    } else {
      ;['Internet', 'Mail', 'System'].forEach((s, i) => {
        const x = 88 + i * 137
        rect(x, 161, 33, 10, darkTeal)
        rect(x, 168, 71, 49, darkTeal)
        rect(x + 2, 175, 67, 40, '#56cdda')
        text(s, x - 6, 249, 18)
      })
      text('3 items', 74, 312, 19)
    }
  }
  const vignette = c.createRadialGradient(235, 145, 145, 280, 210, 355)
  vignette.addColorStop(0, 'rgba(35,50,59,0)')
  vignette.addColorStop(1, 'rgba(22,41,48,.26)')
  c.fillStyle = vignette
  c.fillRect(0, 0, 560, 420)
  if (mode !== 'atlas') for (let y = 0; y < 420; y += 4) rect(0, y, 560, 1, 'rgba(0,10,22,.1)')
}

// A flat LCD or a convex tube with its corners set back into the bezel.
function screen(p: Group, mode: Display, y: number, z: number, w: number, h = w * 0.75) {
  const geo = new PlaneGeometry(w, h, 16, 12)
  const v = geo.getAttribute('position')
  if (mode !== 'atlas')
    for (let i = 0; i < v.count; i++) {
      const u = (v.getX(i) * 2) / w,
        t = (v.getY(i) * 2) / h
      v.setXYZ(
        i,
        v.getX(i) * (1 - 0.038 * t ** 8),
        v.getY(i) * (1 - 0.046 * u ** 8),
        0.014 * w * (2 - u * u - t * t)
      )
    }
  const map = draw(560, 420, (c) => artwork(c, mode))
  const m = new Mesh(
    geo,
    new MeshBasicMaterial({
      map,
      toneMapped: false,
      color: map ? '#ffffff' : '#47575b'
    })
  )
  m.name = mode + ' screen'
  m.position.set(0, y, z)
  p.add(m)
}

// Cross sections from back to front. A small exponent gives a box with soft corners.
// The Bondi housing swells toward its face and curves up toward the carry handle.
type Section = [z: number, width: number, height: number, centre: number]
function housing(p: Group, color: string, sections: Section[], power = 0.27, opacity = 1) {
  const n = 48
  const points: number[] = [],
    indices: number[] = []
  const curve = (x: number) => Math.sign(x) * Math.abs(x) ** power
  sections.forEach(([z, w, h, y], i) => {
    for (let j = 0; j < n; j++) {
      const a = (2 * Math.PI * j) / n
      points.push(w * 0.5 * curve(Math.cos(a)), y + h * 0.5 * curve(Math.sin(a)), z)
      if (i) {
        const a = (i - 1) * n + j,
          b = (i - 1) * n + ((j + 1) % n)
        indices.push(a, b, a + n, b, b + n, a + n)
      }
    }
  })
  const end = (sections.length - 1) * n
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1)
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(points, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  p.add(
    new Mesh(
      geo,
      new MeshStandardMaterial({
        color,
        opacity,
        transparent: opacity < 1,
        roughness: opacity < 1 ? 0.22 : 0.54
      })
    )
  )
}

type Keyboard = 'breadbin' | 'amiga' | 'mac' | 'pc' | 'black' | 'clear' | 'notebook'
function keyboard(p: Group, kind: Keyboard, w: number, d: number, x: number, z: number) {
  const k = group(p, x, 0, z)
  const brown = kind === 'breadbin',
    amiga = kind === 'amiga',
    compact = kind === 'mac' || brown
  const dark = kind === 'black' || kind === 'notebook'
  const tray = dark ? black : brown ? '#ba9f79' : kind === 'clear' ? bondi : amiga ? beige : cream
  const caps = dark || kind === 'clear' ? '#37393f' : brown ? '#493a36' : '#e9e2cc'
  const modifier = dark ? '#25272b' : brown ? '#b38f71' : kind === 'clear' ? darkTeal : '#b7ac95'
  const top = brown ? 0.051 : amiga ? 0.038 : kind === 'notebook' ? 0.011 : 0.024
  const keys = group(k, 0, top, d * (amiga ? 0.18 : brown ? 0.11 : 0))
  keys.rotation.x = kind === 'notebook' ? 0 : 0.085
  const depth = amiga ? d * 0.55 : brown ? d * 0.66 : d * 0.89
  const width = w * 0.93
  box(k, tray, 0, top / 2, 0, w, top, d, brown ? 0.022 : 0.006)
  box(keys, rubber, 0, 0, 0, width + 0.006, 0.01, depth + 0.005, 0.004)
  const pad = amiga || kind === 'pc' || kind === 'black'
  const columns = pad ? 20 : brown ? 16 : 15
  const rows = compact ? 5 : 6
  const dx = width / columns,
    dz = depth / rows
  if (kind !== 'notebook') contact(k, 0, 0.0018, 0, w * 1.38, d * 1.58, 0.64)
  if (brown || amiga) {
    const panel = top + (brown ? 0.026 : 0.008)
    box(
      k,
      tray,
      0,
      (top + panel) / 2 - 0.004,
      -d * 0.348,
      w - 0.004,
      panel - top + 0.008,
      d * 0.29,
      brown ? 0.017 : 0.01
    )
    for (let i = 0; i < 30; i++) box(k, grey, w * 0.04 + i * 0.006, panel, -d * 0.36, 0.003, 0.0015, 0.038)
    const brand = label(
      k,
      brown ? 'commodore 64' : 'A 500',
      brown ? cream : black,
      -w * 0.28,
      panel + 0.001,
      -d * 0.35,
      0.099,
      0.018,
      brown ? rubber : beige
    )
    brand.rotation.x = -Math.PI / 2
    for (let i = 0; i < 4; i++)
      box(
        k,
        ['#ee404d', '#ffad32', '#6ace58', '#468cee'][i],
        -0.068 + i * 0.005,
        panel + 0.001,
        -d * 0.35,
        0.004,
        0.001,
        0.018
      )
    lamp(k, brown ? '#ff4121' : green, 0.17, panel + 0.002, -d * 0.24, 0.003)
    if (amiga) box(k, black, w / 2, 0.019, 0, 0.002, 0.008, 0.101)
  }
  const list: { letter: string; x: number; z: number; span: number }[] = []
  function key(row: number, col: number, letter: string, span = 1, alt = false) {
    const x = (col + span * 0.5) * dx - width * 0.5,
      z = (row + 0.5) * dz - depth * 0.5
    box(keys, alt ? modifier : caps, x, 0.009, z, dx * span - 0.0018, 0.011, dz - 0.002)
    if (letter) list.push({ letter, x, z, span })
  }
  const start = compact ? 0 : 1
  if (!compact) {
    key(0, 0, 'ESC', 1, true)
    for (let i = 0; i < 12; i++) key(0, i + 1.5, 'F' + (i + 1), 1, i % 8 < 4)
  }
  ;['1234567890-=', 'QWERTYUIOP[]', "ASDFGHJKL;'", 'ZXCVBNM,./'].forEach((row, i) => {
    const before = [1, 1.4, 1.7, 2.1][i]
    key(i + start, 0, ['~', 'TAB', 'CTRL', 'SHIFT'][i], before, true)
    for (const [j, ch] of [...row].entries()) key(i + start, j + before, ch)
    key(i + start, before + row.length, ['DEL', '\\', 'RETURN', 'SHIFT'][i], 14.7 - before - row.length, true)
  })
  key(rows - 1, 0, '', 2, true)
  key(rows - 1, 2, '', 1, true)
  key(rows - 1, 3, '', 8)
  key(rows - 1, 11, '', 1.7, true)
  key(rows - 1, 12.7, '', 2, true)
  if (brown) for (let i = 0; i < 4; i++) key(i, 15, 'F' + (i * 2 + 1), 1, true)
  if (pad) {
    for (let i = 0; i < 4; i++) key(i + 2, 15, '', 1, true)
    ;['789/', '456*', '123-', '0.,+'].forEach((line, i) =>
      [...line].forEach((ch, j) => key(i + 2, 16 + j, ch, 1, j === 3))
    )
  }
  const map = draw(768, 192, (c) => {
    c.fillStyle = new Color(caps).getHSL({ h: 0, s: 0, l: 0 }).l < 0.3 ? '#f9f6e4' : '#232630'
    c.textBaseline = 'middle'
    c.textAlign = 'center'
    c.font = 'bold 15px monospace'
    for (const a of list)
      c.fillText(
        a.letter,
        (a.x / width + 0.5) * 768,
        (a.z / depth + 0.5) * 192,
        ((768 * dx) / width) * a.span * 0.85
      )
  })
  if (map) {
    const legends = new Mesh(
      new PlaneGeometry(width, depth),
      new MeshBasicMaterial({
        map,
        transparent: true,
        depthWrite: false,
        toneMapped: false
      })
    )
    legends.position.y = 0.0147
    legends.rotation.x = -Math.PI / 2
    keys.add(legends)
  }
  return k
}
function cable(p: Group, color: string, ...points: Point[]) {
  const cord = wire(p, color, 0.0027, points)
  // Keep the cord resting on the tabletop where the spline dips between support points.
  if (!(cord.geometry instanceof TubeGeometry)) return
  const vertices = cord.geometry.getAttribute('position')
  const stride = cord.geometry.parameters.radialSegments + 1
  for (let row = 0; row < vertices.count; row += stride) {
    let bottom = 0
    for (let i = 0; i < stride; i++) bottom = Math.min(bottom, vertices.getY(row + i))
    if (bottom < 0) for (let i = 0; i < stride; i++) vertices.setY(row + i, vertices.getY(row + i) - bottom)
  }
}
function mouse(p: Group, x: number, z: number, color: string, one = false) {
  const m = group(p, x, 0, z)
  contact(m, 0, 0.002, 0, 0.114, 0.171, 0.58)
  m.rotation.y = 0.16
  box(m, color, 0, 0.017, 0, 0.067, 0.034, 0.108, 0.013)
  const b = one ? 1 : 2
  for (let i = 0; i < b; i++)
    box(
      m,
      color === black ? rubber : beige,
      ((i + 0.5) / b - 0.5) * 0.057,
      0.032,
      -0.021,
      0.055 / b,
      0.008,
      0.044,
      0.003
    )
  cable(
    p,
    color,
    [x - 0.008, 0.021, z - 0.05],
    [x + 0.011, 0.007, z - 0.132],
    [x + 0.038, 0.006, -0.184],
    [x - 0.05, 0.007, -0.283],
    [0.087, 0.043, -0.326]
  )
}

function monitor(
  p: Group,
  mode: 'c64' | 'vms' | 'next' | 'web' | 'workbench',
  color: string,
  w: number,
  z: number
) {
  const shell = group(p, 0, 0, z)
  contact(shell, 0, 0.002, -0.162, w * 1.13, w * 0.95, 0.7)
  const cy = w * 0.56
  const tilt = group(shell, 0, cy, 0)
  tilt.rotation.x = -0.058
  const dark = color === black
  cyl(shell, dark ? rubber : grey, 0, 0.014, -0.158, w * 0.27, 0.028)
  box(shell, color, 0, 0.041, -0.166, w * 0.54, 0.045, w * 0.42, 0.012)
  housing(tilt, color, [
    [-w * 0.95, w * 0.47, w * 0.5, -0.017],
    [-w * 0.9, w * 0.58, w * 0.61, -0.015],
    [-w * 0.4, w * 0.87, w * 0.78, 0],
    [-w * 0.2, w * 0.98, w * 0.84, 0],
    [-w * 0.12, w * 0.98, w * 0.84, 0]
  ])
  box(tilt, color, 0, 0, -0.026, w, w * 0.88, 0.058, 0.014)
  box(tilt, dark ? '#090a0d' : grey, 0, 0.012, 0.003, w * 0.878, w * 0.672, 0.009, 0.004)
  box(tilt, black, 0, 0.012, 0.008, w * 0.835, w * 0.63, 0.004)
  if (mode === 'workbench') {
    screen(motion(tilt, 'amiga', 'off'), mode, 0.012, 0.011, w * 0.816)
    const demo = motion(tilt, 'amiga', 'on')
    screen(demo, 'paint', 0.012, 0.011, w * 0.816)
    // A sprite turns against the fixed background of the running graphics demonstration.
    const sprite = motion(demo, 'amiga', 'spin', -0.075, 0.044, 0.022)
    for (let j = 0; j < 4; j++) {
      const spoke = group(sprite)
      spoke.rotation.z = (j * Math.PI) / 2
      box(spoke, '#ffdc64', 0, 0.012, 0, 0.007, 0.017, 0.001)
      box(spoke, '#fff4cb', 0.004, 0.017, 0, 0.005, 0.005, 0.001)
    }
  } else screen(tilt, mode, 0.012, 0.011, w * 0.816)
  for (let i = 0; i < 14; i++)
    box(tilt, dark ? rubber : grey, (i - 6.5) * w * 0.034, w * 0.421, -w * 0.145, 0.005, 0.002, 0.036)
  for (let i = 0; i < 3; i++)
    box(tilt, dark ? rubber : grey, w * 0.26 + i * 0.016, -w * 0.352, 0.005, 0.011, 0.007, 0.007)
  lamp(tilt, green, w * 0.402, -w * 0.351, 0.006, 0.0034)
  if (mode === 'vms') {
    cyl(tilt, black, -w * 0.5, -w * 0.263, -0.052, 0.031, 0.023, 'x')
    cyl(tilt, grey, -w * 0.516, -w * 0.263, -0.052, 0.026, 0.015, 'x')
  }
  const brand = {
    c64: '1702',
    vms: 'digital   VT220',
    next: 'MegaPixel',
    web: 'MULTISYNC',
    workbench: '1084 S'
  }[mode]
  label(tilt, brand, dark ? porcelain : black, -w * 0.302, -w * 0.355, 0.005, 0.074, 0.013)
  cable(
    p,
    dark ? rubber : grey,
    [0, 0.12, z - w * 0.8],
    [0.07, 0.014, -0.392],
    [0.19, 0.008, -0.393],
    [0.185, 0.003, -0.423]
  )
}

// Beige C2N deck. The cassette sits below the tinted lid, with a mechanical transport and counter.
function datasette(p: Group) {
  const d = group(p, -0.329, 0, 0.115)
  d.rotation.y = 0.1
  contact(d, 0, 0.002, 0, 0.27, 0.31, 0.64)
  box(d, beige, 0, 0.029, 0, 0.161, 0.058, 0.195, 0.01)
  box(d, '#4e4740', 0, 0.058, -0.018, 0.124, 0.004, 0.085, 0.002)
  box(d, '#be9766', 0, 0.061, -0.017, 0.099, 0.003, 0.06)
  for (const x of [-0.024, 0.024]) {
    cyl(d, black, x, 0.063, -0.017, 0.016, 0.003)
    cyl(d, cream, x, 0.065, -0.017, 0.009, 0.002)
    cyl(d, black, x, 0.066, -0.017, 0.004, 0.001)
  }
  for (let i = 0; i < 6; i++)
    box(d, i === 0 ? '#a92c27' : rubber, (i - 2.5) * 0.021, 0.061, 0.063, 0.019, 0.011, 0.034, 0.002)
  const count = label(d, '0 2 4', cream, 0.031, 0.059, -0.075, 0.034, 0.011, black)
  count.rotation.x = -Math.PI / 2
  cable(
    p,
    grey,
    [-0.322, 0.028, 0.02],
    [-0.263, 0.008, -0.074],
    [-0.21, 0.012, 0.014],
    [-0.132, 0.021, 0.138]
  )
}
function home(p: Group, amiga: boolean) {
  monitor(p, amiga ? 'workbench' : 'c64', amiga ? beige : '#b99d76', 0.368, -0.008)
  const board = keyboard(
    p,
    amiga ? 'amiga' : 'breadbin',
    amiga ? 0.47 : 0.406,
    amiga ? 0.312 : 0.205,
    0,
    0.234
  )
  cable(
    p,
    grey,
    [0, 0.123, -0.318],
    [0.205, 0.006, -0.163],
    [0.217, 0.008, 0.02],
    [0, 0.023, amiga ? 0.089 : 0.14]
  )
  if (amiga) mouse(p, 0.32, 0.297, cream)
  else {
    datasette(p)
    box(board, '#835f3c', 0, 0.016, 0.103, 0.367, 0.002, 0.001)
  }
}

function macintosh(p: Group) {
  const body = group(p, 0, 0, -0.079)
  contact(body, 0, 0.002, 0, 0.414, 0.386, 0.75)
  box(body, grey, 0, 0.012, 0, 0.215, 0.024, 0.22, 0.011)
  housing(body, '#c6baa1', [
    [-0.144, 0.212, 0.28, 0.18],
    [-0.13, 0.221, 0.295, 0.18],
    [0.08, 0.245, 0.326, 0.185],
    [0.108, 0.245, 0.326, 0.185]
  ])
  box(body, '#dfd4b9', 0, 0.183, 0.115, 0.248, 0.331, 0.049, 0.013)
  box(body, '#928775', 0, 0.225, 0.14, 0.209, 0.171, 0.009, 0.004)
  box(body, rubber, 0, 0.225, 0.145, 0.191, 0.152, 0.007, 0.003)
  screen(body, 'mac', 0.225, 0.149, 0.184, 0.139)
  box(body, '#877a69', 0.041, 0.083, 0.14, 0.127, 0.015, 0.005, 0.002)
  box(body, black, 0.041, 0.084, 0.143, 0.114, 0.006, 0.003)
  cyl(body, black, 0.099, 0.073, 0.143, 0.0016, 0.003, 'z')
  for (let i = 0; i < 6; i++)
    box(
      body,
      ['#75aa4c', '#e6c247', '#ed963a', '#d15341', '#9b5ea8', '#5792c4'][i],
      -0.089,
      0.087 - i * 0.003,
      0.14,
      0.015,
      0.003,
      0.001
    )
  for (let i = 0; i < 14; i++) box(body, grey, (i - 6.5) * 0.013, 0.339, 0.033, 0.005, 0.002, 0.051)
  box(body, grey, 0, 0.327, -0.097, 0.114, 0.009, 0.034, 0.004)
  keyboard(p, 'mac', 0.334, 0.139, -0.031, 0.209)
  mouse(p, 0.211, 0.21, beige, true)
  cable(p, beige, [-0.083, 0.036, 0.057], [-0.081, 0.006, 0.104], [-0.052, 0.015, 0.142])
}

// DEC BA123 floor cabinet, a 13 × 27.5 inch footprint, with a separate terminal cart.
function vax(p: Group) {
  const tower = group(p, 0.509, 0, 0)
  for (const x of [-0.119, 0.119])
    for (const z of [-0.27, 0.27]) {
      cyl(tower, black, x, 0.033, z, 0.033, 0.029, 'x')
      box(tower, grey, x, 0.065, z, 0.022, 0.045, 0.048)
    }
  box(tower, '#bfb39d', 0, 0.348, 0, 0.33, 0.548, 0.698, 0.018)
  box(tower, '#756f67', 0, 0.346, 0.344, 0.311, 0.511, 0.025, 0.008)
  box(tower, cream, 0, 0.27, 0.354, 0.294, 0.342, 0.015, 0.005)
  for (let i = 0; i < 26; i++) box(tower, '#958c7d', 0, 0.128 + i * 0.0102, 0.363, 0.267, 0.004, 0.004)
  box(tower, '#644341', 0, 0.572, 0.357, 0.296, 0.049, 0.012)
  label(tower, 'digital    MicroVAX II', porcelain, -0.022, 0.572, 0.365, 0.217, 0.021)
  box(tower, rubber, 0, 0.493, 0.356, 0.298, 0.097, 0.009)
  for (let i = 0; i < 2; i++) {
    const y = 0.471 + i * 0.043
    box(tower, grey, 0.049, y, 0.364, 0.164, 0.039, 0.009)
    box(tower, black, 0.05, y, 0.371, 0.119, 0.006, 0.005)
    lamp(tower, i ? green : amber, 0.12, y, 0.372, 0.003)
  }
  cyl(tower, porcelain, -0.098, 0.497, 0.369, 0.022, 0.023, 'z')
  box(tower, black, -0.098, 0.497, 0.381, 0.005, 0.024, 0.002).rotation.z = 0.6
  for (let i = 0; i < 3; i++) lamp(tower, i === 1 ? amber : green, -0.132 + 0.013 * i, 0.46, 0.363, 0.003)
  const work = group(p, -0.223, 0, 0)
  box(work, beige, 0, 0.737, 0, 1, 0.046, 0.86, 0.012)
  box(work, '#5d3831', 0, 0.727, 0.43, 0.989, 0.017, 0.002)
  for (const x of [-0.435, 0.435]) {
    box(work, grey, x, 0.37, -0.116, 0.063, 0.695, 0.093, 0.009)
    box(work, grey, x, 0.039, 0.004, 0.065, 0.055, 0.786, 0.012)
    for (const z of [-0.32, 0.32]) box(work, black, x, 0.009, z, 0.069, 0.018, 0.087, 0.005)
  }
  box(work, '#a49b89', 0, 0.468, -0.187, 0.872, 0.276, 0.028)
  const table = group(work, 0, 0.76, 0)
  monitor(table, 'vms', '#c9baa4', 0.411, -0.026)
  keyboard(table, 'pc', 0.49, 0.196, 0, 0.243)
  cable(
    table,
    beige,
    [-0.146, 0.041, -0.136],
    [-0.289, 0.009, -0.028],
    [-0.26, 0.009, 0.102],
    [-0.193, 0.019, 0.154]
  )
  cable(
    p,
    rubber,
    [-0.14, 0.92, -0.343],
    [-0.085, 0.782, -0.399],
    [0.203, 0.769, -0.443],
    [0.316, 0.61, -0.476],
    [0.43, 0.548, -0.352]
  )
}

function next(p: Group) {
  const desk = group(p, -0.099, 0, 0)
  monitor(desk, 'next', black, 0.439, 0.021)
  keyboard(desk, 'black', 0.438, 0.143, 0, 0.253)
  mouse(desk, 0.281, 0.279, black)
  cable(desk, rubber, [-0.036, 0.038, -0.08], [-0.173, 0.012, 0.088], [-0.148, 0.021, 0.19])
  const cube = group(p, 0.363, 0, -0.119)
  contact(cube, 0, 0.002, 0, 0.484, 0.497, 0.65)
  box(cube, '#282932', 0, 0.153, 0, 0.305, 0.305, 0.305, 0.004)
  for (let i = 0; i < 31; i++) {
    const x = -0.137 + i * 0.0091
    box(cube, '#101217', x, 0.307, 0, 0.004, 0.002, 0.273)
    box(cube, '#101217', x, 0.031, 0.153, 0.004, 0.041, 0.002)
  }
  box(cube, '#090a0c', 0.014, 0.23, 0.153, 0.18, 0.01, 0.003)
  lamp(cube, green, 0.106, 0.217, 0.154, 0.0027)
  label(cube, 'NeXT', cream, -0.073, 0.251, 0.155, 0.077, 0.036, '#151722').rotation.z = 0.19
  const card = group(cube, 0.038, 0.139, 0.155)
  card.rotation.z = -0.051
  box(card, '#fbebe4', 0, 0, 0, 0.168, 0.074, 0.001)
  label(card, 'WEB SERVER', '#b63421', 0, 0.014, 0.001, 0.137, 0.021)
  label(card, 'DO NOT SWITCH OFF', '#b63421', 0, -0.012, 0.001, 0.151, 0.014)
  cable(p, rubber, [0.04, 0.091, -0.32], [0.156, 0.016, -0.432], [0.28, 0.078, -0.298])
}

function pc(p: Group) {
  const desk = group(p, -0.074, 0, 0)
  monitor(desk, 'web', cream, 0.414, 0.012)
  keyboard(desk, 'pc', 0.466, 0.18, 0, 0.259)
  mouse(desk, 0.299, 0.266, cream)
  const tower = group(p, 0.322, 0, -0.093)
  contact(tower, 0, 0.002, 0, 0.319, 0.622, 0.65)
  box(tower, '#b7ae96', 0, 0.017, 0, 0.183, 0.034, 0.397, 0.005)
  box(tower, '#d7d1bf', 0, 0.235, 0, 0.199, 0.434, 0.414, 0.009)
  box(tower, cream, 0, 0.235, 0.215, 0.203, 0.438, 0.035, 0.012)
  for (let i = 0; i < 3; i++) {
    const y = 0.399 - i * 0.046
    box(tower, '#b3a98f', 0, y, 0.233, 0.168, 0.046, 0.004)
    box(tower, beige, 0, y, 0.235, 0.162, 0.041, 0.004)
  }
  box(tower, cream, 0, 0.407, 0.239, 0.148, 0.018, 0.004, 0.002)
  label(tower, 'CD-ROM  8×', grey, 0, 0.407, 0.242, 0.064, 0.011)
  lamp(tower, green, -0.061, 0.386, 0.24, 0.0024)
  box(tower, grey, 0.056, 0.385, 0.239, 0.021, 0.006, 0.004)
  box(tower, black, 0, 0.351, 0.238, 0.107, 0.005, 0.003)
  box(tower, cream, 0.056, 0.34, 0.24, 0.023, 0.009, 0.005)
  label(tower, 'PENTIUM', '#23448e', -0.047, 0.235, 0.234, 0.063, 0.024, porcelain)
  cyl(tower, grey, 0.049, 0.236, 0.235, 0.023, 0.006, 'z')
  cyl(tower, cream, 0.049, 0.236, 0.241, 0.019, 0.009, 'z')
  lamp(tower, green, 0.012, 0.243, 0.235, 0.003)
  lamp(tower, amber, 0.012, 0.229, 0.235, 0.003)
  for (let i = 0; i < 12; i++) box(tower, '#948e7b', 0, 0.065 + i * 0.009, 0.233, 0.153, 0.003, 0.002)
  const modem = group(p, -0.425, 0, 0.083)
  modem.rotation.y = 0.14
  box(modem, beige, 0, 0.027, 0, 0.21, 0.053, 0.145, 0.007)
  box(modem, black, 0, 0.028, 0.072, 0.199, 0.036, 0.005)
  label(modem, '28.8', cream, -0.072, 0.028, 0.075, 0.038, 0.017)
  for (let i = 0; i < 9; i++)
    lamp(modem, [0, 2, 3, 7].includes(i) ? '#ff552c' : '#56251b', -0.038 + i * 0.015, 0.029, 0.077, 0.0034)
  for (let i = 0; i < 18; i++) box(modem, grey, -0.082 + i * 0.009, 0.054, -0.017, 0.004, 0.001, 0.062)
  cable(
    p,
    grey,
    [-0.41, 0.028, 0.015],
    [-0.45, 0.009, -0.22],
    [-0.22, 0.012, -0.413],
    [0.141, 0.012, -0.405],
    [0.309, 0.124, -0.295]
  )
  cable(
    p,
    grey,
    [-0.2, 0.018, 0.175],
    [-0.306, 0.005, 0.099],
    [-0.335, 0.008, -0.276],
    [-0.251, 0.008, -0.445],
    [0.236, 0.012, -0.401],
    [0.28, 0.188, -0.287]
  )
}

function imac(p: Group) {
  const shell = group(p, 0, 0, -0.063)
  contact(p, 0, 0.002, -0.088, 0.55, 0.585, 0.7)
  shell.rotation.x = -0.06
  // A milky inner bucket, visible ribs and a translucent, rounded outer cowl.
  housing(
    shell,
    '#67b6b5',
    [
      [-0.248, 0.144, 0.127, 0.144],
      [-0.213, 0.265, 0.207, 0.165],
      [-0.116, 0.34, 0.266, 0.179],
      [0.045, 0.351, 0.286, 0.184],
      [0.079, 0.353, 0.297, 0.185]
    ],
    0.65
  )
  for (let i = 0; i < 14; i++) {
    const x = (i - 6.5) * 0.019
    box(shell, darkTeal, x, 0.249 - Math.abs(x) * 0.22, -0.136, 0.008, 0.015, 0.136)
  }
  housing(
    shell,
    bondi,
    [
      [-0.275, 0.073, 0.082, 0.138],
      [-0.261, 0.168, 0.156, 0.154],
      [-0.232, 0.261, 0.228, 0.174],
      [-0.179, 0.337, 0.296, 0.189],
      [-0.118, 0.369, 0.334, 0.198],
      [-0.048, 0.388, 0.358, 0.205],
      [0.024, 0.396, 0.366, 0.207],
      [0.069, 0.395, 0.36, 0.207],
      [0.1, 0.38, 0.35, 0.206]
    ],
    0.57,
    0.73
  )
  // Built-in transparent handle and front foot.
  wire(shell, darkTeal, 0.013, [
    [-0.068, 0.366, -0.066],
    [-0.05, 0.398, -0.06],
    [0.05, 0.398, -0.06],
    [0.068, 0.366, -0.066]
  ])
  for (const x of [-0.104, 0.104]) box(p, darkTeal, x, 0.016, -0.119, 0.03, 0.032, 0.19, 0.01)
  box(p, bondi, 0, 0.022, 0.063, 0.248, 0.023, 0.042, 0.009)
  housing(
    shell,
    porcelain,
    [
      [0.077, 0.396, 0.354, 0.207],
      [0.126, 0.389, 0.367, 0.21],
      [0.153, 0.373, 0.355, 0.214],
      [0.164, 0.344, 0.341, 0.214]
    ],
    0.39
  )
  housing(
    shell,
    '#abbcbb',
    [
      [0.147, 0.33, 0.257, 0.243],
      [0.168, 0.323, 0.249, 0.243]
    ],
    0.22
  )
  housing(
    shell,
    black,
    [
      [0.167, 0.319, 0.245, 0.243],
      [0.171, 0.312, 0.238, 0.243]
    ],
    0.17
  )
  screen(motion(shell, 'imac', 'off'), 'finder', 0.243, 0.172, 0.305)
  screen(motion(shell, 'imac', 'on'), 'online', 0.243, 0.172, 0.305)
  for (const side of [-1, 1]) {
    const x = 0.134 * side
    cyl(shell, '#559a9f', x, 0.088, 0.165, 0.031, 0.009, 'z')
    ring(shell, '#c0e1dd', x, 0.088, 0.172, 0.029, 0.0025)
    for (let i = -3; i < 4; i++) {
      const half = 0.022 * Math.sqrt(1 - (i / 3.5) ** 2)
      box(shell, '#bee4df', x, 0.088 + i * 0.0065, 0.17, half * 2, 0.002, 0.001)
    }
  }
  box(shell, '#b5c5bd', 0, 0.078, 0.165, 0.164, 0.04, 0.008, 0.004)
  box(shell, '#f3f3e9', 0, 0.078, 0.17, 0.158, 0.033, 0.005, 0.002)
  box(shell, bondi, 0.057, 0.078, 0.174, 0.022, 0.008, 0.004, 0.002)
  label(shell, 'iMac', darkTeal, 0, 0.107, 0.166, 0.039, 0.016)
  lamp(shell, '#a1ea84', 0.086, 0.103, 0.169, 0.006)
  keyboard(p, 'clear', 0.407, 0.153, 0, 0.246)
  const puck = group(p, 0.273, 0, 0.222)
  cyl(puck, porcelain, 0, 0.013, 0, 0.044, 0.022, 'y', 40)
  cyl(puck, bondi, 0, 0.024, 0, 0.042, 0.012, 'y', 40)
  cyl(puck, darkTeal, 0, 0.03, -0.021, 0.018, 0.005, 'y', 24)
  cable(
    p,
    '#a7ccca',
    [0.273, 0.023, 0.18],
    [0.257, 0.004, 0.089],
    [0.239, 0.005, 0.121],
    [0.195, 0.016, 0.177]
  )
  cable(
    p,
    '#a7ccca',
    [-0.174, 0.017, 0.174],
    [-0.225, 0.004, 0.024],
    [-0.239, 0.016, -0.122],
    [-0.182, 0.134, -0.084]
  )
}

function thinkpad(p: Group) {
  const pc = group(p, 0, 0, 0.02)
  contact(pc, 0, 0.002, 0, 0.502, 0.361, 0.68)
  box(pc, '#181921', 0, 0.021, 0, 0.303, 0.041, 0.21, 0.006)
  box(pc, rubber, 0, 0.017, 0.105, 0.269, 0.002, 0.002)
  const keys = group(pc, 0, 0.036, -0.009)
  keyboard(keys, 'notebook', 0.29, 0.123, 0, 0)
  cyl(keys, '#e23931', -0.019, 0.027, 0.022, 0.0045, 0.008)
  for (const side of [-1, 1]) {
    box(pc, rubber, 0.018 * side, 0.043, 0.076, 0.033, 0.005, 0.018, 0.002)
    box(pc, '#b92228', 0.018 * side, 0.046, 0.069, 0.031, 0.001, 0.002)
    cyl(pc, rubber, 0.118 * side, 0.049, -0.095, 0.011, 0.051, 'x')
  }
  const lid = group(pc, 0, 0.049, -0.095)
  lid.rotation.x = -0.198
  box(lid, black, 0, 0.107, -0.006, 0.3, 0.219, 0.021, 0.005)
  box(lid, '#090910', 0, 0.111, 0.004, 0.235, 0.18, 0.005)
  screen(lid, 'atlas', 0.111, 0.007, 0.222)
  label(lid, 'ThinkPad', porcelain, 0.105, 0.015, 0.006, 0.06, 0.011)
  for (let i = 0; i < 4; i++) lamp(lid, i < 2 ? green : amber, -0.122 + i * 0.009, 0.013, 0.006, 0.0016)
  // Front-loading 2× drive. The tray emerges directly from the notebook's expansion bay.
  const cd = group(pc, 0.063, -0.018, 0)
  box(cd, '#101218', 0, 0.038, 0.106, 0.162, 0.021, 0.004)
  box(cd, rubber, 0, 0.036, 0.157, 0.146, 0.008, 0.138, 0.004)
  box(cd, black, 0, 0.036, 0.226, 0.154, 0.018, 0.006, 0.002)
  cyl(cd, '#a3bcce', 0, 0.041, 0.158, 0.06, 0.0015, 'y', 48)
  for (let i = 0; i < 5; i++) {
    const edge = ring(
      cd,
      ['#d6efe5', '#ebdcec', '#f8e5bc', '#ccdfb4', '#98b5cb'][i],
      0,
      0.042,
      0.158,
      0.052 + i * 0.0014,
      0.00075
    )
    edge.rotation.x = Math.PI / 2
  }
  cyl(cd, '#ecf1ea', 0, 0.042, 0.158, 0.024, 0.001)
  cyl(cd, rubber, 0, 0.043, 0.158, 0.008, 0.002)
  label(cd, 'CD-ROM', porcelain, 0, 0.036, 0.23, 0.056, 0.012)
  lamp(cd, green, 0.064, 0.036, 0.23, 0.002)
  const jewel = group(p, 0.244, 0.006, 0.042)
  jewel.rotation.y = -0.16
  box(jewel, rubber, 0, 0, 0, 0.143, 0.012, 0.125, 0.003)
  box(jewel, '#16356f', 0.004, 0.006, 0, 0.127, 0.001, 0.121)
  const cover = label(jewel, 'NIGHT SKY', porcelain, 0.004, 0.0068, -0.034, 0.114, 0.021)
  cyl(jewel, '#d4a47d', 0.003, 0.007, 0.011, 0.025, 0.001)
  for (let i = 0; i < 14; i++)
    cyl(
      jewel,
      porcelain,
      -0.052 + ((i * 11) % 13) * 0.009,
      0.007,
      ((i * 13) % 17) * 0.006 - 0.043,
      0.0008,
      0.001,
      'y',
      6
    )
  cover.rotation.x = -Math.PI / 2
  for (let i = 0; i < 9; i++) box(jewel, grey, -0.066 + i * 0.0011, 0.006, 0, 0.0006, 0.001, 0.12)
  cable(
    p,
    black,
    [-0.136, 0.018, -0.082],
    [-0.196, 0.003, -0.147],
    [-0.257, 0.004, -0.144],
    [-0.292, 0.006, -0.069]
  )
  box(p, black, -0.286, 0.018, -0.014, 0.058, 0.036, 0.129, 0.006)
}

export function late(id: string, root: Group): void {
  switch (id) {
    case 'c64':
      home(root, false)
      break
    case 'amiga':
      home(root, true)
      break
    case 'microvax':
      vax(root)
      break
    case 'mac':
      macintosh(root)
      break
    case 'next':
      next(root)
      break
    case 'pentium':
      pc(root)
      break
    case 'imac':
      imac(root)
      break
    case 'thinkpad':
      thinkpad(root)
      break
  }
}
