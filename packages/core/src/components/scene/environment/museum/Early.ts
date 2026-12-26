import { ExtrudeGeometry, Mesh, MeshStandardMaterial, Shape, type Group } from 'three'
import { box, cyl, graphic, group, label, lamp, motion, ring, wire } from './kit'

// The machines face the visitor along +Z. All dimensions are in metres.
const black = '#151b20'
const graphite = '#2c3439'
const steel = '#909fa4'
const chrome = '#ced8d6'
const ivory = '#e5e0ce'
const red = '#cb3825'
const darkRed = '#932921'
const blue = '#315475'
const paper = '#fff8de'
const green = '#81ed94'
const amber = '#ffbe55'
const tau = Math.PI * 2

function wheels(root: Group, width: number, depth: number) {
  for (const side of [-1, 1]) {
    for (const z of [-depth, depth]) {
      const x = side * width
      cyl(root, black, x, 0.042, z, 0.042, 0.04, 'z', 12)
      cyl(root, steel, x, 0.042, z, 0.019, 0.045, 'z', 12)
      box(root, graphite, x, 0.078, z, 0.035, 0.052, 0.048)
    }
  }
}

function badge(root: Group, model: string, x: number, y: number, z: number) {
  box(root, chrome, x, y, z, 0.195, 0.048, 0.009)
  label(root, 'IBM', ivory, x - 0.058, y, z + 0.005, 0.073, 0.04, blue)
  label(root, model, ivory, x + 0.037, y, z + 0.005, 0.112, 0.04, graphite)
}

function switches(root: Group, x: number, y: number, z: number, spacing: number, colors: string[]) {
  const left = x - (spacing * (colors.length - 1)) / 2
  colors.forEach((color, i) => {
    const slot = left + spacing * i
    box(root, black, slot, y, z, spacing * 0.95, spacing * 0.67, 0.012)
    box(root, color, slot, y, z + 0.007, spacing * 0.79, spacing * 0.55, 0.014, 0.002)
  })
}

function dial(root: Group, x: number, y: number, z: number, r: number, angle: number) {
  cyl(root, black, x, y, z, r * 1.26, r, 'z', 16)
  cyl(root, ivory, x, y, z + r * 0.65, r, r, 'z', 16)
  const index = group(root, x, y, z + r * 1.17)
  index.rotation.z = angle
  box(index, graphite, 0, r * 0.46, 0, 0.003, r * 0.84, 0.002)
}

// The 1401 console sits proud of a pair of steel frames. The upper panel
// carries the register lamps, the sloping shelf holds the operator controls.
function cpu(root: Group) {
  box(root, black, 0, 0.063, -0.04, 1.57, 0.126, 0.72)
  box(root, graphite, 0, 0.89, -0.05, 1.68, 1.58, 0.77, 0.012)
  for (const side of [-1, 1]) {
    box(root, red, side * 0.843, 0.89, -0.05, 0.015, 1.54, 0.72)
    for (const y of [0.165, 1.607]) box(root, blue, side * 0.415, y, 0.342, 0.799, 0.105, 0.026)
  }
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) * 0.203
    box(root, i < 2 || i > 5 ? red : '#41494d', x, 0.528, 0.35, 0.199, 0.594, 0.042, 0.004)
    if (i >= 2) box(root, i < 6 ? '#333a40' : red, x, 1.228, 0.35, 0.199, 0.616, 0.042, 0.004)
  }
  for (const x of [-0.833, 0, 0.833]) box(root, steel, x, 0.89, 0.373, 0.028, 1.59, 0.044)
  for (const y of [0.108, 0.225, 0.826, 0.918, 1.542, 1.675]) box(root, chrome, 0, y, 0.374, 1.67, 0.014, 0.022)
  for (const x of [-0.42, 0.42]) box(root, black, x, 0.871, 0.347, 0.799, 0.074, 0.014)
  badge(root, '1401', 0.689, 1.485, 0.38)

  const panel = group(root, -0.613, 1.272, 0.385)
  panel.rotation.x = -0.09
  box(panel, steel, 0, 0, 0, 0.408, 0.764, 0.052, 0.008)
  box(panel, graphite, 0, 0, 0.028, 0.388, 0.739, 0.014)
  label(panel, 'A REGISTER           B REGISTER', ivory, 0, 0.323, 0.036, 0.334, 0.021)
  for (const x of [-0.09, 0.09]) {
    box(panel, steel, x, 0.227, 0.037, 0.161, 0.134, 0.005)
    box(panel, black, x, 0.227, 0.04, 0.153, 0.126, 0.004)
    for (let row = 0; row < 4; row++) {
      for (let bit = 0; bit < 6; bit++) {
        const lit = ((0x9c4d >> ((bit + 6 * row + (x < 0 ? 4 : 0)) % 16)) & 1) === 1
        const px = x + (bit - 2.5) * 0.021
        const py = 0.267 - row * 0.026
        if (lit) lamp(panel, amber, px, py, 0.043, 0.005)
        else cyl(panel, '#523c21', px, py, 0.043, 0.005, 0.004, 'z', 8)
      }
    }
  }
  switches(panel, 0, 0.115, 0.04, 0.052, ['#abb84a', '#b8ca4d', '#d0d966', '#96b45c', '#b5c74d', '#93ab43'])
  const desk = group(panel, 0, 0, 0.059)
  desk.rotation.x = -0.21
  box(desk, '#51595e', 0, 0, 0, 0.381, 0.17, 0.039, 0.004)
  for (let i = 0; i < 5; i++) dial(desk, (i - 2) * 0.067, 0.041, 0.025, 0.016, i - 2)
  switches(desk, 0, -0.038, 0.024, 0.044, [red, black, '#439787', ivory, red, ivory, '#bccc5a', steel])
  label(panel, 'MODE SELECT', ivory, -0.065, -0.165, 0.037, 0.155, 0.019)
  dial(panel, -0.067, -0.237, 0.047, 0.04, -0.72)
  for (let i = 0; i < 6; i++) {
    const y = -0.14 - i * 0.035
    cyl(panel, black, 0.101, y, 0.042, 0.012, 0.014, 'z', 10)
    cyl(panel, chrome, 0.101, y, 0.059, 0.004, 0.022, 'z', 8).rotation.x += 0.41
  }
}

