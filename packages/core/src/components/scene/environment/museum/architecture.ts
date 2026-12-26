import { Group, Mesh, MeshStandardMaterial, PlaneGeometry, type Object3D } from 'three'
import { box, cyl, graphic, group, label, lamp, luminous, ring, wire } from './kit'

const palettes = [
  {
    wall: '#c2bfb3',
    floor: '#747a78',
    trim: '#5c6865',
    feature: '#b13424',
    ceiling: '#bfc2be',
    edge: '#3a5558',
    signal: '#fcbd53',
    work: '#c8c1b3',
    title: 'DATA PROCESSING',
    year: '1960s'
  },
  {
    wall: '#d4b88e',
    floor: '#796c5c',
    trim: '#2d2521',
    feature: '#723225',
    ceiling: '#364047',
    edge: '#ce5721',
    signal: '#ffc269',
    work: '#88543a',
    title: 'CHIP TO CRAY',
    year: '1970s'
  },
  {
    wall: '#abb8c6',
    floor: '#586782',
    trim: '#27354b',
    feature: '#253457',
    ceiling: '#263650',
    edge: '#419aa8',
    signal: '#ff7a75',
    work: '#afa694',
    title: 'HOME COMPUTING',
    year: '1980s'
  },
  {
    wall: '#b4b6c2',
    floor: '#707b85',
    trim: '#3c4960',
    feature: '#29505a',
    ceiling: '#d5dbe4',
    edge: '#00a49f',
    signal: '#c9ff74',
    work: '#a6a6ac',
    title: 'THE WORLD WIDE WEB',
    year: '1990s'
  }
]
const steel = '#606568'
const shadow = '#20232a'
const porcelain = '#f5eee0'

/** A lit sign made from print artwork. No external fonts or images. */
function mural(parent: Group, era: number, narrow: boolean) {
  const p = palettes[era]
  const w = 9.54
  graphic(
    parent,
    0,
    2.14,
    -4.84,
    w,
    2.65,
    (c, width, height) => {
      c.scale(width / 1920, height / 530)
      c.fillStyle = p.feature
      c.fillRect(0, 0, 1920, 530)
      const shade = c.createLinearGradient(0, 0, 0, 530)
      shade.addColorStop(0, '#080a144a')
      shade.addColorStop(0.33, '#ffffed0d')
      shade.addColorStop(1, '#02102395')
      c.fillStyle = shade
      c.fillRect(0, 0, 1920, 530)
      c.save()
      c.translate(1920, 0)
      c.scale(-1, 1)
      c.beginPath()
      c.rect(1190, 0, 730, 530)
      c.clip()
      if (era === 0) {
        // Rows of punches, including the two zone rows at the top of a card.
        for (let i = 0; i < 32; i++)
          for (let j = 0; j < 12; j++) {
            c.fillStyle =
              (i * 5 + i * i * 3 + 11) % 12 === j || (i % 3 === 1 && j === 1) ? '#ffcd8a' : '#ffdfb923'
            c.fillRect(1215 + i * 21, 38 + j * 40, 9, 22)
          }
      } else if (era === 1) {
        const hues = ['#cf5026', '#f47b32', '#ffbf57', '#f9dc9a', '#769c85']
        hues.forEach((color, i) => {
          c.strokeStyle = color
          c.lineWidth = 33
          c.beginPath()
          c.moveTo(1140, 394 - i * 36)
          c.lineTo(1270, 394 - i * 36)
          c.bezierCurveTo(1510, 394 - i * 36, 1360, 255 - i * 36, 1620, 255 - i * 36)
          c.lineTo(1960, 255 - i * 36)
          c.stroke()
        })
      } else if (era === 2) {
        for (let i = 0; i < 18; i++) {
          c.fillStyle = ['#fa6468', '#f9904a', '#f8d662', '#4cc3ad', '#3e96d2', '#9977c1'][i % 6]
          for (let j = 0; j < 6; j++)
            c.fillRect(
              1200 + i * 42 + j * 18,
              330 - Math.round(2.8 * Math.sin(i * 0.53)) * 36 - j * 36,
              38,
              32
            )
        }
      } else {
        c.strokeStyle = '#80d8c9'
        c.lineWidth = 2.6
        for (let i = 0; i < 10; i++) {
          const radius = Math.max(1, Math.cos(i * 0.155) * 264)
          for (const [a, b] of [
            [radius, 264],
            [264, radius]
          ]) {
            c.beginPath()
            c.ellipse(1500, 250, a, b, -0.39, 0, Math.PI * 2)
            c.stroke()
          }
        }
        c.fillStyle = p.signal
        for (const [x, y] of [
          [1360, 107],
          [1600, 128],
          [1450, 221],
          [1515, 55]
        ]) {
          c.beginPath()
          c.arc(x, y, 10, 0, Math.PI * 2)
          c.fill()
        }
      }
      c.restore()
      c.fillStyle = p.signal
      c.font = 'bold 19px Menlo, monospace'
      c.save()
      // On a phone only the centre of the wall is in view.
      if (narrow) {
        c.translate(780, 57)
        c.scale(0.73, 0.76)
        c.translate(-1100, 0)
      }
      c.fillText('0' + (era + 1) + '    /    COMPUTER HISTORY', 1100, 81)
      c.fillStyle = '#fff5dd'
      c.font = 'bold 177px Helvetica Neue, Arial, sans-serif'
      c.fillText(p.year, 1089, 243, 572)
      c.font = 'bold 32px Helvetica Neue, Arial, sans-serif'
      c.fillText(p.title, 1100, 290, 536)
      c.restore()
      for (let i = 1; i < 8; i++) {
        c.fillStyle = '#121b2316'
        c.fillRect(i * 240, 0, 2, 530)
      }
    },
    2048
  )
}

