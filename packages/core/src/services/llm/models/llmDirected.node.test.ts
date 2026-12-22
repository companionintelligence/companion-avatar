import { readFileSync } from 'node:fs'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { EMOTIONS } from '../../emote/emoteTypes'
import { llmDirected, type DirectedConfig } from './llmDirected'

/** The catalogue the apps and the website ship for demo mode. */
const catalogue = JSON.parse(
  readFileSync(new URL('../../../../../../apps/web/public/assets/directed-responses.json', import.meta.url), 'utf8')
) as DirectedConfig

/** The ids of the group whose triggers include `trigger`, as the replies that group can give. */
const repliesFor = (trigger: string) =>
  catalogue.triggers.find((group) => group.triggers?.includes(trigger))!.responses.map((reply) => reply.response)

async function ask(userMessage: string): Promise<string> {
  const result = await llmDirected({ userMessage, interrupt: 1, latestInterrupt: 1, messages: [] })
  // The first sentence identifies the reply group.
  return result.fullResponse ?? ''
}

const startsWithOneOf = (replies: string[]) => (said: string) =>
  replies.some((reply) => said.startsWith(reply.match(/^[^.!?]+[.!?]+/)![0]))

beforeAll(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(catalogue))))
})

afterAll(() => vi.unstubAllGlobals())

describe('the demo’s scripted replies', () => {
  // Substrings used to count, so "yo" in "you" and "hi" in "this" answered most messages with a greeting.
  it.each([
    ['What can you do?', 'can you'],
    ['Hello', 'hello'],
    ['yo', 'yo'],
    ['Thanks, that helped', 'thanks']
  ])('matches %s by whole words', async (message, trigger) => {
    await expect(ask(message)).resolves.toSatisfy(startsWithOneOf(repliesFor(trigger)))
  })

  it('falls back to the default replies when nothing matches', async () => {
    await expect(ask('Tell me about this jacket.')).resolves.toSatisfy(startsWithOneOf(repliesFor('default')))
  })

  // App Review reads "demo" as a beta build (guideline 2.2). The replies say they are scripted instead.
  it('never calls the app a demo', () => {
    const everything = catalogue.triggers.flatMap((group) => group.responses.map((reply) => reply.response))
    expect(everything.filter((reply) => /demo/i.test(reply))).toEqual([])
  })

  it.each(['web', 'vision-pro'])('are each said with a face the avatar has, in %s', (app) => {
    const file = new URL(`../../../../../../apps/${app}/public/assets/directed-responses.json`, import.meta.url)
    const { triggers } = JSON.parse(readFileSync(file, 'utf8')) as DirectedConfig
    const replies = triggers.flatMap((group) => group.responses)
    expect(replies.length).toBeGreaterThan(50)
    expect(replies.filter((reply) => !EMOTIONS.includes(reply.emotion!))).toEqual([])
  })

  it('never claims a model is on its way', () => {
    const everything = catalogue.triggers.flatMap((group) => group.responses.map((reply) => reply.response)).join(' ')
    expect(everything).not.toMatch(/loading|still thinking|I'm your AI|AI assistant/i)
  })
})


it('plays the tour without contacting a server and preserves sentence punctuation', async () => {
  vi.stubGlobal('window', {location:{search:'?env=retrofutura'}})
  try {
    let transcript = ''
    const { fullResponse: line } = await llmDirected({
      userMessage: 'Show me the tape drives', interrupt: 1, latestInterrupt: 1, messages: [],
      responseCallback: response => { transcript += response.breath }
    })
    expect(transcript).toBe(line)
    expect(line).toBe('Those reels hold magnetic tape. To reach the last record, we have to wind past every record before it.')
  } finally {
    vi.unstubAllGlobals()
  }
})