function tape(root: Group) {
  wheels(root, 0.355, 0.278)
  box(root, graphite, 0, 0.891, -0.028, 0.865, 1.61, 0.644, 0.012)
  box(root, '#c7ccc2', 0, 0.895, 0.293, 0.796, 1.538, 0.016)
  for (const y of [0.11, 1.68]) box(root, chrome, 0, y, 0.366, 0.864, 0.036, 0.154)
  const run = motion(root, 'tape', 'on')
  const stopped = motion(root, 'tape', 'off')
  for (const side of [-1, 1]) {
    box(root, steel, side * 0.414, 0.895, 0.36, 0.035, 1.548, 0.156)
    box(root, chrome, side * 0.395, 0.895, 0.425, 0.008, 1.54, 0.012)
    const x = side * 0.189
    // A loop of tape hangs under tension in each vacuum column.
    box(root, steel, x, 0.51, 0.319, 0.124, 0.733, 0.028)
    box(root, '#49505a', x, 0.51, 0.337, 0.097, 0.732, 0.012)
    const low = side < 0 ? 0.317 : 0.397
    wire(root, black, 0.005, [
      [x - 0.039, 0.929, 0.35],
      [x - 0.039, low, 0.35],
      [x, low - 0.038, 0.35],
      [x + 0.039, low, 0.35],
      [x + 0.039, 0.929, 0.35]
    ])
    box(root, chrome, x + 0.054, 0.512, 0.35, 0.007, 0.72, 0.015)
    const reel = motion(root, 'tape', 'spin', x, 1.43, 0.363)
    cyl(reel, steel, 0, 0, -0.028, 0.167, 0.016, 'z', 40)
    cyl(reel, '#553b2f', 0, 0, -0.009, side < 0 ? 0.147 : 0.114, 0.03, 'z', 36)
    cyl(reel, ivory, 0, 0, 0.015, 0.168, 0.017, 'z', 48)
    ring(reel, chrome, 0, 0, 0.024, 0.16, 0.004)
    cyl(reel, graphite, 0, 0, 0.029, 0.059, 0.02, 'z')
    cyl(reel, steel, 0, 0, 0.039, 0.046, 0.019, 'z')
    box(reel, chrome, 0, 0, 0.052, 0.057, 0.057, 0.01, 0.004).rotation.z = Math.PI / 4
    for (let i = 0; i < 3; i++) {
      const angle = (i * tau) / 3 + side * 0.42
      box(
        reel,
        graphite,
        0.104 * Math.sin(angle),
        0.104 * Math.cos(angle),
        0.025,
        0.024,
        0.042,
        0.004,
        0.004
      ).rotation.z = -angle
    }
    for (const [dx, y, r] of [
      [0.302, 1.214, 0.014],
      [0.189, 1.191, 0.028],
      [0.111, 1.203, 0.019]
    ]) {
      cyl(root, black, dx * side, y, 0.351, r, 0.074, 'z', 16)
      cyl(root, chrome, dx * side, y, 0.39, r * 0.62, 0.005, 'z', 16)
    }
    wire(root, '#45291d', 0.004, [
      [side * 0.312, 1.4, 0.365],
      [side * 0.315, 1.214, 0.365],
      [side * 0.201, 1.163, 0.365],
      [side * 0.112, 1.181, 0.365],
      [0, 1.18, 0.365]
    ])
  }
  box(root, graphite, 0, 1.18, 0.348, 0.166, 0.093, 0.085)
  box(root, steel, 0, 1.19, 0.394, 0.119, 0.046, 0.01)
  box(root, red, 0, 0.996, 0.384, 0.793, 0.281, 0.098, 0.006)
  badge(root, '2401', 0.272, 1.075, 0.437)
  box(root, graphite, 0, 1.77, 0.195, 0.532, 0.161, 0.229, 0.009)
  box(root, ivory, 0, 1.776, 0.314, 0.523, 0.142, 0.015)
  switches(root, 0.036, 1.752, 0.325, 0.05, [blue, steel, blue, red, ivory])
  label(root, '02', black, -0.178, 1.779, 0.323, 0.078, 0.052, '#e4c265')
  for (const x of [-0.052, 0, 0.052]) lamp(run, green, x, 1.807, 0.326, 0.012)
  lamp(stopped, amber, 0.111, 1.807, 0.326, 0.012)
}

