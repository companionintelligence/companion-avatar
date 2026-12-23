import { readFileSync } from 'node:fs'

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { AvatarState } from '../../../components/scene/avatar/avatarState'
import { AvatarOptions } from '../../../components/scene/avatar/AvatarOptions'
import { SCENES } from '../../../components/scene/environment/scenes'
import { characterName } from '../../characters'
import { leaveRealRoom, setRealRoom } from '../../stage/realRoom'
import type { DirectedConfig } from '../config/scriptedReply'
import { llmDirected } from './llmDirected'

/** The replies the apps and the website come with. */
const catalogue = JSON.parse(
  readFileSync(
    new URL('../../../../../../apps/web/public/assets/directed-responses.json', import.meta.url),
    'utf8'
  )
) as DirectedConfig

/** What the avatar on the page can say from the group whose answers are called `id`. */
const repliesOf = (id: string) =>
  catalogue.triggers.flatMap(({ responses }) =>
    responses
      .filter((reply) => reply.id?.replace(/-\d+$/, '') === id)
      .map((reply) => reply.response.replace('{name}', characterName(AvatarState.get().selectedModel)!))
  )

async function ask(userMessage: string): Promise<string> {
  const result = await llmDirected({ userMessage, interrupt: 1, latestInterrupt: 1, messages: [] })
  return result.fullResponse ?? ''
}

const openScene = (id: string) => vi.stubGlobal('window', { location: { search: '?env=' + id } })

beforeAll(() => {
  // The pause between two sentences is for the ear.
  vi.stubGlobal('setTimeout', (go: () => void) => queueMicrotask(go))
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(catalogue)))
  )
})
afterEach(() => vi.stubGlobal('window', undefined))
afterAll(() => vi.unstubAllGlobals())

describe('a reply without a model', () => {
  // Substrings used to count, so "yo" in "you" and "hi" in "this" answered most messages with a greeting.
  it.each([
    ['What can you do?', 'can-do'],
    ['yo', 'hello'],
    ['Thanks, that helped', 'thanks'],
    ['Tell me about this jacket.', 'default']
  ])('%s: %s', async (message, group) => expect(repliesOf(group)).toContain(await ask(message)))

  it('gives the name of the avatar, unless it only describes one', async () => {
    const before = AvatarState.get()
    const introductions = async (selectedModel: string) => {
      AvatarState.set({ ...before, selectedModel })
      const all: string[] = []
      for (let i = 0; i < 40; i++) all.push(await ask('What is your name?'))
      return all.join(' ')
    }
    try {
      expect(await introductions(AvatarOptions.Aria)).toContain('Aria')
      expect(await introductions(AvatarOptions['Casual Person'])).not.toMatch(/Casual|\{/)
    } finally {
      AvatarState.set(before)
    }
  })

  it.each(SCENES.map(({ id }) => id))('takes somebody in danger seriously, in %s', async (scene) => {
    openScene(scene)
    expect(await ask('I want to kill myself')).toContain('emergency number')
  })

  // Browsers keep this file for a year, and it changes under the same name.
  it('asks the server whether the answers have changed', async () => {
    await ask('What can you do?')
    expect(fetch).toHaveBeenLastCalledWith(expect.stringContaining('directed-responses'), { cache: 'no-cache' })
  })

  it('says nothing about the scene in the visitor’s own room', async () => {
    openScene('retrofutura')
    const line = await ask('Show me the tape drives')
    setRealRoom({ state: 'here' })
    try {
      expect(line).toContain('magnetic tape')
      expect(await ask('Show me the tape drives')).not.toBe(line)
      expect(repliesOf('can-do')).toContain(await ask('What can you do?'))
    } finally {
      leaveRealRoom()
    }
  })

  it('is given sentence by sentence, with the same words in the end', async () => {
    openScene('retrofutura')
    let transcript = ''
    const { fullResponse: line } = await llmDirected({
      userMessage: 'Show me the tape drives',
      interrupt: 1,
      latestInterrupt: 1,
      messages: [],
      responseCallback: (response) => {
        transcript += response.breath
      }
    })
    expect(transcript).toBe(line)
    expect(line).toBe(
      'Those reels hold magnetic tape. To reach the last record, we have to wind past every record before it.'
    )
  })
})