/** A raised access floor with narrow seams and falloff under the exhibits. */
function tiles(parent: Group, era: number) {
  const p = palettes[era]
  const floor = graphic(
    parent,
    0,
    -0.002,
    0,
    10,
    10,
    (c, w) => {
      c.scale(w / 1600, w / 1600)
      c.fillStyle = p.floor
      c.fillRect(0, 0, 1600, 1600)
      for (let x = 0; x < 16; x++)
        for (let y = 0; y < 16; y++) {
          c.strokeStyle = '#151b2344'
          c.lineWidth = 1.3
          c.strokeRect(x * 100, y * 100, 100, 100)
          c.strokeStyle = '#ffffff48'
          c.strokeRect(x * 100 + 1, y * 100 + 1, 98, 98)
          if ((x * 11 + y * 7) % 5 === 0) {
            c.fillStyle = '#ffffff0e'
            c.fillRect(x * 100, y * 100, 100, 100)
          }
        }
      // A very fine deterministic speckle makes the vinyl less uniform at eye height.
      let seed = 37
      const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
      for (let i = 0; i < 62000; i++) {
        c.fillStyle = i % 2 ? '#ffffff15' : '#0000000f'
        c.fillRect(next() * 1600, next() * 1600, 1.8, 1.4)
      }
      c.lineWidth = 5
      c.strokeStyle = p.edge
      c.beginPath()
      c.roundRect(168, 104, 1264, 1392, 40)
      c.stroke()
      for (let side = 0; side < 4; side++) {
        const dark = c.createLinearGradient(0, 0, 0, 243)
        dark.addColorStop(0, '#10161fbd')
        dark.addColorStop(1, '#08101700')
        c.fillStyle = dark
        c.fillRect(0, 0, 1600, 243)
        c.translate(1600, 0)
        c.rotate(Math.PI / 2)
      }
    },
    1536
  )
  floor.rotation.x = -Math.PI / 2
  const ground = new MeshStandardMaterial({ map: floor.material.map, roughness: 0.96, color: 0xe4e4e4 })
  const plane = new Mesh(new PlaneGeometry(10, 10), ground)
  plane.rotation.copy(floor.rotation)
  plane.position.copy(floor.position)
  plane.receiveShadow = true
  floor.removeFromParent()
  floor.material.dispose()
  floor.geometry.dispose()
  parent.add(plane)
}

