#!/usr/bin/env node
/**
 * Repairs how Aria looks: makes humgen-aria-03.vrm out of humgen-aria-02.vrm, which is in the history.
 *
 *   git show ee4d640:assets/avatars/humgen-aria-02.vrm > in.vrm
 *   node scripts/avatars/aria.mjs in.vrm assets/avatars/humgen-aria-03.vrm
 *
 * Several things were lost on her way out of Blender, and each shows from near:
 *
 * - The picture of her hair has its alpha turned round, so skin was solid and hair was a hole. Hair, brows and lashes
 *   were cut out at half opacity, and hung nine millimetres too far forward.
 * - Lashes, brows, eyeballs and lower teeth stood still while the skin around them moved.
 * - Each mouth shape was several shapes on top of each other, and a smile had none, so it became a snarl.
 * - At the neck the dress lay under the skin, and bent with other bones than the skin does.
 * - The shoes wore the mask that says which part is sole, upper or lace.
 * - The studio mirrored itself where no light arrives: between the lips, along the lids, in the nostrils.
 *
 * The skeleton, its bind pose and the shapes of the face stay as they are. Every picture is one of hers, recoloured,
 * or drawn here with ImageMagick (`magick`).
 */
import {
  at,
  clamp,
  cross,
  dot,
  each,
  length,
  limits,
  minus,
  openModel,
  plus,
  pointsOf,
  turnLike,
  unit
} from './model.mjs'
import { above, beside, blend, isRim, sharesOf, surface, weld } from './surface.mjs'

const [from, to] = process.argv.slice(2)
if (!to)
  throw new Error('Say where she is and where she goes: node scripts/avatars/aria.mjs <in.vrm> <out.vrm>')
const { gltf, read, store, storePoints, storeMoves, repaint, draw, save } = openModel(from)
const { materials, meshes, nodes } = gltf

const degrees = Math.PI / 180
const mean = (points) => points.reduce((sum, point) => plus(sum, point, 1 / points.length), [0, 0, 0])

/** One of the things she is made of: its node, its mesh, and the first part of that. */
const piece = (name) => {
  const node = nodes.findIndex((one) => one.name === name)
  const mesh = meshes[nodes[node].mesh]
  return { node, mesh, primitive: mesh.primitives[0] }
}
const body = piece('HG_Body')
const cap = piece('Haircards')
const brows = piece('HG_Haircap_Brows')
const lashes = piece('HG_Haircap_Eyelashes')
const eyes = piece('HG_Eyes')
const teeth = piece('HG_TeethLower')
const dress = piece('HG_Dress.001')
const shoes = piece('HG_Suede_Dress_Shoe_Female.001')

const surfaceOf = ({ attributes }) => surface(read(attributes.POSITION), read(attributes.NORMAL))
let skin = surfaceOf(body.primitive)
const corners = read(body.primitive.indices)
const shapeNames = body.mesh.extras.targetNames
const shapes = body.primitive.targets.map(({ POSITION }) => read(POSITION))

// ---------------------------------------------------------------- hair
for (const { node } of [cap, brows, lashes]) {
  const { translation, rotation, scale } = nodes[eyes.node]
  Object.assign(nodes[node], { translation, rotation, scale })
}
const [scalp, strands] = cap.mesh.primitives
/** Lifts a piece to a height over the skin, and lets it face the way the skin does. */
const lay = ({ attributes }, heightOf) => {
  const points = read(attributes.POSITION)
  const outs = new Float32Array(points.length)
  const laid = pointsOf(points, (point, v) => {
    const { out, height } = above(point, skin)
    outs.set(out, v * 3)
    return plus(point, out, heightOf(height) - height)
  })
  attributes.POSITION = storePoints(laid)
  attributes.NORMAL = store(outs, 'VEC3')
  return laid
}
/** The scalp's hair and the brows are drawn, so they lie on the skin. The strands were cut for another head. */
lay(scalp, () => 0.0012)
const browsAt = lay(brows.primitive, () => 0.0008)
lay(strands, (height) => Math.max(0.002, height))
/** The soft edge of the scalp is in the second set of colours, which nothing reads. It belongs in the first's alpha. */
const soft = read(scalp.attributes.COLOR_1)
for (const { attributes } of meshes.flatMap(({ primitives }) => primitives)) {
  for (const set of ['COLOR_0', 'COLOR_1', 'COLOR_2']) delete attributes[set]
}
/** Both fade out toward the edge of their mesh, or a hair that crosses it ends in a cut. */
for (const [{ attributes, indices }, strengthOf] of [
  [scalp, (v) => soft[v * 4] / 257],
  [brows.primitive, () => 255]
]) {
  const points = read(attributes.POSITION)
  const colours = new Uint8Array((points.length / 3) * 4).fill(255)
  for (const place of weld(points, read(indices))) {
    for (const v of place.vertices) colours[v * 4 + 3] = isRim(place) ? 0 : strengthOf(v)
  }
  attributes.COLOR_0 = store(colours, 'VEC4', { normalized: true })
}

