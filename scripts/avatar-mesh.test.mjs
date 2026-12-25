import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import {
  F32, GlbWriter, I16, U8, addSkirt, at, dot, joinPlaces, namePlaces, readGlb, refine, roundEdges, shareAlong, sortVertices, split
} from './avatar-mesh.mjs'

const ROUND = { curve: 0.5, crease: 0.35, rim: 0.5, fold: 0.5 }
const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
const near = (a, b) => Math.hypot(...a.map((value, i) => value - b[i])) < 1e-9
const SIZE = 0.1 // metres, about a head

/** What readMesh gives for these triangles, on one bone. */
const meshOf = ({ position, normal, triangles, uv, targets = [] }) => ({
  bind: IDENTITY,
  triangles: Float64Array.from(triangles),
  position: Float64Array.from(position),
  normal: Float64Array.from(normal),
  joints: Float64Array.from(position.map(() => 0).concat(position.slice(0, position.length / 3).map(() => 0))),
  weights: Float64Array.from({ length: (position.length / 3) * 4 }, (_, i) => (i % 4 ? 0 : 1)),
  others: { TEXCOORD_0: Float64Array.from(uv ?? position.filter((_, i) => i % 3 < 2)) },
  targets
})

/** A ball of radius SIZE with so few faces that it looks cut. Its first and last meridian are the seam of its texture. */
function ball(columns = 8, rows = 6) {
  const [position, uv, triangles] = [[], [], []]
  for (let row = 0; row <= rows; row++) {
    for (let column = 0; column <= columns; column++) {
      const [down, round] = [(Math.PI * row) / rows, (2 * Math.PI * (column % columns)) / columns]
      position.push(Math.sin(down) * Math.cos(round), Math.cos(down), Math.sin(down) * Math.sin(round))
      uv.push(column / columns, row / rows)
      if (row === rows || column === columns) continue
      const [a, b] = [row * (columns + 1) + column, (row + 1) * (columns + 1) + column]
      if (row) triangles.push(a, a + 1, b)
      if (row < rows - 1) triangles.push(a + 1, b + 1, b)
    }
  }
  return meshOf({ position: position.map((value) => SIZE * value), normal: position, uv, triangles })
}

/** The half of the ball above or below the middle, as a mesh of its own. */
const half = (keep, shift = 0) => {
  const whole = ball()
  whole.triangles = whole.triangles.filter((_, i) => {
    const corners = whole.triangles.slice(i - (i % 3), i - (i % 3) + 3)
    return keep(corners.reduce((sum, vertex) => sum + whole.position[3 * vertex + 1], 0))
  })
  whole.position = whole.position.map((value, i) => (i % 3 === 1 ? value + shift : value))
  return whole
}

const rounded = (mesh, options, touching) => {
  namePlaces([mesh])
  return split(mesh, roundEdges([mesh], { ...ROUND, ...touching }), options)
}
const points = ({ position }) => Array.from({ length: position.length / 3 }, (_, i) => at(position, i))
const between = ({ position }, a, b) => [0, 1, 2].map((k) => (position[3 * a + k] + position[3 * b + k]) / 2)
const has = (mesh, point) => points(mesh).some((other) => near(other, point))

/** How many triangles meet at each edge, by where its ends are: 2 everywhere in a surface with no hole. */
const edgeCounts = ({ triangles, position }) => {
  const counts = new Map()
  const name = (vertex) => at(position, vertex).map((value) => (Math.round(value * 1e6) || 0) / 1e6).join()
  triangles.forEach((vertex, i) => {
    const next = triangles[i - (i % 3) + ((i + 1) % 3)]
    const edge = [name(vertex), name(next)].sort().join('|')
    counts.set(edge, (counts.get(edge) ?? 0) + 1)
  })
  return new Set(counts.values())
}

/** Two meshes as one. */
const together = ([first, second]) => ({
  position: [...first.position, ...second.position],
  triangles: [...first.triangles, ...[...second.triangles].map((i) => i + first.position.length / 3)]
})