// Two card hoppers feed five independent stacker pockets. The leading card
// faces out so that the rows of rectangular perforations can be read up close.
function reader(root: Group) {
  wheels(root, 0.721, 0.278)
  box(root, graphite, 0, 0.501, -0.029, 1.559, 0.832, 0.712, 0.016)
  for (const x of [-0.395, 0.395]) {
    box(root, red, x, 0.302, 0.335, 0.77, 0.361, 0.037, 0.009)
    box(root, darkRed, x, 0.461, 0.356, 0.243, 0.018, 0.007)
  }
  box(root, steel, 0, 0.494, 0.335, 1.566, 0.022, 0.063)
  box(root, black, 0, 0.621, 0.325, 1.486, 0.221, 0.03)
  for (let n = 0; n < 5; n++) {
    const x = (n - 2) * 0.282
    const bin = group(root, x, 0.556, 0.397)
    bin.rotation.x = -0.35
    box(bin, steel, 0, 0, 0, 0.27, 0.024, 0.186)
    for (const edge of [-0.118, 0.118]) box(bin, chrome, edge, 0.051, 0.015, 0.014, 0.117, 0.174)
    if (n !== 1 && n !== 4) {
      box(bin, '#dbbf83', 0, 0.053, 0.026, 0.187, 0.084, 0.102)
      for (let j = 0; j < 6; j++) box(bin, '#f0d79f', 0, 0.022 + 0.013 * j, 0.079, 0.188, 0.006, 0.005)
    }
    box(bin, graphite, 0, 0.032, 0.093, 0.23, 0.054, 0.011)
    box(root, ivory, x, 0.738, 0.356, 0.043, 0.016, 0.008)
  }
  box(root, '#bac3c0', 0, 0.836, 0.336, 1.583, 0.159, 0.081, 0.006)
  box(root, graphite, 0, 0.848, 0.38, 1.51, 0.104, 0.02)
  for (const side of [-1, 1]) {
    switches(root, side * 0.528, 0.849, 0.395, 0.05, [ivory, '#4c998a', ivory, red, steel])
    for (let i = 0; i < 4; i++) lamp(root, i === 0 ? green : amber, side * (0.174 + i * 0.047), 0.853, 0.394, 0.01)
  }
  badge(root, '1402', 0, 0.85, 0.395)

  box(root, ivory, 0, 0.936, 0, 1.61, 0.041, 0.8, 0.011)
  box(root, steel, 0, 1.028, -0.115, 1.535, 0.145, 0.501, 0.009)
  box(root, graphite, 0, 1.03, 0.137, 1.456, 0.099, 0.017)
  box(root, blue, 0, 1.103, -0.121, 1.54, 0.023, 0.512)
  for (const side of [-1, 1]) {
    const feed = group(root, side * 0.539, 0.962, 0.239)
    for (const x of [-0.105, 0.105]) box(feed, chrome, x, 0.152, 0, 0.014, 0.302, 0.13)
    cyl(feed, black, 0, 0.051, 0.043, 0.028, 0.238, 'x', 16)
    const height = side < 0 ? 0.146 : 0.08
    box(feed, '#ddc691', 0, 0.081 + height / 2, 0, 0.188, height, 0.091)
    for (let line = 0; line < 8; line++)
      box(feed, '#b69d71', 0, 0.084 + (line * height) / 8, 0.046, 0.182, 0.002, 0.002)
    box(feed, paper, 0, 0.084 + height, 0, 0.186, 0.006, 0.091)
    box(feed, graphite, 0, 0.108 + height, -0.003, 0.038, 0.043, 0.072, 0.006)
  }
  const card = group(root, 0, 1.029, 0.258)
  card.rotation.x = -0.42
  box(card, graphite, 0, 0.015, -0.009, 0.28, 0.167, 0.018, 0.004)
  graphic(card, 0, 0.015, 0.002, 0.239, 0.117, (ctx, w, h) => {
    ctx.fillStyle = '#efcf91'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#795734'
    ctx.font = 'bold 18px monospace'
    ctx.fillText('PAYROLL    CLOCK 0261    HOURS 40.00', 18, 27)
    for (let col = 0; col < 80; col++) {
      for (let row = 0; row < 12; row++) {
        const x = 16 + (col * (w - 30)) / 80
        const y = 40 + (row * (h - 50)) / 12
        ctx.fillStyle = row === (col * 7 + (col % 5) * 3) % 12 ? '#262522' : '#d2b47b'
        ctx.fillRect(x, y, 3, 10)
      }
    }
  })
}

