#!/usr/bin/env node
/**
 * Give a Ready Player Me avatar a smoother mesh. This is the second of two steps:
 *
 *   git show 016aea5:assets/avatars/<name>.glb > <name>.glb
 *   node scripts/rpm-materials.mjs <name>.glb <name>.pictures.glb
 *   node scripts/rpm-hd.mjs <name>.pictures.glb assets/avatars/<name>.hd.glb [<avatar with 72 face shapes>.glb]
 *
 * The Avatar Creator exports about 15,000 triangles, and in the app one sees the corners: on the jaw, the ears, the hair,
 * the shoulders and the fingers. An edge whose middle is more than 0.3 mm off the curve that the normals at both ends
 * describe gets a new point on that curve, and so does an edge across a joint, for its folds (`refine` in avatar-mesh.mjs).
 * The points that were there keep their places, normals and face shapes.
 *
 * - The skeleton keeps its joints and gets eight more, two along each upper arm and each forearm. The avatars had one
 *   joint at each end, so an arm that rolled about its own line was wrung at the shoulder and at the wrist. The app turns
 *   the new joints (armTwist.ts) and so spreads the roll. Anything that does not know them leaves them as they are, and
 *   then the arm moves as it did before.
 * - Brit, LiamCES and LiamCES2 were exported with two face shapes, mouthOpen and mouthSmile. Their heads have the same
 *   points in the same order as the other avatars', so they take the 72 shapes of one of those (Ash, after the first step).
 * - rpm-mixamo-t-posed.glb was one mesh with one material; the first step has split it into the parts it is made of. Its
 *   animation is left out here: the app plays none that comes with an avatar.
 *
 * Pictures and materials are copied as they are.
 */
import {
  F32, GlbWriter, I16, U8, add, at, cross, dot, namePlaces, readGlb, refine, scale, shareAlong, sortVertices, split, unit
} from './avatar-mesh.mjs'

const [inPath, outPath, donorPath] = process.argv.slice(2)
if (!outPath) {
  console.error('usage: node scripts/rpm-hd.mjs <avatar.glb> <avatar.hd.glb> [<avatar with 72 face shapes.glb>]')
  process.exit(1)
}

const source = readGlb(inPath)
const donor = donorPath && readGlb(donorPath)
const { json } = source
const out = new GlbWriter()

// ---- Parts ---------------------------------------------------------------------------------------------------------

/** Every mesh of the file, with the names of its face shapes. A Ready Player Me mesh is one primitive. */
const parts = json.meshes.map(({ name, primitives, extras }, index) => ({
  name,
  shapes: extras?.targetNames ?? [],
  material: primitives[0].material,
  ...source.readMesh(primitives[0], index)
}))

// ---- Face shapes ---------------------------------------------------------------------------------------------------

/** The shapes of the same mesh in another avatar: every Ready Player Me head has the same vertices in the same order. */
function takeShapes(part) {
  const mesh = donor.json.meshes.find(({ name }) => name === part.name)
  if (!mesh) throw new Error(`${donorPath} has no ${part.name}`)
  const [{ indices, attributes, targets }] = mesh.primitives
  const same = (a, b) => a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) < 1e-4)
  if (!same(part.triangles, donor.readRaw(indices)) || !same(part.others.TEXCOORD_0, donor.read(attributes.TEXCOORD_0))) {
    throw new Error(`${part.name} is another mesh in ${donorPath}`)
  }
  part.shapes = mesh.extras.targetNames
  part.targets = targets.map(({ POSITION }) => ({ position: donor.read(POSITION) }))
}

/** One normal for each place, from the triangles around it, weighted by their angle there. */
function normalsOf({ triangles, place }, position) {
  const sums = new Map()
  for (let i = 0; i < triangles.length; i += 3) {
    const corners = [...triangles.subarray(i, i + 3)]
    const points = corners.map((vertex) => at(position, vertex))
    const facing = unit(cross(add(points[1], scale(points[0], -1)), add(points[2], scale(points[0], -1))))
    corners.forEach((vertex, k) => {
      const [to, from] = [1, 2].map((step) => unit(add(points[(k + step) % 3], scale(points[k], -1))))
      const angle = Math.acos(Math.min(Math.max(dot(to, from), -1), 1))
      sums.set(place[vertex], add(sums.get(place[vertex]) ?? [0, 0, 0], scale(facing, angle)))
    })
  }
  return new Map([...sums].map(([name, sum]) => [name, unit(sum)]))
}

/** The files say where a shape moves the skin, but not how that turns it: a lip that opens stayed lit as if it were shut. */
function addShapeNormals(part) {
  const rest = normalsOf(part, part.position)
  for (const target of part.targets) {
    const shaped = normalsOf(part, part.position.map((value, i) => value + target.position[i]))
    target.normal = part.place.flatMap((place, i) => {
      const change = add(shaped.get(place) ?? [0, 0, 0], scale(rest.get(place) ?? [0, 0, 0], -1))
      if (Math.hypot(...change) < 1e-3) return [0, 0, 0]
      const normal = at(part.normal, i)
      return add(unit(add(normal, change)), scale(normal, -1))
    })
  }
}

// ---- Mesh ----------------------------------------------------------------------------------------------------------