describe('rounding a mesh', () => {
  it('brings a coarse ball closer to round, and moves none of its own vertices', () => {
    const mesh = ball()
    const { position, triangles } = rounded(mesh)
    expect(triangles).toHaveLength(4 * mesh.triangles.length)
    expect(position.slice(0, mesh.position.length)).toEqual([...mesh.position])
    const flatError = SIZE * (1 - Math.cos(Math.PI / 8))
    const errors = points({ position }).map((point) => Math.abs(SIZE - Math.hypot(...point)))
    expect(Math.max(...errors)).toBeLessThan(flatError / 1.5)
  })

  it('puts a new vertex straight out between the normals of its ends, and does not drag the texture along the edge', () => {
    const [lean, up] = [Math.sin(1), Math.cos(1)]
    const mesh = meshOf({ position: [0, 0, 0, SIZE, 0, 0, 0, SIZE, 0], normal: [0, 0, 1, lean, 0, up, 0, 0, 1], triangles: [0, 1, 2] })
    const [x, , z] = at(rounded(mesh).position, 3).map((value, k) => value - between(mesh, 0, 1)[k])
    expect(z).toBeGreaterThan(0.004)
    expect(x / z).toBeCloseTo(lean / (1 + up), 9)
  })

  it('leaves no hole where the texture has a seam and the normals of its two sides differ', () => {
    const mesh = ball()
    const lastMeridian = (i) => i % 27 > 23
    mesh.normal = mesh.normal.map((value, i) => (lastMeridian(i) && i % 3 === 1 ? value + 0.3 : value))
    expect(edgeCounts(rounded(mesh))).toEqual(new Set([2]))
  })

  it.each([
    ['one edge', ({ position }, a, b) => position[3 * a + 1] > -0.01 && position[3 * b + 1] > -0.01],
    ['two edges', ({ position }, a, b) => position[3 * a] + position[3 * b] > 0.01]
  ])('leaves no hole beside a triangle with only %s split', (_label, splits) => {
    const mesh = ball()
    const result = rounded(mesh, { splits })
    expect(result.triangles.length).toBeLessThan(4 * mesh.triangles.length)
    expect(edgeCounts(result)).toEqual(new Set([2]))
  })

  it('keeps the edges of a box straight', () => {
    const corner = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [1, 2, 4].map((bit) => (i & bit ? SIZE : -SIZE)))
    const sides = [[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4], [4, 5, 7, 6], [0, 2, 3, 1]]
    const mesh = meshOf({
      position: sides.flatMap((side) => side.flatMap((i) => corner[i])),
      normal: sides.flatMap((_, k) => [0, 1, 2, 3].flatMap(() => [0, 1, 2].map((axis) => (axis === k >> 1 ? (k & 1 ? -1 : 1) : 0)))),
      triangles: sides.flatMap((_, k) => [0, 1, 2, 0, 2, 3].map((i) => 4 * k + i))
    })
    for (const point of points(rounded(mesh))) expect(Math.max(...point.map(Math.abs))).toBeCloseTo(SIZE, 9)
  })

  /** Rings of eight vertices, joined by walls. Each ring gives its radius, its height, and which way its normals point. */
  const rings = (...list) => {
    const around = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)])
    return meshOf({
      position: list.flatMap(({ radius, height }) => around.flatMap(([x, z]) => [radius * x, height, radius * z].map((value) => SIZE * value))),
      normal: list.flatMap(({ out, up }) => around.flatMap(([x, z]) => [out * x, up, out * z])),
      triangles: list.slice(1).flatMap((ring, k) =>
        ring.wall ? around.flatMap((_, i) => [8 * k + i, 8 * k + ((i + 1) % 8), 8 * (k + 1) + i, 8 * k + ((i + 1) % 8), 8 * (k + 1) + ((i + 1) % 8), 8 * (k + 1) + i]) : []
      )
    })
  }

  it('keeps a hem straight where its two faces meet at a sharp angle but share their normals', () => {
    const slope = Math.SQRT1_2
    const hem = rings({ radius: 1, height: 2, out: 1, up: 0 }, { radius: 1, height: 0, out: slope, up: -slope, wall: true }, { radius: 0.5, height: 0, out: 0, up: -1, wall: true })
    const result = rounded(hem)
    for (let i = 0; i < 8; i++) expect(has(result, between(hem, 8 + i, 8 + ((i + 1) % 8)))).toBe(true)
  })

  it('takes no direction from normals that cancel out, as on the two sides of a cloth', () => {
    const cloth = rings(
      { radius: 1, height: 2, out: 1, up: 0 },
      { radius: 1, height: 0, out: 1.001, up: -0.001, wall: true },
      { radius: 1, height: 0, out: -1, up: 0 },
      { radius: 0.9, height: 2, out: -1, up: 0, wall: true }
    )
    for (const [, y] of points(rounded(cloth))) expect([0, 1, 2].some((height) => Math.abs(y - SIZE * height) < 1e-9)).toBe(true)
  })

  // Two neighbours on the equator of the ball, the middle of their edge, and a small triangle `height` metres above that.
  const [LEFT, RIGHT] = [27, 28]
  const [left, right, middle] = [at(ball().position, LEFT), at(ball().position, RIGHT), between(ball(), LEFT, RIGHT)]
  const above = (height, along = 0, up = 0) =>
    middle.map((value, k) => value * (1 + height / Math.hypot(...middle)) + along * (right[k] - left[k]) + (k === 1 ? up : 0))
  const patch = (height) => [above(height, -0.05, -0.002), above(height, 0, 0.005), above(height, 0.05, -0.002)]

  /** The ball seen from inside, where rounding takes the skin away from what ends on it. */
  const hollow = () => {
    const { position, normal, triangles } = ball()
    return meshOf({ position: [...position], normal: normal.map((value) => -value), triangles: triangles.reverse() })
  }

  it.each([
    ['lies close to it', ball, patch(0.002)],
    ['ends on it', hollow, [left, right, above(-0.05, 0, 0.05)]]
  ])('leaves the skin flat where a hair card %s', (_label, skin, corners) => {
    const strand = meshOf({ position: corners.flat(), normal: corners.flatMap(() => middle), triangles: [0, 1, 2] })
    expect(has(rounded(skin()), middle)).toBe(false)
    expect(has(rounded(skin(), {}, { layers: [strand] }), middle)).toBe(true)
  })

  it.each([
    ['leaves the skin flat where a ring of the same mesh lies on it', [0, 1, 2], 0.002, true],
    ['leaves a lip flat that is 1 mm from the other one', [0, 2, 1], 0.001, true],
    ['rounds the skin 5 mm from a part that faces it', [0, 2, 1], 0.005, false]
  ])('%s', (_label, order, height, flat) => {
    const { position, normal, triangles } = ball()
    const from = position.length / 3
    const mesh = meshOf({
      position: [...position, ...patch(height).flat()],
      normal: [...normal, ...order.flatMap(() => middle.map((value) => (order[1] === 1 ? value : -value)))],
      triangles: [...triangles, ...order.map((i) => from + i)]
    })
    expect(has(rounded(mesh), middle)).toBe(flat)
  })

  it('leaves an edge straight that the caller wants to keep', () => {
    const keep = (_mesh, a, b) => [a, b].sort((x, y) => x - y).join() === `${LEFT},${RIGHT}`
    const { position } = ball()
    const result = rounded(ball(), {}, { keep })
    expect(has(result, middle)).toBe(true)
    expect(has(result, between({ position }, RIGHT, RIGHT + 1))).toBe(false)
  })

  it('closes the join of two meshes that are a little apart, and rounds both along the same curve', () => {
    const [top, bottom] = [half((y) => y > 0), half((y) => y < 0, 0.0002)]
    namePlaces([top, bottom])
    expect(joinPlaces(top, bottom)).toBeGreaterThan(8)
    const middleOf = roundEdges([top, bottom], ROUND)
    expect(edgeCounts(together([top, bottom].map((mesh) => split(mesh, middleOf))))).toEqual(new Set([2]))
  })

  it('adds a skirt that goes on from the join, under the other mesh, and looks the same way', () => {
    const [top, bottom] = [half((y) => y > 0), half((y) => y < 0)]
    top.targets = [{ position: top.position.map((value) => value / 10), normal: top.normal.map(() => 0) }]
    namePlaces([top, bottom])
    joinPlaces(top, bottom)
    const skirted = addSkirt(top, bottom)
    const count = top.position.length / 3
    // Eight columns: eight edges at the join, and nine vertices, for the seam doubles one.
    expect(skirted.triangles.length - top.triangles.length).toBe(8 * 2 * 3)
    expect(skirted.position.length / 3 - count).toBe(9)
    expect(skirted.triangles.slice(0, top.triangles.length)).toEqual(top.triangles)
    for (let hem = count; hem < count + 9; hem++) {
      const [x, y, z] = at(skirted.position, hem)
      expect(y).toBeCloseTo(-0.001, 5)
      expect(Math.hypot(x, z)).toBeCloseTo(SIZE - 0.001, 5)
      const source = Array.from({ length: count }, (_, i) => i).find((i) => skirted.place[hem] === `${skirted.place[i]} hem`)
      expect(near(at(skirted.targets[0].position, hem), at(top.targets[0].position, source))).toBe(true)
    }
    for (let i = top.triangles.length; i < skirted.triangles.length; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at(skirted.position, skirted.triangles[i + k]))
      const [u, v] = [b, c].map((point) => point.map((value, k) => value - a[k]))
      const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      expect(dot(face, a)).toBeGreaterThan(0)
    }
    // Split where the skin is split, so the two stay one surface; whole everywhere else.
    const { triangles } = split(skirted, roundEdges([top, bottom], ROUND), { splits: (_, a, b) => a < count && b < count })
    expect(triangles.length / 3).toBe(4 * (top.triangles.length / 3) + 8 * 3)
  })

  it('gives a new vertex the mean of the texture place and of the face shape at its ends', () => {
    const mesh = ball()
    const move = mesh.position.map((value) => value / 10)
    mesh.targets = [{ position: move, normal: move.map(() => 0) }]
    const { others, targets } = rounded(mesh)
    const from = mesh.position.length / 3
    expect(others.TEXCOORD_0[2 * from]).toBeCloseTo((others.TEXCOORD_0[2 * mesh.triangles[0]] + others.TEXCOORD_0[2 * mesh.triangles[1]]) / 2, 9)
    const mean = [0, 1, 2].map((k) => (move[3 * mesh.triangles[0] + k] + move[3 * mesh.triangles[1] + k]) / 2)
    expect(near(at(targets[0].position, from), mean)).toBe(true)
  })
})

