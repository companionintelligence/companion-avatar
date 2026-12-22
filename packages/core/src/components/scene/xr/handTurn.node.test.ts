import { expect, test } from 'vitest'
import { Director, delta, emptyStage, type Stage } from '@ci-avatar/engine/walk'
import { HandTurn } from './handTurn'

const stage: Stage = {
  ...emptyStage,
  floor: {
    bounds: [
      [
        { x: -3, z: -3 },
        { x: 3, z: -3 },
        { x: 3, z: 3 },
        { x: -3, z: 3 }
      ]
    ],
    objects: [],
    circles: []
  }
}

function scene() {
  const director = new Director(stage, { solid: true })
  const hand = new HandTurn(director)
  const run = (seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) {
      director.tick(1 / 60, { viewer: { x: 0, z: 2 }, look: Math.PI })
      hand.tick(1 / 60)
    }
  }
  return { director, hand, run }
}

test('turns the avatar as far as asked, and it stays that way', () => {
  const { director, hand, run } = scene()
  run(0.2)
  for (let i = 0; i < 4; i++) hand.by(Math.PI / 8)
  run(0.1)
  expect(director.turning).toBeGreaterThan(0)
  run(6)
  expect(delta(director.yaw, Math.PI / 2)).toBeCloseTo(0)
  expect(director.turning).toBe(0)
})

test('is over as soon as the avatar has something else to do', () => {
  const { director, hand, run } = scene()
  run(0.2)
  hand.by(Math.PI / 2)
  run(0.1)
  director.order({ do: 'face' })
  run(3)
  expect(Math.abs(director.yaw)).toBeLessThan(0.4)
})