function printer(root: Group) {
  wheels(root, 0.626, 0.318)
  box(root, graphite, 0, 0.595, -0.06, 1.421, 1.03, 0.769, 0.022)
  for (const side of [-1, 1]) {
    box(root, red, side * 0.57, 0.437, 0.346, 0.278, 0.659, 0.081, 0.009)
    box(root, darkRed, side * 0.569, 0.641, 0.39, 0.134, 0.031, 0.013)
    box(root, chrome, side * 0.569, 0.648, 0.398, 0.122, 0.009, 0.018)
    box(root, steel, side * 0.415, 0.412, 0.348, 0.018, 0.612, 0.088)
  }
  box(root, black, 0, 0.427, 0.326, 0.792, 0.626, 0.031)
  box(root, steel, 0, 0.153, 0.408, 0.813, 0.046, 0.251)
  // The stack folds at the perforations, clear of the pressure rollers.
  box(root, ivory, 0, 0.239, 0.413, 0.553, 0.119, 0.214)
  for (let i = 0; i < 9; i++) box(root, paper, 0, 0.186 + i * 0.014, 0.517, 0.547, 0.008, 0.02)
  cyl(root, black, 0, 0.763, 0.386, 0.05, 0.8, 'x', 24)
  for (const x of [-0.324, 0.324]) {
    cyl(root, steel, x, 0.763, 0.386, 0.056, 0.053, 'x', 24)
    box(root, chrome, x, 0.778, 0.437, 0.016, 0.109, 0.022)
  }
  const log = group(root, 0, 0.539, 0.466)
  log.rotation.x = 0.125
  box(log, ivory, 0, 0, -0.004, 0.537, 0.478, 0.006)
  graphic(log, 0, 0, 0, 0.537, 0.478, (ctx, w, h) => {
    ctx.fillStyle = '#f2f1dc'
    ctx.fillRect(0, 0, w, h)
    const step = h / 20
    for (let i = 0; i < 20; i++) {
      if (!(i % 2)) {
        ctx.fillStyle = '#b3d2b1'
        ctx.fillRect(26, i * step, w - 52, step)
      }
      ctx.fillStyle = '#363b3a'
      ctx.font = 'bold 13px monospace'
      const hours = i % 6 === 0 ? 32 : 40
      const rate = 2 + (i % 4) * 0.25
      const pay = (hours * rate).toFixed(2).padStart(6)
      const line =
        i === 0
          ? 'CLOCK     WEEK     HOURS     RATE     GROSS PAY'
          : '0' + (260 + i) + '       38     ' + hours + '.00     ' + rate.toFixed(2) + '       ' + pay
      ctx.fillText(line, 43, i * step + step * 0.73)
      for (const x of [13, w - 13]) {
        ctx.beginPath()
        ctx.arc(x, i * step + step / 2, 5, 0, tau)
        ctx.fill()
      }
    }
  })
  box(root, '#c6cec9', 0, 0.97, -0.015, 1.47, 0.324, 0.865, 0.024)
  box(root, '#444e52', 0, 0.979, 0.41, 1.437, 0.246, 0.041, 0.008)
  box(root, black, 0, 0.954, 0.432, 0.828, 0.131, 0.014)
  box(root, '#657670', 0, 0.966, 0.44, 0.798, 0.058, 0.008)
  box(root, '#b6cebb', 0, 0.997, 0.445, 0.781, 0.008, 0.005)
  badge(root, '1403', 0.563, 1.01, 0.44)
  switches(root, -0.552, 0.953, 0.443, 0.049, [red, '#6ca69b', steel, ivory, blue])
  label(root, 'CARRIAGE     PRINT', ivory, -0.55, 1.025, 0.434, 0.205, 0.027)
  for (let i = 0; i < 9; i++) box(root, steel, 0, 1.134, -0.318 + i * 0.034, 1.184, 0.003, 0.015)
}