/**
 * The brows were eight pixels high in the picture of the hair. This one shows them alone, from the front, and holds
 * this part of the face: metres from its middle, and from the floor.
 */
const BROW = { x: 0.008, y: 1.692, wide: 0.052, tall: 0.026, pixels: 512 }
/** Along the middle of a brow, from the nose outward, in millimetres to the side of the face and over 1.7 m. */
const ARCH = [
  [14, 0.8],
  [21, 4.2],
  [30, 7.4],
  [39, 9.2],
  [47, 8.8],
  [53, 5.6],
  [56, 1.8]
]
const HAIRS = 280
const drawBrow = () => {
  let seed = 7
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const scale = BROW.pixels / BROW.wide
  const pixel = ([x, y]) => [(x / 1000 - BROW.x) * scale, (BROW.y + BROW.tall - 1.7 - y / 1000) * scale]
  const hairs = each(HAIRS).map((i) => {
    const along = ((i + chance()) / HAIRS) ** 0.85
    const step = Math.min(ARCH.length - 2, Math.floor(along * (ARCH.length - 1)))
    const [[ax, ay], [bx, by]] = [ARCH[step], ARCH[step + 1]]
    const share = along * (ARCH.length - 1) - step
    const slope = Math.atan2(by - ay, bx - ax)
    const lean = slope + (50 * (1 - along) ** 1.5 + 8) * degrees
    const aside = (chance() * 2 - 1) * 2.4 * (1 - along) ** 0.5
    const [x, y] = [
      ax + (bx - ax) * share - Math.sin(slope) * aside,
      ay + (by - ay) * share + Math.cos(slope) * aside
    ]
    const half = (6.5 - 2 * along) / 2
    const root = [x - Math.cos(lean) * half, y - Math.sin(lean) * half]
    const tip = [x + Math.cos(slope) * half, y + Math.sin((lean + slope) / 2) * half]
    return `path 'M ${pixel(root)} Q ${pixel([x, y])} ${pixel(tip)}'`
  })
  const size = `${BROW.pixels}x${Math.round((BROW.pixels * BROW.tall) / BROW.wide)}`
  const pen = ['-fill', 'none', '-stroke', 'rgba(16,11,7,0.6)', '-strokewidth', '1.8']
  const shadow = ['(', '+clone', '-blur', '0x7', ')', '-compose', 'DstOver', '-composite']
  return draw('Brow', '-size', size, 'xc:rgba(16,11,7,0)', ...pen, '-draw', hairs.join(' '), ...shadow)
}
/** Two hairs that cross, from the root at the top to the tip, for each strip of lashes. */
const drawLash = () => {
  const hairs = `path 'M 2,0 Q 34,50 40,128 Q 24,56 26,0 Z' path 'M 40,0 Q 36,44 22,108 Q 48,46 62,0 Z'`
  return draw('Lash', '-size', '64x128', 'xc:rgba(16,11,7,0)', '-fill', 'rgb(16,11,7)', '-draw', hairs)
}
const browUv = new Float32Array((browsAt.length / 3) * 2)
for (const v of each(browsAt.length / 3)) {
  const [x, y] = at(browsAt, v)
  browUv.set([(Math.abs(x) - BROW.x) / BROW.wide, (BROW.y + BROW.tall - y) / BROW.tall], v * 2)
}
brows.primitive.attributes.TEXCOORD_0 = store(browUv, 'VEC2')

