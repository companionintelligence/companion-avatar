export interface WalkPoint {
  x: number
  z: number
}

export interface WalkObstacle {
  x: number
  z: number
  /** Includes the avatar's clearance radius. */
  radius: number
}

export interface AStarGrid {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  cellSize: number
  obstacles: readonly WalkObstacle[]
  blocked?: (p: WalkPoint) => boolean
  clear?: (a: WalkPoint, b: WalkPoint) => boolean
  /**
   * Whether the exact start or goal can be reached in a straight line from a cell's centre.
   *
   * A grid rounds every point to a cell, so a spot that is free itself can round to a cell that is
   * not, up to 0.7 of a cell away and just inside a table. Without this test such a spot throws as
   * blocked; with it the planner starts from, or ends at, the nearest free cell that reaches it.
   */
  reach?: (point: WalkPoint, cell: WalkPoint) => boolean
}

interface Cell {
  x: number
  z: number
}

const DIRECTIONS = [
  { x: 1, z: 0, cost: 1 },
  { x: 0, z: 1, cost: 1 },
  { x: -1, z: 0, cost: 1 },
  { x: 0, z: -1, cost: 1 },
  { x: 1, z: 1, cost: Math.SQRT2 },
  { x: -1, z: 1, cost: Math.SQRT2 },
  { x: -1, z: -1, cost: Math.SQRT2 },
  { x: 1, z: -1, cost: Math.SQRT2 }
] as const

/** How far, in cells, a blocked start or goal may move to a free cell that reaches it. */
const SNAP = 2

const distance = (a: Cell, b: Cell) => Math.hypot(a.x - b.x, a.z - b.z)

interface Entry extends Cell {
  score: number
}

/**
 * Which of two open cells to expand first. On equal-cost routes, prefer the larger world Z. For the
 * front-facing datacenter camera this sends the avatar around the visible side of the cart. X is the
 * final deterministic tie-break for equal Z cells.
 */
const before = (a: Entry, b: Entry) =>
  a.score !== b.score ? a.score < b.score : a.z !== b.z ? a.z > b.z : a.x < b.x

function push(heap: Entry[], entry: Entry) {
  let i = heap.push(entry) - 1
  while (i > 0) {
    const parent = (i - 1) >> 1
    if (!before(entry, heap[parent])) break
    heap[i] = heap[parent]
    i = parent
  }
  heap[i] = entry
}

function pop(heap: Entry[]): Entry | undefined {
  const top = heap[0]
  const last = heap.pop()
  if (!top || !last || !heap.length) return top
  let i = 0
  for (;;) {
    let child = i * 2 + 1
    if (child >= heap.length) break
    if (child + 1 < heap.length && before(heap[child + 1], heap[child])) child++
    if (!before(heap[child], last)) break
    heap[i] = heap[child]
    i = child
  }
  heap[i] = last
  return top
}

/**
 * The ways from one start to one goal after another. Whatever a search has found out about the floor serves the
 * next, and one that found no way has been everywhere that can be walked to.
 *
 * Deterministic eight-neighbour A* in the XZ floor plane. Diagonal corner cutting is
 * rejected, and obstacle radii already include the avatar's body clearance.
 */