/** Soft contact shadows stay under the feet of the cabinets even without real-time shadows. */
export function contact(
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
  strength = 0.8
) {
  const shape = graphic(
    parent,
    x,
    y,
    z,
    width,
    depth,
    (c, w, h) => {
      c.scale(w, h)
      const fall = c.createRadialGradient(0.5, 0.5, 0.04, 0.5, 0.5, 0.5)
      fall.addColorStop(0, 'rgba(12,13,18,' + strength + ')')
      fall.addColorStop(0.55, 'rgba(15,14,18,' + strength * 0.56 + ')')
      fall.addColorStop(1, 'rgba(16,12,12,0)')
      c.fillStyle = fall
      c.fillRect(0, 0, 1, 1)
    },
    128,
    true
  )
  shape.rotation.x = -Math.PI / 2
  return shape
}

function walls(root: Group, era: number, narrow: boolean) {
  const p = palettes[era]
  for (let i = 0; i < 4; i++) {
    const side = group(root)
    side.rotation.y = (i * Math.PI) / 2
    box(side, p.wall, 0, 1.8, -4.96, 10, 3.6, 0.12)
    box(side, p.trim, 0, 0.11, -4.86, 9.84, 0.22, 0.12)
    for (let j = -8; j <= 8; j++) {
      const x = j * 0.58
      if (i === 0 || i === 2) {
        box(side, era === 1 ? '#704528' : p.wall, x, 0.56, -4.88, 0.573, 0.73, 0.06)
      } else {
        box(side, p.edge, x, 0.61, -4.89, 0.568, 0.93, 0.12)
        box(side, p.trim, x, 2.11, -4.85, 0.56, 2.06, 0.07)
        box(side, '#161f33', x, 2.11, -4.79, 0.51, 1.98, 0.04)
      }
    }
    if (i % 2 === 1) {
      // High clerestory lights, venetian blinds and the outline of the neighbouring wing.
      graphic(
        side,
        0,
        2.11,
        -4.75,
        9.72,
        1.95,
        (c, w, h) => {
          const glow = c.createLinearGradient(0, 0, 0, h)
          glow.addColorStop(0, ['#487b96', '#ef8741', '#342853', '#4784a6'][era])
          glow.addColorStop(1, ['#f1efe6', '#ffecaa', '#f48378', '#c0f0eb'][era])
          c.fillStyle = glow
          c.fillRect(0, 0, w, h)
          for (let k = 0; k < 42; k++) {
            const y = h * (0.48 + 0.35 * Math.sin(k * 82.83) ** 2)
            c.fillStyle = '#172838b0'
            c.fillRect((k * w) / 42, y, w / 42, h)
            for (let m = 0; m < 4; m++)
              for (let j = 0; j < 6; j++) {
                if ((k * 7 + j * 3 + m) % 5 !== 0) continue
                c.fillStyle = '#ffda8a'
                c.fillRect((k * w) / 42 + 4 + m * 5, y + 6 + j * 8, 3, 4)
              }
          }
          for (let j = 0; j < 21; j++) {
            c.fillStyle = '#132536ac'
            c.fillRect(0, (j * h) / 21, w, h / 53)
            c.fillStyle = '#fcf8ef56'
            c.fillRect(0, (j * h) / 21, w, 1.6)
          }
        },
        1024
      )
      for (let j = -4; j <= 4; j++) box(side, p.trim, j * 1.14, 2.1, -4.72, 0.071, 2.11, 0.15)
      box(side, p.trim, 0, 1.09, -4.72, 9.75, 0.09, 0.31, 0.01)
      box(side, p.trim, 0, 3.14, -4.72, 9.75, 0.085, 0.31)
    }
    for (let j = -1; j <= 1; j += 2) {
      box(side, p.trim, 4.56 * j, 1.74, -4.69, 0.23, 3.48, 0.44)
      box(side, p.wall, 4.56 * j, 1.74, -4.438, 0.19, 3.48, 0.08)
    }
    if (i === 2) {
      box(side, p.feature, 0, 2, -4.83, 9.2, 2.46, 0.1)
      for (const s of [-1, 1]) {
        box(side, p.trim, 0.51 * s, 1.2, -4.7, 0.998, 2.4, 0.1)
        box(side, '#192e3f', 0.51 * s, 1.55, -4.64, 0.72, 1.28, 0.025)
        box(side, steel, 0.17 * s, 1.15, -4.56, 0.045, 0.44, 0.08)
        label(side, p.year, p.signal, s * 2.8, 1.73, -4.742, 2.0, 0.67)
      }
      label(side, 'COMPUTER HISTORY', porcelain, 0, 2.72, -4.75, 2.45, 0.24)
    }
    box(side, p.trim, 0, 3.46, -4.75, 9.75, 0.16, 0.27)
    luminous(side, era === 1 ? '#ffdb9d' : '#fff4d9', 0, 3.355, -4.58, 9.44, 0.04, 0.045)
  }
  mural(root, era, narrow)
}