// ---------------------------------------------------------------- what moves with the face
/** For each shape of the face, the shapes of other pieces that go with it. */
const withShape = new Map()
const addShape = ({ node, mesh, primitive }, name, moves, shares) => {
  const index = (primitive.targets ??= []).push({ POSITION: storeMoves(moves) }) - 1
  const names = ((mesh.extras ??= {}).targetNames ??= [])
  names.push(name)
  for (const [shape, weight] of shares) {
    withShape.set(shape, [...(withShape.get(shape) ?? []), { node, index, weight }])
  }
}
const drop = ({ mesh }) => {
  delete mesh.extras
  delete mesh.weights
  for (const primitive of mesh.primitives) delete primitive.targets
}
/** Gives a piece a shape of its own for every shape that moves the skin under it by half a millimetre. */
const follow = (target, movedBy) => {
  shapes.forEach((shape, i) => {
    const moves = Float32Array.from(movedBy(shape))
    if (moves.some((value) => Math.abs(value) > 0.0005)) addShape(target, shapeNames[i], moves, [[i, 1]])
  })
}

const underBrows = each(browsAt.length / 3).map((v) => beside(at(browsAt, v), skin))
follow(brows, (shape) => underBrows.flatMap((near) => blend(near, shape)))

/** The outer eyeballs are clear and only cost a drawing, so the inner ones go on alone. */
eyes.mesh.primitives.shift()
eyes.primitive = eyes.mesh.primitives[0]
drop(eyes)
const eyesAt = read(eyes.primitive.attributes.POSITION)
const middleOf = (side) => {
  const { min, max } = limits(eyesAt.filter((_, i) => eyesAt[i - (i % 3)] * side > 0))
  return min.map((low, axis) => (low + max[axis]) / 2)
}
const middles = [middleOf(-1), middleOf(1)]
const eyeNear = ([x]) => middles[x < 0 ? 0 : 1]
const spokeOf = (point) => minus(point, eyeNear(point))
/** The iris is a bowl, and its edge caught the light as a ring. The clear eye over it is round. */
const eyesOut = pointsOf(eyesAt, (point) => unit(spokeOf(point)))
eyes.primitive.attributes.NORMAL = store(eyesOut, 'VEC3')

const BALL = limits(eyesAt).max[1] - middles[1][1]
const lids = each(corners.length / 3)
  .map((i) => [...corners.subarray(i * 3, i * 3 + 3)].map((v) => at(skin.points, v)))
  .filter((three) => three.some((point) => point[2] > middles[1][2] && length(spokeOf(point)) < BALL + 0.012))
/** How far forward the lids reach at a place in front of the face, or nothing where they are open. */
const lidOver = (x, y) => {
  const [aside, up] = spokeOf([x, y, 0])
  const ball = middles[1][2] + Math.sqrt(Math.max(0, BALL ** 2 - aside ** 2 - up ** 2))
  const reach = lids.map((three) => {
    const shares = sharesOf(three, x, y)
    return Math.min(...shares) >= 0 ? three.reduce((sum, point, k) => sum + point[2] * shares[k], 0) : 0
  })
  const front = Math.max(...reach)
  return front > ball ? front : undefined
}
const STEP = 0.00025
/** The edge of the upper or the lower lid at a distance to the side, or nothing past the corner of the eye. */
const lidEdge = ([x], up) => {
  const heights = each(80).map((i) => eyeNear([x])[1] + (up ? 40 - i : i - 40) * STEP)
  const edge = heights.findIndex((y) => lidOver(x, y) === undefined) - 2
  return edge > 0 && [x, heights[edge], lidOver(x, heights[edge])]
}

/**
 * A lash is a strip of ten vertices, two for each step from its root to its tip. They were made for a face with other
 * lids, so each moves to the edge of hers, and from then on turns about the eyeball with it.
 */