describe('refining a mesh', () => {
  /** How far the edges of a mesh are from the curves of their normals, in metres, by the places of their ends. */
  const distances = (mesh) => {
    if (!mesh.place) namePlaces([mesh])
    const [middleOf, found] = [roundEdges([mesh], ROUND), new Map()]
    mesh.triangles.forEach((a, i) => {
      const b = mesh.triangles[i - (i % 3) + ((i + 1) % 3)]
      const [middle, flat] = [middleOf(mesh, a, b), between(mesh, a, b)]
      found.set([a, b].sort((x, y) => x - y).join(), Math.hypot(...middle.map((value, k) => value - flat[k])))
    })
    return found
  }
  const refined = (mesh, options) => {
    namePlaces([mesh])
    return refine([mesh], { ...ROUND, ...options })[0]
  }

  it('brings a mesh about four times as close to the curves of its normals, and closes every seam', () => {
    const [mesh, fine] = [ball(), refined(ball(), { within: 0.0005 })]
    const [before, after] = [mesh, fine].map((one) => Math.max(...distances(one).values()))
    expect(before).toBeGreaterThan(0.003)
    expect(after).toBeLessThan(before / 3)
    expect(edgeCounts(fine)).toEqual(new Set([2]))
  })

  it('splits an edge that is further off than asked for, and leaves the others whole', () => {
    const [mesh, within] = [ball(), 0.003]
    const before = distances(mesh)
    const fine = refined(mesh, { within })
    const whole = distances(fine)
    const [near, far] = [true, false].map((close) => [...before].filter(([, distance]) => distance <= within === close).map(([edge]) => edge))
    expect(near.length).toBeGreaterThan(0)
    expect(far.length).toBeGreaterThan(0)
    expect(near.every((edge) => whole.has(edge))).toBe(true)
    expect(far.some((edge) => whole.has(edge))).toBe(false)
    expect([...refined(mesh, { within: 0.05 }).triangles]).toEqual([...mesh.triangles])
    expect([...refined(mesh, { within, splits: () => false }).triangles]).toEqual([...mesh.triangles])
  })

  it('splits no edge twice, however far off its halves still are: beside a straight edge that would leave teeth in the outline', () => {
    const fine = refined(ball(), { within: 1e-6 })
    expect(Math.min(...distances(fine).values())).toBeGreaterThan(1e-6)
    expect(fine.triangles).toHaveLength(4 * ball().triangles.length)
  })

  it('splits a flat edge whose ends hang on different joints, or it would span the fold when one of them turns', () => {
    /** A flat square of 10 cm. Its left side hangs on joint 0, and `share` of its right side on joint 1. */
    const cloth = (share) => {
      const mesh = meshOf({ position: [0, 0, 0, SIZE, 0, 0, 0, SIZE, 0, SIZE, SIZE, 0], normal: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], triangles: [0, 1, 2, 2, 1, 3] })
      for (const right of [1, 3]) {
        mesh.joints[4 * right + 1] = 1
        mesh.weights.set([1 - share, share], 4 * right)
      }
      return refined(mesh)
    }
    const [across, along] = [[SIZE / 2, 0, 0], [0, SIZE / 2, 0]]
    // A tenth of 10 cm: the middle would leave the line by 3.5 mm. A hundredth: by 0.4 mm.
    expect(has(cloth(0.1), across)).toBe(true)
    expect(has(cloth(0.1), along)).toBe(false)
    expect(has(cloth(0.01), across)).toBe(false)
  })

  it('splits both sides of a seam, although the weights on one side alone ask for it', () => {
    const mesh = ball()
    // The last meridian lies on the first: only its copies move with joint 1, half of them.
    for (let vertex = 8; vertex < mesh.position.length / 3; vertex += 9) {
      if (vertex < 27) continue
      mesh.joints[4 * vertex + 1] = 1
      mesh.weights.set([0, 1], 4 * vertex)
    }
    const fine = refined(mesh, { within: 1 })
    expect(fine.triangles.length).toBeGreaterThan(mesh.triangles.length)
    expect(edgeCounts(fine)).toEqual(new Set([2]))
  })

  it('leaves no hole at the join of two meshes where some edges are split and others stay whole', () => {
    const halves = [half((y) => y > 0), half((y) => y < 0, 0.0002)]
    namePlaces(halves)
    joinPlaces(...halves)
    const fine = refine(halves, { ...ROUND, within: 0.003 })
    fine.forEach(({ triangles }, i) => {
      expect(triangles.length).toBeGreaterThan(halves[i].triangles.length)
      expect(triangles.length).toBeLessThan(4 * halves[i].triangles.length)
    })
    expect(edgeCounts(together(fine))).toEqual(new Set([2]))
  })

  it('keeps the texture, the face shapes and the weights of every new vertex in step', () => {
    const mesh = ball()
    const uv = mesh.others.TEXCOORD_0
    mesh.targets = [{ position: mesh.position.map((_, i) => (i % 3 < 2 ? uv[2 * Math.floor(i / 3) + (i % 3)] / 10 : 0)), normal: mesh.position.map(() => 0) }]
    // The upper half hangs on joint 0, the lower on joint 1
    mesh.joints = mesh.joints.map((_, i) => (i % 4 === 0 && uv[2 * (i / 4) + 1] > 0.5 ? 1 : 0))
    const { others, targets, joints, weights } = split(refined(mesh, { within: 0.0005 }), undefined, { splits: () => false })
    for (let i = 0; i < weights.length / 4; i++) {
      const [u, v] = [0, 1].map((k) => others.TEXCOORD_0[2 * i + k])
      expect(near(at(targets[0].position, i), [u / 10, v / 10, 0])).toBe(true)
      expect(weights.slice(4 * i, 4 * i + 4).reduce((sum, weight) => sum + weight)).toBe(255)
      const lower = [0, 1, 2, 3].reduce((sum, k) => sum + (joints[4 * i + k] === 1 ? weights[4 * i + k] : 0), 0)
      if (v <= 0.5) expect(lower).toBe(0)
      if (v >= 4 / 6) expect(lower).toBe(255)
    }
  })
})

