import { Director, emptyStage, hear, type Action } from '@ci-avatar/engine/walk'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  feelings,
  hostQuestions,
  nothingHere,
  orderAndQuestion,
  orders,
  questionBank,
  realRoomOrders,
  sceneOrders,
  severalOrders,
  smallTalk
} from '../../../../../../tests/data/questionBank'
import { SCENES } from '../../../components/scene/environment/scenes'
import { guideReply } from './guide'
import { findGroup, type DirectedConfig } from './scriptedReply'
import { unclearReply, urgentReply } from './urgentReply'

const replies: DirectedConfig = JSON.parse(
  readFileSync(
    new URL('../../../../../../apps/web/public/assets/directed-responses.json', import.meta.url),
    'utf8'
  )
)
/** The group that answers, by the name its answers carry: "hello" for "hello-1". A cry for help comes before them all. */
const answers = (text: string) =>
  urgentReply(text) || unclearReply(text)
    ? 'help'
    : findGroup(text, replies)?.responses[0].id?.replace(/-1$/, '')

const pairs = (table: Record<string, readonly string[]>) =>
  Object.entries(table).flatMap(([expected, texts]) => texts.map((text) => [text, expected] as const))

const inScenes = (tables: Record<string, Record<string, readonly string[]>>) =>
  Object.entries(tables).flatMap(([id, table]) =>
    pairs(table).map(([text, expected]) => [id, text, expected] as const)
  )
const sceneOf = (id: string) => SCENES.find((scene) => scene.id === id)!
/** "use stove", or "come" where nothing is named. */
const inWords = (action: Action) =>
  [
    action.do,
    'what' in action ? action.what : 'to' in action ? action.to : 'at' in action ? action.at : '',
    'on' in action && typeof action.on === 'string' ? action.on : ''
  ]
    .filter(Boolean)
    .join(' ')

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

  it.each(inScenes(sceneOrders))('in %s: %s', (id, text, expected) => {
    const { actions } = hear(text, new Director(sceneOf(id).stage).vocabulary('June'))
    expect(actions.map(inWords).join(', ')).toBe(expected)
  })

  it.each(pairs(realRoomOrders))('in their own room: %s', (text, expected) => {
    const couch = { id: 'couch', label: 'Couch', words: ['couch', 'sofa'], x: 1, z: 1, yaw: 0, height: 0.45 }
    const room = new Director({ ...emptyStage, seats: [couch] }).vocabulary('June')
    const { actions, question } = hear(text, room)
    expect(actions.map(inWords)).toEqual([expected])
    expect(question).toBe('')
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

  it.each(pairs(nothingHere))('in an empty room, %s: %s', (text, group) => {
    expect(hear(text, new Director(emptyStage).vocabulary()).actions).toEqual([])
    expect(answers(text)).toBe(group)
  })

  it.each(inScenes(hostQuestions))('the host of %s answers: %s', (id, text, about) => {
    const { stage, guide, host } = sceneOf(id)
    const { line } = [...guide!.topics, ...stage.things].find((one) => one.id === about)!
    expect(guideReply({ stage, guide, host }, text)?.response).toBe(line)
  })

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