const LASH = 10
const lashUv = read(lashes.primitive.attributes.TEXCOORD_0)
const lashesAt = read(lashes.primitive.attributes.POSITION)
const strips = each(lashesAt.length / 3 / LASH).flatMap((strip) => {
  const vertices = each(LASH).map((i) => strip * LASH + i)
  const [across, along] = [0, 1].map((axis) => {
    const values = vertices.map((v) => lashUv[v * 2 + axis])
    const [low, high] = [Math.min(...values), Math.max(...values)]
    return values.map((value) => (value - low) / (high - low))
  })
  // The picture repeats, so a tip ends short of its lower edge, where the next root begins.
  vertices.forEach((v, i) => lashUv.set([across[i], 0.02 + along[i] * 0.94], v * 2))
  const [root, tip] = [0, 1].map((end) => at(lashesAt, vertices[along.indexOf(end)]))
  const edge = lidEdge(root, tip[1] > root[1])
  if (!edge) return []
  for (const v of vertices) lashesAt.set(plus(at(lashesAt, v), minus(edge, root)), v * 3)
  return { vertices, spoke: spokeOf(edge), lid: beside(edge, skin, 2) }
})
const kept = new Set(strips.flatMap(({ vertices }) => vertices))
Object.assign(lashes.primitive.attributes, {
  POSITION: storePoints(lashesAt),
  TEXCOORD_0: store(lashUv, 'VEC2')
})
lashes.primitive.indices = store(
  read(lashes.primitive.indices).filter((v) => kept.has(v)),
  'SCALAR'
)
follow(lashes, (shape) => {
  const moves = new Float32Array(lashesAt.length)
  for (const { vertices, spoke, lid } of strips) {
    const now = plus(spoke, blend(lid, shape))
    const slid = minus(now, turnLike(spoke, now, spoke))
    for (const v of vertices) {
      const point = spokeOf(at(lashesAt, v))
      moves.set(minus(plus(turnLike(spoke, now, point), slid), point), v * 3)
    }
  }
  return moves
})

/** The eyeballs turn this far, in degrees, when she looks all the way to a side, up or down. */
const GAZE = { side: 25, up: 20 }
const { expressions, lookAt } = gltf.extensions.VRMC_vrm
for (const [name, side, up] of [
  ['lookLeft', GAZE.side, 0],
  ['lookRight', -GAZE.side, 0],
  ['lookUp', 0, GAZE.up],
  ['lookDown', 0, -GAZE.up]
]) {
  const ahead = [Math.sin(side * degrees), Math.sin(up * degrees), Math.cos((side + up) * degrees)]
  const moves = pointsOf(eyesAt, (point) => minus(turnLike([0, 0, 1], ahead, spokeOf(point)), spokeOf(point)))
  addShape(eyes, name, moves, [])
  const bind = { node: eyes.node, index: eyes.primitive.targets.length - 1, weight: 1 }
  expressions.preset[name].morphTargetBinds.push(bind)
}
/** Where the bone of her head is. */
const HEAD = [0, 1.62168, -0.00327]
const upTo = (inputMaxValue) => ({ inputMaxValue, outputScale: 1 })
Object.assign(lookAt, {
  offsetFromHeadBone: minus([0, middles[1][1], middles[1][2]], HEAD),
  rangeMapHorizontalInner: upTo(GAZE.side),
  rangeMapHorizontalOuter: upTo(GAZE.side),
  rangeMapVerticalDown: upTo(GAZE.up),
  rangeMapVerticalUp: upTo(GAZE.up)
})

/** The jaw turns about this place, before the ears. */
const HINGE = [0, 1.655, 0]
const chin = each(skin.points.length / 3).filter((v) => {
  const [x, y, z] = at(skin.points, v)
  return Math.abs(x) < 0.03 && y > 1.565 && y < 1.6 && z > 0.05
})
/** How far a shape opens the jaw, in radians, going by the chin. */
const openingOf = (shape) => {
  const ways = chin.map((v) => cross([1, 0, 0], minus(at(skin.points, v), HINGE)))
  const along = chin.reduce((sum, v, i) => sum + dot(at(shape, v), ways[i]), 0)
  return along / ways.reduce((sum, way) => sum + dot(way, way), 0)
}
const openings = shapes.map(openingOf)
const widest = Math.max(...openings)
const open = pointsOf(read(teeth.primitive.attributes.POSITION), (point) => {
  const spoke = minus(point, HINGE)
  return minus(turnLike([0, 0, 1], [0, -Math.sin(widest), Math.cos(widest)], spoke), spoke)
})
const shares = openings.map((angle, i) => [i, angle / widest]).filter(([, share]) => share > 0.05)
drop(teeth)
addShape(teeth, 'jawOpen', open, shares)