export function findAStarWalkPaths(start: WalkPoint, grid: AStarGrid): (goal: WalkPoint) => WalkPoint[] {
  if (!(grid.cellSize > 0) || grid.minX >= grid.maxX || grid.minZ >= grid.maxZ) {
    throw new Error('A* grid bounds and cell size must be valid.')
  }

  const toCell = (point: WalkPoint): Cell => ({
    x: Math.round((point.x - grid.minX) / grid.cellSize),
    z: Math.round((point.z - grid.minZ) / grid.cellSize)
  })
  const toWorld = (cell: Cell): WalkPoint => ({
    x: grid.minX + cell.x * grid.cellSize,
    z: grid.minZ + cell.z * grid.cellSize
  })
  const maxCellX = Math.floor((grid.maxX - grid.minX) / grid.cellSize)
  const maxCellZ = Math.floor((grid.maxZ - grid.minZ) / grid.cellSize)
  const width = maxCellX + 1
  const index = ({ x, z }: Cell) => z * width + x

  const inBounds = (cell: Cell) => cell.x >= 0 && cell.x <= maxCellX && cell.z >= 0 && cell.z <= maxCellZ
  // 0 not looked at, 1 free, 2 blocked. A floor test walks every polygon edge, so ask once per cell.
  const known = new Uint8Array(width * (maxCellZ + 1))
  // A headset can report a hundred obstacles. Each one marks the few cells under it, so that no cell has to ask them all.
  for (const { x, z, radius } of grid.obstacles) {
    const from = toCell({ x: x - radius, z: z - radius })
    const to = toCell({ x: x + radius, z: z + radius })
    for (let j = Math.max(0, from.z); j <= Math.min(maxCellZ, to.z); j++)
      for (let i = Math.max(0, from.x); i <= Math.min(maxCellX, to.x); i++) {
        const point = toWorld({ x: i, z: j })
        if (Math.hypot(point.x - x, point.z - z) <= radius) known[index({ x: i, z: j })] = 2
      }
  }
  const isBlocked = (cell: Cell) => {
    const at = index(cell)
    if (!known[at]) known[at] = grid.blocked?.(toWorld(cell)) ? 2 : 1
    return known[at] === 2
  }

  /** The cell a point rounds to, or the nearest free one that reaches the point when that is blocked. */
  const enter = (point: WalkPoint): Cell | undefined => {
    const own = toCell(point)
    if (!inBounds(own)) throw new Error('A* start and goal must be inside the grid.')
    if (!isBlocked(own)) return own
    if (!grid.reach) return undefined
    let best: Cell | undefined
    let nearest = Infinity
    for (let z = own.z - SNAP; z <= own.z + SNAP; z++)
      for (let x = own.x - SNAP; x <= own.x + SNAP; x++) {
        const cell = { x, z }
        if (!inBounds(cell) || isBlocked(cell)) continue
        const world = toWorld(cell)
        const away = Math.hypot(world.x - point.x, world.z - point.z)
        if (away < nearest && grid.reach(point, world)) {
          nearest = away
          best = cell
        }
      }
    return best
  }

  const startCell = enter(start)
  const cells = known.length
  let everywhere: Uint8Array | undefined

  return (goal) => {
    const goalCell = enter(goal)
    if (!startCell || !goalCell) throw new Error('A* start and goal must be outside obstacles.')

    const previous = new Int32Array(cells).fill(-1)
    const cost = new Float64Array(cells).fill(Infinity)
    const closed = new Uint8Array(cells)
    const open: Entry[] = []
    cost[index(startCell)] = 0
    if (!everywhere || everywhere[index(goalCell)])
      push(open, { ...startCell, score: distance(startCell, goalCell) })

    for (let current = pop(open); current; current = pop(open)) {
      const at = index(current)
      // A cell is pushed again when a cheaper way to it turns up. The first one out is the cheapest.
      if (closed[at]) continue

      if (current.x === goalCell.x && current.z === goalCell.z) {
        const route: WalkPoint[] = []
        for (let i = at; i >= 0; i = previous[i])
          route.push(toWorld({ x: i % width, z: Math.floor(i / width) }))
        route.reverse()
        // A cell the point itself rounds to is replaced by the point. A neighbouring one stays on the way.
        const own = toCell(start)
        if (own.x === startCell.x && own.z === startCell.z) route[0] = { ...start }
        else route.unshift({ ...start })
        const end = toCell(goal)
        if (route.length > 1 && end.x === goalCell.x && end.z === goalCell.z)
          route[route.length - 1] = { ...goal }
        else route.push({ ...goal })
        return route
      }

      closed[at] = 1
      for (const direction of DIRECTIONS) {
        const next = { x: current.x + direction.x, z: current.z + direction.z }
        if (!inBounds(next) || closed[index(next)] || isBlocked(next)) continue
        if (direction.x !== 0 && direction.z !== 0) {
          if (
            isBlocked({ x: current.x + direction.x, z: current.z }) ||
            isBlocked({ x: current.x, z: current.z + direction.z })
          )
            continue
        }

        if (grid.clear && !grid.clear(toWorld(current), toWorld(next))) continue
        const to = index(next)
        const tentative = cost[at] + direction.cost
        if (tentative >= cost[to]) continue
        previous[to] = at
        cost[to] = tentative
        push(open, { ...next, score: tentative + distance(next, goalCell) })
      }
    }

    everywhere ??= closed
    throw new Error('A* could not find a walkable route between the requested points.')
  }
}

/** The way from a start to a goal. It throws when there is none. */
export const findAStarWalkPath = (start: WalkPoint, goal: WalkPoint, grid: AStarGrid): WalkPoint[] =>
  findAStarWalkPaths(start, grid)(goal)