const jointNames = json.skins[0].joints.map((node) => json.nodes[node].name)
const strongestJoint = ({ joints, weights }, vertex) => {
  const four = [0, 1, 2, 3].map((k) => 4 * vertex + k)
  return jointNames[joints[four.reduce((best, k) => (weights[k] > weights[best] ? k : best))]]
}
/** Which edges may be split: not the eyes and teeth, which the lids and lips frame, and of the body, which clothes hide, the hands. */
const splits = (part, a, b) => {
  if (/Eye|Teeth/.test(part.name)) return false
  return part.name !== 'Wolf3D_Body' || [a, b].every((vertex) => /Hand/.test(strongestJoint(part, vertex)))
}

// ---- Twist joints --------------------------------------------------------------------------------------------------

const inverseBinds = [...source.readRaw(json.skins[0].inverseBindMatrices)]
const nodeOf = (name) => json.nodes.findIndex((node) => node.name === name)

/**
 * Spaces joints evenly along a bone, from its start to its `end`, and returns what shares the bone's weight among them.
 * `shares` has one number for each: the part it takes of the roll of `rollsWith`, or 0 for the bone's own joint.
 */
function addTwistJoints(bone, end, rollsWith, shares) {
  const joint = jointNames.indexOf(bone)
  const toBone = inverseBinds.slice(16 * joint, 16 * joint + 16)
  let count = 0
  const chain = shares.map((share) => {
    if (!share) return joint
    const node = json.nodes.push({ name: `${bone}Twist${++count}`, extras: { rollsWith, share } }) - 1
    json.nodes[nodeOf(bone)].children.push(node)
    inverseBinds.push(...toBone)
    return json.skins[0].joints.push(node) - 1
  })
  return shareAlong({ joint, chain, toBone, length: Math.hypot(...json.nodes[nodeOf(end)].translation) })
}

const limbs = ['Left', 'Right'].flatMap((side) => {
  const [arm, forearm, hand] = ['Arm', 'ForeArm', 'Hand'].map((name) => side + name)
  return [addTwistJoints(arm, forearm, arm, [-1, -0.5, 0]), addTwistJoints(forearm, hand, hand, [0, 0.5, 1])]
})

// ---- Writing -------------------------------------------------------------------------------------------------------

/** The mean of two tangents is shorter than a tangent. The fourth number is a side, 1 or -1. */
const wholeTangents = (values) =>
  Array.from({ length: values.length / 4 }, (_, i) => [...unit(values.slice(4 * i, 4 * i + 3)), Math.sign(values[4 * i + 3]) || 1]).flat()

namePlaces(parts)
for (const part of parts) {
  delete part.others.TEXCOORD_1 // no material uses it
  if (donor && part.shapes.length) takeShapes(part)
  if (part.targets.length && !part.targets[0].normal) addShapeNormals(part)
}
// All at once, so that a scalp stays under its hair and a wrist in its sleeve.
const finer = refine(parts, { splits, curve: 0.5, crease: 0.35, rim: 0.5, fold: 0.5 })

function writePart(part, index) {
  // Splits nothing any more: it shares out the weights of the arms, once, and rounds all weights.
  const { triangles, ...vertices } = split(part, undefined, {
    splits: () => false,
    reweigh: (total, point) => limbs.forEach((share) => share(total, point))
  })
  const { indices, count, sorted } = sortVertices(triangles)
  const { TEXCOORD_0, TANGENT } = vertices.others
  const primitive = {
    indices: out.addTriangles(indices, count),
    material: part.material,
    attributes: {
      POSITION: out.addFloats(sorted(vertices.position, 3), 'VEC3', 17, { bounds: true, mode: 'SharedComponent' }),
      NORMAL: out.addNormalized(sorted(vertices.normal, 3), 'VEC3', I16),
      TEXCOORD_0: out.addFloats(sorted(TEXCOORD_0, 2), 'VEC2', 14),
      ...(TANGENT && { TANGENT: out.addNormalized(sorted(wholeTangents(TANGENT), 4), 'VEC4', I16) }),
      JOINTS_0: out.addAttribute(sorted(vertices.joints, 4), 'VEC4', U8),
      WEIGHTS_0: out.addAttribute(sorted(vertices.weights, 4), 'VEC4', U8, { normalized: true })
    }
  }
  console.log(`  ${part.name}: ${parts[index].triangles.length / 3} -> ${triangles.length / 3} triangles, ${count} vertices, ${part.shapes.length} shapes`)
  if (!part.shapes.length) return { name: part.name, primitives: [primitive] }
  // Steps of 0.03 mm, and of a 128th for the normals.
  primitive.targets = vertices.targets.map((target) => ({
    POSITION: out.addFloats(sorted(target.position, 3), 'VEC3', 16, { bounds: true, mode: 'SharedComponent' }),
    NORMAL: out.addFloats(sorted(target.normal, 3), 'VEC3', 9, { mode: 'SharedComponent' })
  }))
  return { name: part.name, primitives: [primitive], weights: part.shapes.map(() => 0), extras: { targetNames: part.shapes } }
}

json.meshes = finer.map(writePart)
json.skins[0].inverseBindMatrices = out.addAttribute(inverseBinds, 'MAT4', F32, { target: 0 })
delete json.animations // the app plays none that comes with an avatar

json.images = json.images.map(({ name, mimeType, bufferView }) => out.addImage({ name, mimeType, bytes: source.views[bufferView] }))
json.extensionsRequired = ['EXT_meshopt_compression', 'KHR_mesh_quantization']
json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), ...json.extensionsRequired])].sort()
json.asset.generator = `companion-avatar scripts/rpm-hd.mjs, from ${json.asset.generator}`
const { triangles, bytes } = out.save(outPath, json)
console.log(`${outPath}: ${triangles} triangles, ${bytes} bytes`)