/** Little light reaches the back of a mouth, and nothing else tells the renderer so. */
const lightAt = ([, , z]) => clamp((z - 0.03) / 0.055, 0.04) ** 1.2
for (const { attributes } of [teeth.primitive, piece('HG_TeethUpper').primitive]) {
  const colours = pointsOf(read(attributes.POSITION), (point) => Array(3).fill(lightAt(point)))
  attributes.COLOR_0 = store(colours, 'VEC3')
}
/** The skin lines the mouth. There it faces the middle, and beside the front teeth it is in the shade of the lips. */
const MIDDLE = [0, 1.617, 0.06]
const lining = new Uint8Array((skin.points.length / 3) * 4).fill(255)
for (const v of each(skin.points.length / 3)) {
  const point = at(skin.points, v)
  const inward = clamp(2 * dot(at(skin.out, v), unit(minus(MIDDLE, point))))
  if (length(minus(MIDDLE, point)) > 0.06 || !inward) continue
  lining.fill(255 * (1 - inward * (1 - 0.35 * lightAt(point))), v * 4, v * 4 + 3)
}
body.primitive.attributes.COLOR_0 = store(lining, 'VEC4', { normalized: true })

// ---------------------------------------------------------------- expressions
/** What the app looks for by these names. Each is one shape of the face, and everything that goes with it. */
const PRESETS = { aa: 'viseme_aa', ih: 'viseme_I', ou: 'viseme_U', ee: 'viseme_E', oh: 'viseme_O' }
const FACE = [
  ...['jawOpen', 'jawLeft', 'jawRight', 'mouthRight', 'mouthSmileLeft', 'mouthSmileRight', 'mouthPressRight'],
  ...['mouthLowerDownLeft', 'mouthLowerDownRight', 'cheekPuff']
]
const showing = (shape) => ({
  isBinary: false,
  morphTargetBinds: [{ node: body.node, index: shapeNames.indexOf(shape), weight: 1 }],
  overrideBlink: 'none',
  overrideLookAt: 'none',
  overrideMouth: 'none'
})
for (const [name, shape] of Object.entries(PRESETS)) expressions.preset[name] = showing(shape)
for (const name of FACE) expressions.custom[name] = showing(name)
for (const { morphTargetBinds = [] } of [expressions.preset, expressions.custom].flatMap(Object.values)) {
  const along = new Map()
  for (const { index, weight } of morphTargetBinds.filter(({ node }) => node === body.node)) {
    for (const other of withShape.get(index) ?? []) {
      const key = `${other.node} ${other.index}`
      along.set(key, { ...other, weight: Math.min(1, (along.get(key)?.weight ?? 0) + weight * other.weight) })
    }
  }
  morphTargetBinds.push(...along.values())
}

// ---------------------------------------------------------------- dress and shoes
/** Both were made for another figure, and carry the change to hers as a shape that is always on. */
for (const { mesh, primitive } of [dress, shoes]) {
  const { attributes, targets } = primitive
  const { points, out } = surfaceOf(primitive)
  const fit = surfaceOf({ attributes: targets[0] })
  attributes.POSITION = storePoints(pointsOf(points, (point, v) => plus(point, at(fit.points, v))))
  attributes.NORMAL = store(
    pointsOf(out, (way, v) => unit(plus(way, at(fit.out, v)))),
    'VEC3'
  )
  drop({ mesh })
}

const isNeckRim = (place) => isRim(place) && place.point[1] > 1.45 && Math.abs(place.point[0]) < 0.13
const nearest = (places, point) =>
  places.reduce(
    (best, place) => {
      const far = length(minus(place.point, point))
      return far < best.far ? { place, far } : best
    },
    { far: Infinity }
  )

/** At the neckline the cloth lies `CLEAR` metres off the skin and bends with it, and by `OWN` it is its own again. */
const CLEAR = 0.004
const UNDER = 0.03
const OWN = 0.09
const cloth = read(dress.primitive.attributes.POSITION)
const clothPlaces = weld(cloth, read(dress.primitive.indices))
const neckline = clothPlaces.filter(isNeckRim)
const skinPlaces = weld(skin.points, corners)

/** In front the skin ended six millimetres under the cloth, and one could look in over the edge. */
const lengthened = skinPlaces.filter(isNeckRim).map((place) => {
  const inner = [...place.next.keys()].filter((other) => !isNeckRim(other)).map(({ point }) => point)
  const short = Math.max(0, UNDER - nearest(neckline, place.point).far)
  return [place, inner.length ? plus(place.point, unit(minus(place.point, mean(inner))), short) : place.point]
})
const move = ([place, point]) => {
  place.point = point
  for (const v of place.vertices) skin.points.set(point, v * 3)
}
lengthened.forEach(move)
skin = surface(skin.points, skin.out)