describe('sharing the weight of a bone among joints along it', () => {
  // A bone from the bottom of the ball to its top, with its own joint, 0, at the start and two more after it
  const share = shareAlong({ joint: 0, chain: [0, 5, 6], toBone: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, SIZE, 0, 1], length: 2 * SIZE })

  it('hangs a vertex on the two joints it lies between, more on the nearer', () => {
    const shared = (height, weights = [[0, 1]]) => {
      const total = new Map(weights)
      share(total, [0.02, height * SIZE, -0.01])
      return [...total].sort(([a], [b]) => a - b)
    }
    expect(shared(-1)).toEqual([[0, 1]])
    expect(shared(0)).toEqual([[5, 1]])
    expect(shared(1)).toEqual([[6, 1]])
    const [[first, near], [second, far]] = shared(-0.75)
    expect([first, second]).toEqual([0, 5])
    expect(near).toBeCloseTo(0.75, 9)
    expect(far).toBeCloseTo(0.25, 9)
    // Past an end it stays with the joint there, and what hangs on other joints is not touched
    expect(shared(-3)).toEqual([[0, 1]])
    expect(shared(3, [[0, 0.4], [2, 0.6]])).toEqual([[2, 0.6], [6, 0.4]])
    expect(shared(0, [[2, 1]])).toEqual([[2, 1]])
  })

  it('leaves every vertex of a split mesh with whole parts that add up', () => {
    const { joints, weights } = rounded(ball(), { reweigh: share })
    expect(new Set(joints)).toEqual(new Set([0, 5, 6]))
    for (let i = 0; i < weights.length; i += 4) expect(weights.slice(i, i + 4).reduce((sum, weight) => sum + weight)).toBe(255)
  })
})