function ceiling(root: Group, era: number) {
  const p = palettes[era]
  box(root, p.ceiling, 0, 3.66, 0, 9.96, 0.16, 9.92)
  const beam = era === 0 ? '#9ba4a4' : p.trim
  for (let i = -8; i <= 8; i++) {
    box(root, beam, i * 0.6, 3.57, 0, 0.025, 0.03, 9.7)
    box(root, beam, 0, 3.57, i * 0.6, 9.7, 0.03, 0.025)
  }
  for (let i = -2; i <= 2; i++)
    for (let j = -2; j <= 2; j++) {
      const x = i * 1.8,
        z = j * 1.8
      const warm = era === 1 ? '#fff1bd' : era === 2 ? '#bce5ff' : '#fffde8'
      if (era === 1 || era === 3) {
        const r = era === 1 ? 0.39 : 0.46
        cyl(root, p.trim, x, 3.39, z, 0.045, 0.38)
        cyl(root, era === 1 ? '#eadab6' : '#dce6f3', x, 3.2, z, r, 0.14)
        cyl(root, p.edge, x, 3.16, z, r + 0.004, 0.025)
        cyl(root, porcelain, x, 3.104, z, r * 0.84, 0.06)
        const light = ring(root, warm, x, 3.058, z, r * 0.74, 0.029)
        light.rotation.x = -Math.PI / 2
        light.userData.batch = 'lit'
        if (era === 1)
          for (let k = -1; k <= 1; k++) luminous(root, warm, x + k * 0.11, 3.055, z, 0.07, 0.09, 0.34)
      } else {
        box(root, p.trim, x, 3.515, z, 1.26, 0.08, 0.6)
        for (let k = -1; k <= 1; k++) luminous(root, warm, x, 3.465, z + k * 0.177, 1.17, 0.048, 0.143)
      }
    }
}

export function shell(root: Group, era: number, narrow: boolean) {
  tiles(root, era)
  walls(root, era, narrow)
  ceiling(root, era)
}

function deskLamp(parent: Group, color: string) {
  const base = group(parent, -0.724, 0, -0.25)
  cyl(base, shadow, 0, 0.012, 0, 0.097, 0.024)
  cyl(base, color, 0, 0.035, 0, 0.081, 0.03)
  wire(base, steel, 0.013, [
    [0, 0.04, 0],
    [-0.064, 0.26, 0],
    [-0.04, 0.47, 0],
    [0.05, 0.5, 0.08]
  ])
  const hood = group(base, 0.073, 0.48, 0.09)
  hood.rotation.z = 0.52
  cyl(hood, color, 0, 0, 0, 0.103, 0.094)
  cyl(hood, shadow, 0, -0.048, 0, 0.096, 0.012)
  lamp(hood, '#ffedab', 0, -0.06, 0, 0.049)
  contact(base, 0, 0.001, 0, 0.38, 0.28)
}