const collar = clothPlaces
  .map((place) => ({ place, far: nearest(neckline, place.point).far }))
  .filter(({ far }) => far < OWN)
  .map((part) => ({ ...part, ...above(part.place.point, skin) }))
const lifts = new Map(
  collar.map(({ place, far, height }) => {
    const most = CLEAR + Math.max(0, far - 0.01) * 0.6
    return [place, far < UNDER ? clamp(height, CLEAR, most) - height : 0]
  })
)
for (const _ of each(12)) {
  const smooth = collar.map(({ place, far }) => {
    if (far < UNDER) return lifts.get(place)
    const around = [...place.next.keys()].map((other) => lifts.get(other) ?? 0)
    return around.reduce((sum, lift) => sum + lift, 0) / around.length
  })
  collar.forEach(({ place }, i) => lifts.set(place, smooth[i]))
}

const bonesOf = ({ JOINTS_0, WEIGHTS_0 }) => ({ joints: read(JOINTS_0), weights: read(WEIGHTS_0) })
const clothBones = bonesOf(dress.primitive.attributes)
const skinBones = bonesOf(body.primitive.attributes)
for (const { place, near, out, far } of collar) {
  const own = clamp((far - UNDER) / (OWN - UNDER))
  for (const v of place.vertices) {
    cloth.set(plus(place.point, out, lifts.get(place)), v * 3)
    const pull = new Map()
    const add = ({ joints, weights }, from, share) => {
      for (const i of each(4).map((k) => from * 4 + k)) {
        pull.set(joints[i], (pull.get(joints[i]) ?? 0) + weights[i] * share)
      }
    }
    add(clothBones, v, own)
    for (const other of near) add(skinBones, other.v, other.share * (1 - own))
    const most = [...pull].sort((a, b) => b[1] - a[1]).slice(0, 4)
    const sum = most.reduce((total, [, weight]) => total + weight, 0)
    clothBones.joints.set(
      each(4).map((k) => most[k]?.[0] ?? 0),
      v * 4
    )
    clothBones.weights.set(
      each(4).map((k) => (most[k]?.[1] ?? 0) / sum),
      v * 4
    )
  }
}
Object.assign(dress.primitive.attributes, {
  POSITION: storePoints(cloth),
  JOINTS_0: store(clothBones.joints, 'VEC4'),
  WEIGHTS_0: store(clothBones.weights, 'VEC4')
})

/** Under the cloth the skin dips, so that no movement brings it out. */
const dipped = skinPlaces.flatMap((place) => {
  const { far } = nearest(neckline, place.point)
  if (far > 0.07 || neckline.includes(nearest(clothPlaces, place.point).place)) return []
  return [[place, plus(place.point, above(place.point, skin).out, -Math.min(0.012, far * 0.4))]]
})
dipped.forEach(move)
body.primitive.attributes.POSITION = storePoints(skin.points)

// ---------------------------------------------------------------- pictures and materials
/**
 * How much light from around arrives at each vertex of the skin: less where a step outward comes no farther from the
 * skin or from an eye, as between the lips, and little inside the mouth.
 */
const STEPS = [0.002, 0.005, 0.01, 0.02]
const flesh = surface(Float32Array.of(...skin.points, ...eyesAt), Float32Array.of(...skin.out, ...eyesOut))
const light = each(skin.points.length / 3).map((v) => {
  const [point, out] = [at(skin.points, v), at(skin.out, v)]
  const reached = STEPS.map((far) => clamp(above(plus(point, out, far), flesh).height / far))
  return ((reached.reduce((sum, share) => sum + share, 0) / STEPS.length) ** 2 * lining[v * 4]) / 255
})
/** The vertices' values as a square picture on the skin's map, blended between them. */
const spread = (values, size) => {
  const painted = new Uint8Array(size * size).fill(255)
  const map = read(body.primitive.attributes.TEXCOORD_0)
  for (let i = 0; i < corners.length; i += 3) {
    const three = [...corners.subarray(i, i + 3)]
    const places = three.map((v) => [map[v * 2] * size - 0.5, map[v * 2 + 1] * size - 0.5])
    const [xs, ys] = [0, 1].map((axis) => places.map((place) => place[axis]))
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys) + 1; y++) {
      for (let x = Math.floor(Math.min(...xs)); x <= Math.max(...xs) + 1; x++) {
        const shares = sharesOf(places, x, y)
        if (!(Math.min(...shares) >= -0.2)) continue
        const value = shares.reduce((sum, share, k) => sum + share * values[three[k]], 0)
        painted[(y & (size - 1)) * size + (x & (size - 1))] = 255 * clamp(value)
      }
    }
  }
  return painted
}
const lit = spread(light, 1024)

