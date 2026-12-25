import { emptyStage, type Move } from '@ci-avatar/engine/walk'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { direct, enterStage, setStageStatus, sight } from '../../services/stage'
import { playMoves } from './playMoves'

let played: (Move | undefined)[]
let end: () => void
const start = (...moves: Move[]) => {
  played = []
  end = playMoves(moves, (move) => played.push(move))
}

beforeEach(() => {
  vi.useFakeTimers()
  enterStage(emptyStage)
  setStageStatus({ ready: true })
})
afterEach(() => {
  end()
  sight.gesturing = false
  vi.useRealTimers()
})

it('plays one after another, and says when it is over', () => {
  start('wave', 'nod')
  expect(played).toEqual(['wave'])
  sight.gesturing = true
  vi.advanceTimersByTime(3000)
  expect(played).toEqual(['wave'])
  sight.gesturing = false
  vi.advanceTimersByTime(700)
  expect(played).toEqual(['wave', 'nod'])
  sight.gesturing = true
  vi.advanceTimersByTime(1000)
  sight.gesturing = false
  vi.advanceTimersByTime(700)
  expect(played).toEqual(['wave', 'nod', undefined])
})

it('goes on when a gesture never begins', () => {
  start('wave', 'nod')
  vi.advanceTimersByTime(6100)
  expect(played).toEqual(['wave', 'nod'])
})

it('ends at once with the avatar’s stop, and does not begin again', () => {
  start('wave', 'nod')
  sight.gesturing = true
  vi.advanceTimersByTime(500)
  direct({ do: 'stop' })
  expect(played).toEqual(['wave', undefined])
  sight.gesturing = false
  vi.advanceTimersByTime(20000)
  expect(played).toEqual(['wave', undefined])
})

it('gives way to another order', () => {
  start('wave', 'nod')
  direct({ do: 'come' })
  vi.advanceTimersByTime(200)
  expect(played).toEqual(['wave', undefined])
})

it('plays nothing before there is a scene', () => {
  setStageStatus({ ready: false })
  start('wave')
  expect(played).toEqual([undefined])
})
