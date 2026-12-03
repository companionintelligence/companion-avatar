import { describe, expect, it } from 'vitest'
import { findAStarWalkPath, type AStarGrid, type WalkPoint } from './astarWalk'

const grid: AStarGrid = {
  minX: -3,
  maxX: 3,
  minZ: -1.5,
  maxZ: 1.5,
  cellSize: 0.25,
  obstacles: [{ x: 0, z: 0, radius: 0.75 }]
}

const start = { x: -2.5, z: 0 }
const goal = { x: 2.5, z: 0 }

function crossesObstacle(path: WalkPoint[]) {
  return path.some((point) => Math.hypot(point.x, point.z) <= 0.75)
}

describe('A* avatar walking route', () => {
  it('finds a repeatable path around an obstacle with exact endpoints', () => {
    const first = findAStarWalkPath(start, goal, grid)
    const second = findAStarWalkPath(start, goal, grid)
    expect(first).toEqual(second)
    expect(first[0]).toEqual(start)
    expect(first.at(-1)).toEqual(goal)
    expect(first.length).toBeGreaterThan(10)
    expect(crossesObstacle(first)).toBe(false)
    expect(Math.max(...first.map((point) => point.z))).toBeGreaterThan(0.75)
  })

  it('rejects blocked endpoints and unreachable goals', () => {
    expect(() => findAStarWalkPath({ x: 0, z: 0 }, goal, grid)).toThrow('outside obstacles')
    const wall: AStarGrid = {
      ...grid,
      obstacles: Array.from({ length: 13 }, (_, i) => ({ x: 0, z: -1.5 + i * 0.25, radius: 0.2 }))
    }
    expect(() => findAStarWalkPath(start, goal, wall)).toThrow('could not find')
  })
})