/** Each triangle from its lowest corner on: the encoder may start it at another corner. */
const turned = (triangles) =>
  Array.from({ length: triangles.length / 3 }, (_, i) => {
    const [a, b, c] = triangles.slice(3 * i, 3 * i + 3)
    return a < b && a < c ? [a, b, c] : b < c ? [b, c, a] : [c, a, b]
  })

describe('writing a GLB', () => {
  it('reads back what it wrote, compressed, within the precision asked for', () => {
    const folder = mkdtempSync(path.join(tmpdir(), 'avatar-mesh-'))
    try {
      const { triangles, position, normal, joints, weights } = rounded(ball())
      const { indices, count, sorted } = sortVertices(triangles)
      const out = new GlbWriter()
      const attributes = {
        POSITION: out.addFloats(sorted(position, 3), 'VEC3', 16, { bounds: true, mode: 'SharedComponent' }),
        NORMAL: out.addNormalized(sorted(normal, 3), 'VEC3', I16),
        JOINTS_0: out.addAttribute(sorted(joints, 4), 'VEC4', U8),
        WEIGHTS_0: out.addAttribute(sorted(weights, 4), 'VEC4', U8, { normalized: true })
      }
      const primitive = { indices: out.addTriangles(indices, count), attributes }
      const inverseBindMatrices = out.addAttribute(IDENTITY, 'MAT4', F32, { target: 0 })
      const file = path.join(folder, 'ball.glb')
      const saved = out.save(file, {
        asset: { version: '2.0' },
        nodes: [{ mesh: 0, skin: 0 }, {}],
        meshes: [{ primitives: [primitive] }],
        skins: [{ joints: [1], inverseBindMatrices }]
      })
      expect(saved.triangles).toBe(triangles.length / 3)

      const glb = readGlb(file)
      const mesh = glb.readMesh(glb.json.meshes[0].primitives[0], 0)
      expect(turned(mesh.triangles)).toEqual(turned(indices))
      sorted(position, 3).forEach((value, i) => expect(Math.abs(mesh.position[i] - value)).toBeLessThan(5e-5))
      for (let i = 0; i < count; i++) expect(dot(at(mesh.normal, i), at(sorted(normal, 3), i))).toBeGreaterThan(0.9999)
      expect([...mesh.weights].filter((_, i) => i % 4 === 0).every((weight) => weight === 1)).toBe(true)
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
})
