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

const keyOf = ({ x, z }: Cell) => `${x},${z}`
const distance = (a: Cell, b: Cell) => Math.hypot(a.x - b.x, a.z - b.z)

/**
 * Deterministic eight-neighbour A* in the XZ floor plane. Diagonal corner cutting is
 * rejected, and obstacle radii already include the avatar's body clearance.
 */
export function findAStarWalkPath(start: WalkPoint, goal: WalkPoint, grid: AStarGrid): WalkPoint[] {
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
  const startCell = toCell(start)
  const goalCell = toCell(goal)
  const maxCellX = Math.floor((grid.maxX - grid.minX) / grid.cellSize)
  const maxCellZ = Math.floor((grid.maxZ - grid.minZ) / grid.cellSize)

  const inBounds = (cell: Cell) => cell.x >= 0 && cell.x <= maxCellX && cell.z >= 0 && cell.z <= maxCellZ
  const isBlocked = (cell: Cell) => {
    const point = toWorld(cell)
    if (grid.blocked?.(point)) return true
    return grid.obstacles.some(
      (obstacle) => Math.hypot(point.x - obstacle.x, point.z - obstacle.z) <= obstacle.radius
    )
  }

  if (!inBounds(startCell) || !inBounds(goalCell)) throw new Error('A* start and goal must be inside the grid.')
  if (isBlocked(startCell) || isBlocked(goalCell)) throw new Error('A* start and goal must be outside obstacles.')

  const open = new Map<string, Cell>([[keyOf(startCell), startCell]])
  const previous = new Map<string, string>()
  const gScore = new Map<string, number>([[keyOf(startCell), 0]])
  const fScore = new Map<string, number>([[keyOf(startCell), distance(startCell, goalCell)]])
  const closed = new Set<string>()

  while (open.size > 0) {
    let currentKey = ''
    let current: Cell | undefined
    let bestScore = Number.POSITIVE_INFINITY
    // On equal-cost routes, prefer the larger world Z. For the front-facing
    // datacenter camera this sends the avatar around the visible side of the cart.
    // X is the final deterministic tie-break for equal Z cells.
    for (const [key, cell] of open) {
      const score = fScore.get(key) ?? Number.POSITIVE_INFINITY
      const preferredTie =
        current && score === bestScore && (cell.z > current.z || (cell.z === current.z && cell.x < current.x))
      if (score < bestScore || preferredTie) {
        currentKey = key
        current = cell
        bestScore = score
      }
    }
    if (!current) break

    if (current.x === goalCell.x && current.z === goalCell.z) {
      const cells = [current]
      while (previous.has(currentKey)) {
        currentKey = previous.get(currentKey)!
        const [x, z] = currentKey.split(',').map(Number)
        cells.push({ x, z })
      }
      const route = cells.reverse().map(toWorld)
      route[0] = { ...start }
      route[route.length - 1] = { ...goal }
      return route
    }

    open.delete(currentKey)
    closed.add(currentKey)
    for (const direction of DIRECTIONS) {
      const next = { x: current.x + direction.x, z: current.z + direction.z }
      const nextKey = keyOf(next)
      if (!inBounds(next) || isBlocked(next) || closed.has(nextKey)) continue
      if (direction.x !== 0 && direction.z !== 0) {
        if (
          isBlocked({ x: current.x + direction.x, z: current.z }) ||
          isBlocked({ x: current.x, z: current.z + direction.z })
        )
          continue
      }

      if (grid.clear && !grid.clear(toWorld(current), toWorld(next))) continue
      const tentative = (gScore.get(currentKey) ?? Number.POSITIVE_INFINITY) + direction.cost
      if (tentative >= (gScore.get(nextKey) ?? Number.POSITIVE_INFINITY)) continue
      previous.set(nextKey, currentKey)
      gScore.set(nextKey, tentative)
      fScore.set(nextKey, tentative + distance(next, goalCell))
      open.set(nextKey, next)
    }
  }

  throw new Error('A* could not find a walkable route between the requested points.')
}
