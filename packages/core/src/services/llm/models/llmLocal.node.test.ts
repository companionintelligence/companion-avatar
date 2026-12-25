import type { WebWorkerMLCEngine } from '@mlc-ai/web-llm'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { llmLocal } from './llmLocal'

beforeEach(() => void vi.spyOn(console, 'log').mockImplementation(() => {}))
afterEach(() => void vi.restoreAllMocks())

it.each(['stop', 'length'])('says the end of a reply that ended with "%s"', async (finish_reason) => {
  const words = ['Bread wants time', ' and a warm corner', ', and so does', ' the dough']
  async function* stream() {
    for (const content of words) yield { choices: [{ delta: { content } }] }
    yield { choices: [{ delta: {}, finish_reason }] }
  }
  const engine = {
    chat: { completions: { create: async () => stream() } },
    getMessage: async () => words.join('')
  } as unknown as WebWorkerMLCEngine
  const responseCallback = vi.fn()
  await llmLocal({ userMessage: 'Bread?', interrupt: 1, latestInterrupt: 1, messages: [], engine, responseCallback })
  const responses = responseCallback.mock.calls.map(([response]) => response)
  expect(responses.map(({ breath }) => breath).join('')).toBe(words.join(''))
  expect(responses.at(-1).final).toBe(true)
})