// Each section turns around the same axis. The upholstery tapers inward
// rather than colliding at the seams or closing the service entrance.
function sector(root: Group, color: string, inner: number, outer: number, y: number, height: number, bevel: number) {
  const middle = -Math.PI / 2
  const arc = tau / 32 - 0.014
  const path = new Shape()
  path.absarc(0, 0, outer, middle - arc, middle + arc, false)
  path.absarc(0, 0, inner, middle + arc, middle - arc, true)
  path.closePath()
  const shell = new ExtrudeGeometry(path, {
    depth: height,
    curveSegments: 4,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2
  })
  shell.rotateX(-Math.PI / 2)
  const section = new Mesh(shell, new MeshStandardMaterial({ color }))
  section.userData.batch = 'solid'
  section.position.y = y
  root.add(section)
}

function cray(root: Group) {
  for (let index = 0; index < 12; index++) {
    const bay = group(root)
    bay.rotation.y = Math.PI + ((index - 5.5) * tau) / 16
    sector(bay, black, 0.267, 0.994, 0, 0.103, 0)
    sector(bay, '#513729', 0.267, 1.024, 0.1, 0.2, 0.003)
    sector(bay, '#252530', 0.625, 1.054, 0.303, 0.045, 0.007)
    sector(bay, '#494449', 0.635, 1.064, 0.357, 0.079, 0.011)
    sector(bay, '#1f2229', 0.27, 0.631, 0.302, 1.694, 0.001)
    box(bay, '#702621', 0, 1.238, 0.63, 0.235, 1.598, 0.051, 0.007)
    box(bay, '#9e4331', 0, 1.249, 0.657, 0.187, 1.558, 0.014, 0.004)
    // Inlaid walnut slats alternate in width and tone across each door.
    for (let j = 0; j < 6; j++) {
      const tint = ['#76351e', '#a25630', '#773123'][(index + j) % 3]
      box(bay, tint, -0.074 + j * 0.029, 1.249, 0.665, 0.006 + (j % 3) * 0.002, 1.547, 0.003)
    }
    for (const side of [-1, 1]) {
      box(bay, '#ada79a', side * 0.107, 1.244, 0.668, 0.012, 1.591, 0.024)
      box(bay, graphite, side * 0.095, 1.254, 0.27, 0.015, 1.494, 0.026)
    }
    box(bay, steel, 0, 2.039, 0.481, 0.197, 0.035, 0.382)
    for (let j = 0; j < 7; j++) box(bay, graphite, 0, 2.058, 0.365 + j * 0.036, 0.156, 0.006, 0.017)
    if (index === 0 || index === 11) {
      box(bay, black, 0, 1.788, 0.681, 0.193, 0.082, 0.016)
      label(bay, 'CRAY–1', '#eadfbb', 0, 1.789, 0.69, 0.166, 0.05)
      const end = group(bay, 0, 0, 0)
      end.rotation.y = ((index === 0 ? -1 : 1) * tau) / 32
      for (let j = 0; j < 20; j++) {
        const x = index === 0 ? -0.003 : 0.003
        box(end, '#626066', x, 0.511 + 0.074 * j, 0.462, 0.025, 0.009, 0.349)
      }
    }
  }
}

