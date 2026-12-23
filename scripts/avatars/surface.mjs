/** Finding what lies next to a point on a model, for the scripts in this folder that fit one piece to another. */
import { at, dot, each, minus, plus, unit } from './model.mjs'

/** Points with the way out at each, and their order from the floor up, by which `beside` searches. */
export const surface = (points, out) => {
  const order = Uint32Array.from(each(points.length / 3)).sort(
    (a, b) => points[a * 3 + 1] - points[b * 3 + 1]
  )
  return { points, out, order }
}

/** The vertices nearest to a point, each with its share in what is there. */
export const beside = (point, { points, order }, count = 6) => {
  const higher = (i) => points[order[i] * 3 + 1] - point[1]
  let [low, high] = [0, order.length]
  while (low < high) {
    const half = (low + high) >> 1
    if (higher(half) < 0) low = half + 1
    else high = half
  }
  const near = []
  for (let [down, up] = [low - 1, low]; ; ) {
    const below = down < 0 ? Infinity : -higher(down)
    const over = up === order.length ? Infinity : higher(up)
    const least = Math.min(below, over) ** 2
    if (least === Infinity || (near.length === count && least >= near[count - 1].far)) break
    const v = order[below < over ? down-- : up++]
    const far = (points[v * 3] - point[0]) ** 2 + (points[v * 3 + 2] - point[2]) ** 2 + least
    if (near.length === count && far >= near[count - 1].far) continue
    near.push({ v, far })
    near.sort((a, b) => a.far - b.far).splice(count)
  }
  const sum = near.reduce((total, { far }) => total + 1 / (far + 1e-9), 0)
  return near.map(({ v, far }) => ({ v, share: 1 / (far + 1e-9) / sum }))
}
/** What a list says at the vertices of `beside`, by their shares. */
export const blend = (near, list) =>
  near.reduce((sum, { v, share }) => plus(sum, at(list, v), share), [0, 0, 0])

/** How far a point is above a surface, and which way is out there. */
export const above = (point, below) => {
  const near = beside(point, below)
  const out = unit(blend(near, below.out))
  return { near, out, height: dot(minus(point, blend(near, below.points)), out) }
}

/** A mesh without its seams: a place for all vertices that share a point, and the places its edges lead to. */
export const weld = (points, corners) => {
  const places = new Map()
  const placeOf = each(points.length / 3).map((v) => {
    const point = at(points, v)
    const key = point.map((value) => value.toFixed(5)).join()
    if (!places.has(key)) places.set(key, { point, vertices: [], next: new Map() })
    places.get(key).vertices.push(v)
    return places.get(key)
  })
  corners.forEach((v, i) => {
    const [a, b] = [placeOf[v], placeOf[corners[i % 3 === 2 ? i - 2 : i + 1]]]
    a.next.set(b, (a.next.get(b) ?? 0) + 1)
    b.next.set(a, (b.next.get(a) ?? 0) + 1)
  })
  return [...places.values()]
}
/** Whether a place is on the open edge of its mesh: an edge there has one triangle, not two. */
export const isRim = ({ next }) => [...next.values()].includes(1)

/** The share of each corner of a flat triangle in a place. One of them is negative outside of it. */
export const sharesOf = ([[ax, ay], [bx, by], [cx, cy]], x, y) => {
  const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
  const b = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area
  const c = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
  return [1 - b - c, b, c]
}