function portable(parent: Group) {
  const pc = group(parent, 0.554, 0, 0.02)
  box(pc, '#6b6458', 0, 0.016, 0, 0.55, 0.032, 0.42, 0.008)
  box(pc, '#d5ccb7', 0, 0.159, -0.068, 0.588, 0.289, 0.37, 0.018)
  box(pc, '#bbb49e', 0, 0.072, 0.149, 0.586, 0.091, 0.204, 0.012)
  box(pc, '#332f28', -0.096, 0.191, 0.122, 0.318, 0.168, 0.009)
  box(pc, '#2c463e', -0.138, 0.192, 0.129, 0.178, 0.131, 0.012, 0.005)
  label(pc, 'READY', '#c6f7b0', -0.14, 0.208, 0.136, 0.13, 0.034)
  box(pc, '#494039', 0.162, 0.19, 0.12, 0.152, 0.158, 0.018)
  box(pc, '#181613', 0.162, 0.2, 0.13, 0.113, 0.081, 0.006)
  for (let i = 0; i < 6; i++) box(pc, '#c6b795', 0.111 + i * 0.019, 0.139, 0.132, 0.012, 0.02, 0.015)
  for (let i = 0; i < 17; i++)
    for (let j = 0; j < 4; j++)
      box(
        pc,
        i > 13 ? '#737269' : '#e3d9bc',
        -0.247 + i * 0.03,
        0.124,
        0.113 + j * 0.031,
        0.026,
        0.014,
        0.025
      )
  label(pc, 'IBM   5110', porcelain, 0.166, 0.283, 0.12, 0.14, 0.025, '#28282a')
  contact(pc, 0, 0.001, 0, 0.91, 0.75)
}

export function table(parent: Group, id: string, era: number) {
  const p = palettes[era]
  const desk = group(parent, 0, 0.78, 0)
  box(desk, p.work, 0, -0.034, 0, 1.92, 0.068, 1.1, 0.014)
  box(desk, p.trim, 0, -0.081, 0, 1.91, 0.028, 1.08)
  box(desk, p.edge, 0, -0.055, 0.55, 1.88, 0.019, 0.008)
  for (const side of [-1, 1]) {
    const x = 0.766 * side
    box(desk, p.trim, x, -0.734, 0, 0.18, 0.09, 0.97, 0.015)
    box(desk, p.work, x, -0.397, 0, 0.125, 0.636, 0.816, 0.009)
  }
  box(desk, p.trim, 0, -0.331, -0.372, 1.47, 0.472, 0.056)
  contact(desk, 0, 0.001, 0, 1.46, 0.997, 0.65)
  if (id === 'apple') portable(desk)
  if (['altair', 'c64', 'mac', 'pentium', 'thinkpad'].includes(id))
    deskLamp(desk, era === 3 ? '#6f6ba4' : p.edge)
  return desk
}

/** Real signs distinguish the stations when viewed from anywhere in a headset. */
export function plaque(parent: Group, era: number, index: number, title: string, tall: boolean) {
  const x = tall ? 0.71 : 0.46
  const z = tall ? 0.59 : 0.51
  const y = tall ? 0.68 : 0.79
  const stem = group(parent, x, y, z)
  if (tall) {
    cyl(stem, palettes[era].trim, 0, -0.349, 0, 0.016, 0.68)
    cyl(stem, palettes[era].trim, 0, -0.66, 0, 0.096, 0.036)
  }
  stem.rotation.y = -0.06
  const plate = group(stem, 0, 0.064, 0)
  plate.rotation.x = -0.28
  box(plate, shadow, 0, 0, -0.012, 0.451, 0.134, 0.025, 0.006)
  graphic(plate, 0, 0, 0.002, 0.443, 0.126, (c, w, h) => {
    c.fillStyle = '#14222b'
    c.fillRect(0, 0, w, h)
    c.fillStyle = palettes[era].signal
    c.fillRect(0, 0, 11, h)
    c.font = 'bold 26px Menlo,monospace'
    c.fillText('0' + (index + 1) + '   /   ' + palettes[era].year, 31, 42)
    c.fillStyle = '#fff9e2'
    c.font = 'bold 43px Helvetica Neue, Arial, sans-serif'
    c.fillText(title, 28, 108, w - 46)
  })
}