function altair(root: Group) {
  const enamel = '#294c74'
  // A matching 88-DCDD drive below the processor. The drive's slot
  // and lever accommodate an eight-inch floppy.
  for (const y of [0, 0.179]) {
    for (const x of [-0.18, 0.18]) {
      for (const z of [-0.17, 0.17]) cyl(root, black, x, y + 0.006, z, 0.013, 0.012, 'y', 12)
    }
    box(root, enamel, 0, y + 0.095, 0, 0.452, 0.167, 0.44, 0.005)
    box(root, '#1e252c', 0, y + 0.095, 0.218, 0.435, 0.152, 0.007)
    for (const x of [-0.204, 0.204]) {
      for (const dy of [0.028, 0.16]) cyl(root, steel, x, y + dy, 0.223, 0.004, 0.004, 'z', 10)
    }
  }
  box(root, '#dbd2b7', 0.067, 0.096, 0.229, 0.246, 0.093, 0.022, 0.003)
  box(root, black, 0.067, 0.107, 0.241, 0.218, 0.008, 0.004)
  box(root, '#ad9f82', 0.067, 0.123, 0.249, 0.16, 0.02, 0.016, 0.003)
  label(root, 'ALTAIR  88–DCDD', ivory, -0.128, 0.12, 0.223, 0.119, 0.014)
  dial(root, -0.161, 0.079, 0.225, 0.009, 0.6)
  const on = motion(root, 'altair', 'on')
  const flash = motion(root, 'altair', 'blink')
  const idle = motion(root, 'altair', 'off')
  lamp(on, green, -0.106, 0.079, 0.225, 0.005)
  lamp(idle, amber, -0.106, 0.079, 0.225, 0.005)
  lamp(flash, '#ff4a26', 0.17, 0.071, 0.241, 0.004)
  label(root, 'MITS     ALTAIR 8800', ivory, 0.101, 0.211, 0.223, 0.184, 0.018)
  label(root, 'STATUS', chrome, -0.131, 0.337, 0.223, 0.061, 0.009)
  label(root, 'DATA', chrome, 0.119, 0.337, 0.223, 0.051, 0.009)
  label(root, 'ADDRESS', chrome, 0, 0.305, 0.223, 0.063, 0.009)
  for (let i = 0; i < 16; i++) {
    const x = (i - 7.5) * 0.025
    // Active panels alternate between two binary addresses. Leave some bulbs dark
    // in both phases so that a still frame reads as data, too.
    for (const y of [0.291, 0.32]) {
      cyl(root, '#722926', x, y, 0.224, 0.0055, 0.006, 'z', 10)
      const steady = y === 0.291 ? 0x2660 : 0x4409
      const pulsed = y === 0.291 ? 0x10a : 0x12b0
      const bit = 1 << (15 - i)
      if ((steady | pulsed) & bit) lamp(steady & bit ? on : flash, '#ff4923', x, y, 0.227, 0.005)
    }
    // The original panel separates its upper address switches from
    // the shorter, lower bank of momentary controls.
    for (const y of i < 8 ? [0.26, 0.222] : [0.26]) {
      cyl(root, steel, x, y, 0.226, 0.006, 0.009, 'z', 10)
      cyl(root, chrome, x, y + (i % 3 ? -0.004 : 0.004), 0.237, 0.0028, 0.02, 'z', 8).rotation.x = i % 3 ? 0.56 : -0.56
      box(root, ivory, x, y + 0.012, 0.223, 0.014, 0.002, 0.001)
    }
  }
  lamp(idle, '#ff6329', -0.1875, 0.32, 0.227, 0.005)
  for (let i = 0; i < 14; i++) box(root, black, 0, 0.358, -0.168 + i * 0.012, 0.352, 0.002, 0.005)
  const disk = group(root, 0.36, 0.003, 0.05)
  disk.rotation.y = -0.131
  box(disk, '#28262a', 0, 0, 0, 0.203, 0.005, 0.203, 0.002)
  cyl(disk, '#625741', 0, 0.003, 0, 0.019, 0.002)
  cyl(disk, '#a37444', 0, 0.004, 0, 0.013, 0.002)
  box(disk, black, 0, 0.003, 0.058, 0.014, 0.002, 0.058)
  label(disk, 'BASIC    8K', black, -0.038, 0.004, -0.069, 0.092, 0.032, paper).rotation.x = -Math.PI / 2
}

