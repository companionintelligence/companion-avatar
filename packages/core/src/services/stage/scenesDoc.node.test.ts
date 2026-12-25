import { readFileSync } from 'node:fs'

import { hear, type Vocabulary } from '@ci-avatar/engine/walk'
import { describe, expect, it } from 'vitest'

import { SCENES, sceneFor } from '../../components/scene/environment/scenes'
import { characterName } from '../characters'

const guide = readFileSync(new URL('../../../../../docs/SCENES.md', import.meta.url), 'utf8')
const part = (name: string) => guide.split(new RegExp(`<!-- /?${name}\\b.*-->`))[1]
const rows = (name: string) =>
  part(name)
    .split('\n')
    .filter((line) => line.startsWith('| ') && !line.startsWith('| ---'))
    .slice(1)

const vocabulary = ({ things, seats }: (typeof SCENES)[number]['stage']): Vocabulary => ({
  it: things[0].id,
  repeat: true,
  paused: true,
  things: [
    ...things.map(({ id, label, words, use }) => ({
      id,
      words: [label.toLowerCase(), ...words],
      use: use && { on: [use.on, ...(use.onWords ?? [])], off: [use.off, ...(use.offWords ?? [])] }
    })),
    ...seats.map(({ id, label, words }) => ({ id, words: [label.toLowerCase(), ...words], seat: true }))
  ]
})

describe('docs/SCENES.md', () => {
  it('lists the scenes as they are', () => {
    const list = (words: readonly string[]) => words.join(', ')
    expect(rows('scenes')).toEqual(
      SCENES.map(({ id, label, host, stage }) =>
        [
          '| ' + label,
          '`' + id + '`',
          host ? characterName(host) : '',
          list(stage.things.map((thing) => thing.label)),
          list(stage.things.flatMap(({ use }) => (use ? [use.on] : []))),
          list(stage.seats.map((seat) => seat.label)) + ' |'
        ]
          .map((cell) => cell || ' ')
          .join(' | ')
          .replace(/ {2,}/g, ' ')
      )
    )
  })

  it('suggests only words that are understood', () => {
    const kitchen = vocabulary(sceneFor('kitchen').stage)
    const examples = rows('orders').flatMap((row) =>
      [...row.matchAll(/“([^”]+)”/g)].map(([, words]) => words)
    )
    expect(examples.length).toBeGreaterThan(40)
    const missed = examples.filter((words) => {
      const { actions, question } = hear(words, kitchen)
      return !actions.length || question
    })
    expect(missed).toEqual([])
  })
})
