import { describe, expect, it } from 'vitest'

import { microphoneProblem } from './microphoneProblem'

describe('microphoneProblem', () => {
  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'missing'],
    ['OverconstrainedError', 'missing'],
    ['NotReadableError', 'failed']
  ])('reads a %s as %s', (name, problem) => {
    expect(microphoneProblem(Object.assign(new Error('refused'), { name }))).toBe(problem)
  })

  it.each([new Error('no model'), 'broken', null, undefined])('reads %s as a failure', (error) => {
    expect(microphoneProblem(error)).toBe('failed')
  })
})