function apple(root: Group) {
  const shell = '#e2d6b8'
  const inset = '#998d79'
  const coffee = '#503b30'
  const home = group(root, -0.112)
  // The keyboard, mainboard and power supply share the same molded case.
  box(home, '#5f584b', 0, 0.022, 0, 0.439, 0.044, 0.408, 0.009)
  box(home, shell, 0, 0.066, -0.067, 0.47, 0.105, 0.317, 0.015)
  for (const side of [-1, 1]) {
    for (let n = 0; n < 11; n++) box(home, inset, side * 0.235, 0.077, -0.191 + n * 0.014, 0.003, 0.031, 0.006)
  }
  const keyboard = group(home, 0, 0.077, 0.151)
  keyboard.rotation.x = 0.217
  box(keyboard, shell, 0, -0.013, 0, 0.47, 0.058, 0.17, 0.012)
  box(keyboard, coffee, 0, 0.017, 0, 0.374, 0.008, 0.132, 0.005)
  for (let row = 0; row < 4; row++) {
    for (let key = 0; key < 13; key++) {
      const x = -0.168 + 0.026 * key + row * 0.007
      const z = -0.047 + row * 0.024
      box(keyboard, key === 0 || key === 12 ? '#79594b' : '#664833', x, 0.03, z, 0.023, 0.018, 0.022)
      box(keyboard, '#eee4cb', x - 0.004, 0.04, z - 0.004, 0.006, 0.001, 0.002)
    }
  }
  box(keyboard, '#725344', 0, 0.029, 0.05, 0.198, 0.018, 0.021, 0.003)
  lamp(keyboard, amber, -0.164, 0.025, 0.05, 0.006)

  box(home, inset, 0, 0.126, -0.071, 0.355, 0.022, 0.238)
  box(home, shell, 0, 0.287, -0.073, 0.392, 0.304, 0.339, 0.018)
  box(home, '#b0a282', -0.016, 0.29, 0.096, 0.324, 0.265, 0.02, 0.012)
  box(home, '#302f2b', -0.016, 0.29, 0.105, 0.302, 0.241, 0.017, 0.008)
  graphic(home, -0.016, 0.29, 0.115, 0.289, 0.226, (ctx, w, h) => {
    ctx.fillStyle = '#302f2b'
    ctx.fillRect(0, 0, w, h)
    ctx.beginPath()
    ctx.moveTo(w * 0.09, h * 0.027)
    ctx.quadraticCurveTo(w * 0.5, -h * 0.012, w * 0.91, h * 0.027)
    ctx.quadraticCurveTo(w * 0.98, h * 0.04, w * 0.981, h * 0.12)
    ctx.quadraticCurveTo(w * 1.02, h * 0.53, w * 0.975, h * 0.9)
    ctx.quadraticCurveTo(w * 0.97, h * 0.97, w * 0.91, h * 0.977)
    ctx.quadraticCurveTo(w * 0.5, h * 1.015, w * 0.09, h * 0.977)
    ctx.quadraticCurveTo(w * 0.03, h * 0.97, w * 0.025, h * 0.9)
    ctx.quadraticCurveTo(-w * 0.015, h * 0.5, w * 0.018, h * 0.12)
    ctx.quadraticCurveTo(w * 0.023, h * 0.04, w * 0.09, h * 0.027)
    ctx.clip()
    const glow = ctx.createRadialGradient(w * 0.48, h * 0.42, 2, w / 2, h / 2, 0.625 * w)
    glow.addColorStop(0, '#284d39')
    glow.addColorStop(1, '#0d1d17')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, w, h)
    ctx.font = 'bold 24px monospace'
    ctx.shadowColor = '#54d586'
    ctx.shadowBlur = 5
    ctx.fillStyle = '#a6f7a8'
    const lines = [
      '           APPLE ][',
      'C6  =  C3+C4+C5',
      '',
      '       A          B       C',
      '1  SUPPLIES     QTY    COST',
      '2  -------------------------',
      '3  PAPER         10      20',
      '4  RIBBONS        4      16',
      '5  DISKS          6      30',
      '6  TOTAL                 66'
    ]
    lines.forEach((text, i) => ctx.fillText(text, 37, 54 + 32 * i))
    ctx.shadowBlur = 0
    ctx.fillStyle = 'rgba(0,0,0,0.16)'
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1)
    ctx.fillStyle = 'rgba(220,255,247,0.07)'
    ctx.beginPath()
    ctx.ellipse(w * 0.77, h * 0.17, w * 0.146, h * 0.04, 0.11, 0, tau)
    ctx.fill()
  })
  for (const y of [0.328, 0.373]) dial(home, 0.168, y, 0.099, 0.011, 0.31)
  for (let n = 0; n < 15; n++) box(home, inset, 0, 0.44, -0.203 + n * 0.013, 0.27, 0.002, 0.005)
  label(home, 'APPLE ][', coffee, 0.08, 0.151, 0.099, 0.089, 0.02)

  // Dual Disk II drives with contrasting door tabs and a ribbon cable.
  for (const y of [0.001, 0.087]) {
    const drive = group(root, 0.255, y, -0.013)
    box(drive, '#55473b', 0, 0.006, 0, 0.159, 0.012, 0.186)
    box(drive, shell, 0, 0.045, 0, 0.18, 0.079, 0.219, 0.006)
    box(drive, '#44342d', 0, 0.045, 0.11, 0.178, 0.076, 0.008, 0.003)
    box(drive, black, 0, 0.054, 0.115, 0.147, 0.008, 0.005)
    box(drive, '#675247', 0, 0.057, 0.121, 0.051, 0.023, 0.014, 0.003)
    lamp(drive, '#ff6747', -0.067, 0.029, 0.117, 0.003)
    label(drive, 'disk ][', ivory, 0.049, 0.023, 0.115, 0.042, 0.012)
  }
  wire(root, '#8f7c66', 0.005, [
    [0.237, 0.128, -0.125],
    [0.175, 0.103, -0.204],
    [0.119, 0.057, -0.155]
  ])
}