const BLACK = [13, 9, 5]
const rougher = (least) => (pixel) => [255, least + (pixel[1] * (255 - least)) / 255, 0, 255]
repaint('haircap_full_flat_v2.png_hairbake', ([, , , alpha]) => [
  ...BLACK,
  Math.min(255, (255 - alpha) / 0.6)
])
/** Red is the light that arrives, green how rough it is: lids and lips were as smooth as glass. */
repaint('female_skin_rough_spec_cavity_4k', (pixel, i) => [lit[i], ...rougher(102)(pixel).slice(1)])
/** Her iris was half as bright as the white, and from a few steps away the two were one pale eye. */
repaint('.HG_Eye_Color.png', ([red, green, blue], i) => {
  const far = Math.hypot((i % 1024) - 512, (i >> 10) - 512)
  const share = 0.65 + 0.35 * clamp((far - 104) / 16)
  return [red * share, green * share, blue * share, 255]
})
repaint('TeethTongueSet_ROUGH_2K', rougher(89))
repaint('.HG_Suede_Dress_Shoe_Roughness', rougher(191))
/** The mask is red for the laces, green for the soles, blue for the uppers. */
const LEATHER = [
  [77, 51, 36],
  [41, 28, 20],
  [128, 84, 56]
]
repaint('.HG_Suede_Dress_Shoe_Mask', (pixel) => [
  ...each(3).map((k) =>
    Math.min(
      255,
      LEATHER.reduce((sum, colour, part) => sum + (colour[k] * pixel[part]) / 255, 0)
    )
  ),
  255
])

gltf.samplers = [gltf.samplers[0]]
for (const texture of gltf.textures) texture.sampler = 0
const HAIR = {
  index: gltf.textures.findIndex(
    ({ source }) => gltf.images[source].name === 'haircap_full_flat_v2.png_hairbake'
  )
}
const named = (name) => materials.find((material) => material.name === name)
/** Real materials instead of drawn ones, which had one flat colour in any light. */
const make = (name, pbr, more) => {
  const { baseColorTexture } = named(name).pbrMetallicRoughness
  const plain = { index: baseColorTexture.index }
  materials[materials.indexOf(named(name))] = {
    name,
    ...more,
    pbrMetallicRoughness: { baseColorTexture: plain, metallicFactor: 0, ...pbr }
  }
}
const gloss = (specularFactor) => ({ extensions: { KHR_materials_specular: { specularFactor } } })
const hair = { ...gloss(0.07), alphaMode: 'BLEND', doubleSided: true }
const drawn = { baseColorTexture: HAIR, roughnessFactor: 0.75 }
make('HG_Haircap_Alpha', drawn, { ...hair, doubleSided: false })
make('HG_Haircards', { roughnessFactor: 0.75 }, { ...hair, ...gloss(0.04) })
make('HG_Haircap', { ...drawn, baseColorTexture: { index: drawBrow() } }, { ...hair, doubleSided: false })
make('HG_Haircap.001', { ...drawn, baseColorTexture: { index: drawLash() } }, hair)
make('.HG_Eyes_Inner', { baseColorFactor: [0.45, 0.45, 0.45, 1], roughnessFactor: 0.15 }, gloss(0.5))
Object.assign(named('.HG_Teeth'), gloss(0.12))
delete named('.HG_Suede_Dress_Shoe.002').extensions
/** The red of its roughness picture is the light that arrives. */
Object.assign(named('.Human'), gloss(0.6), {
  occlusionTexture: { index: named('.Human').pbrMetallicRoughness.metallicRoughnessTexture.index }
})
/** Any whiter and the folds are lost in the light. */
named('.HG_Dress_1').pbrMetallicRoughness.baseColorFactor = [0.75, 0.75, 0.75, 1]

save(to)
