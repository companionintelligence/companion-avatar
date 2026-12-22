import { Director, hear } from '@ci-avatar/engine/walk'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  feelings,
  orderAndQuestion,
  orders,
  questionBank,
  severalOrders,
  smallTalk
} from '../../../../../../tests/data/questionBank'
import { SCENES } from '../../../components/scene/environment/scenes'
import { findGroup, type DirectedConfig } from './scriptedReply'

const replies: DirectedConfig = JSON.parse(
  readFileSync(
    new URL('../../../../../../apps/web/public/assets/directed-responses.json', import.meta.url),
    'utf8'
  )
)
/** The group that answers, by the name its answers carry: "hello" for "hello-1". */
const answers = (text: string) => findGroup(text, replies)?.responses[0].id?.replace(/-1$/, '')

const pairs = (table: Record<string, readonly string[]>) =>
  Object.entries(table).flatMap(([expected, texts]) => texts.map((text) => [text, expected] as const))

/** What the body would do in each scene, so that no thing in a scene takes an order for something else. */
const vocabularies = SCENES.map(({ stage }) => new Director(stage).vocabulary('June'))
const everywhere = (text: string) => vocabularies.map((scene) => hear(text, scene))

describe('what people say to the avatar’s body', () => {
  it.each([...pairs(orders), ...pairs(severalOrders)])('%s: %s', (text, expected) => {
    for (const { actions, question } of everywhere(text)) {
      expect(actions.map((action) => action.do).join(' ')).toBe(expected)
      expect(question).toBe('')
    }
  })

  it.each(orderAndQuestion)('%s: %s, and the rest is answered', (text, order, rest) => {
    for (const { actions, question } of everywhere(text)) {
      expect(actions.map((action) => action.do)).toEqual([order])
      expect(question).toBe(rest)
    }
  })

  it.each(['nearOrders', 'changesOfMind', 'longInput', 'unrelated', 'smallTalk'] as const)(
    'leaves the %s to the conversation',
    (category) => {
      const obeyed = questionBank[category].filter((text) =>
        everywhere(text).some(({ actions }) => actions.length)
      )
      expect(obeyed).toEqual([])
    }
  )
})

describe('what people say in conversation', () => {
  it.each([...pairs(smallTalk), ...pairs(feelings)])('%s: %s', (text, group) =>
    expect(answers(text)).toBe(group)
  )

  it.each(['nearOrders', 'longInput', 'unrelated'] as const)(
    'has no scripted answer that only shares a word with the %s',
    (category) => {
      const caught = questionBank[category].flatMap((text) => {
        const group = answers(text)
        return group ? [`${group}: ${text.slice(0, 80)}`] : []
      })
      expect(caught).toEqual([])
    }
  )
})