function vax(root: Group) {
  const pearl = '#e2e0d5'
  const plum = '#432e49'
  box(root, black, 0, 0.058, 0, 1.436, 0.116, 0.744)
  box(root, '#908f86', 0, 0.886, -0.023, 1.545, 1.614, 0.836, 0.009)
  box(root, black, 0, 0.893, 0.39, 1.494, 1.618, 0.04)
  for (const side of [-1, 1]) {
    const x = side * 0.366
    box(root, pearl, x, 0.841, 0.424, 0.722, 1.468, 0.048, 0.005)
    box(root, ivory, side * 0.764, 0.893, 0, 0.047, 1.668, 0.923, 0.004)
    box(root, '#bebdaf', x, 1.695, -0.019, 0.726, 0.015, 0.85)
    for (const y of [0.756, 1.468]) {
      box(root, '#827e72', x, y, 0.449, 0.593, 0.146, 0.009)
      box(root, graphite, x, y, 0.454, 0.579, 0.14, 0.006)
      for (let j = 0; j < 12; j++) {
        const dy = (j - 5.5) * 0.0113
        box(root, '#b8b8a9', x, y + dy, 0.459, 0.578, 0.005, 0.011).rotation.x = 0.32
      }
      for (const dx of [-0.15, 0, 0.15]) box(root, '#868477', x + dx, y, 0.466, 0.005, 0.14, 0.005)
    }
    for (const y of [0.283, 1.27]) box(root, '#a7a69c', side * 0.704, y, 0.45, 0.014, 0.079, 0.014)
  }
  dial(root, -0.047, 1.018, 0.455, 0.015, 1.32)
  box(root, graphite, 0, 1.631, 0.438, 1.48, 0.106, 0.038)
  box(root, plum, 0, 1.667, 0.458, 1.477, 0.02, 0.004)
  box(root, '#ab3428', 0, 1.679, 0.46, 1.477, 0.006, 0.004)
  graphic(root, -0.408, 1.616, 0.459, 0.59, 0.058, (ctx, w, h) => {
    ctx.fillStyle = graphite
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = ivory
    ctx.font = 'bold 32px monospace'
    ctx.fillText('digital', 7, h * 0.72)
    ctx.font = 'bold 34px sans-serif'
    ctx.fillText('VAX  11/780', 182, h * 0.74)
  })
  label(root, 'POWER       RUN       FAULT', chrome, 0.413, 1.603, 0.459, 0.23, 0.017)
  for (const x of [0.329, 0.413]) lamp(root, x < 0.4 ? green : amber, x, 1.633, 0.46, 0.009)
  cyl(root, darkRed, 0.493, 1.633, 0.462, 0.008, 0.007, 'z', 12)
  switches(root, 0.618, 1.618, 0.462, 0.039, [red, steel, ivory])
}

const exhibits: Record<string, (root: Group) => void> = { cpu, tape, reader, printer, cray, altair, apple, vax }

export function early(id: string, root: Group): void {
  exhibits[id]?.(root)
}
