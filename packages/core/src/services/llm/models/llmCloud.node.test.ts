import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LLMParams } from '../llmTypes'
import { llmCloud } from './llmCloud'

/** What the voice is given for one reply of the server, piece by piece. */
const spoken = async (reply: string) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ choices: [{ message: { content: reply } }] })))
  const pieces: { text: string; final: boolean }[] = []
  const result = await llmCloud({
    userMessage: 'Hi',
    interrupt: 0,
    messages: [],
    llmUrl: 'https://llm.example/v1/chat/completions',
    responseCallback: ({ text, final }: { text: string; final: boolean }) => pieces.push({ text, final })
  } as unknown as LLMParams)
  expect(result).toMatchObject({ success: true, fullResponse: reply })
  return pieces
}

describe('llmCloud', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('hands a reply to the voice in pieces that keep their mark, and says which is the last', async () => {
    expect(await spoken('Hello, world. How are you?')).toEqual([
      { text: 'Hello,', final: false },
      { text: ' world.', final: false },
      { text: ' How are you?', final: true }
    ])
  })

  it('keeps words after the last mark, and a reply without any mark', async () => {
    expect((await spoken('One! two')).map((piece) => piece.text)).toEqual(['One!', ' two'])
    expect(await spoken('no marks\nat all')).toEqual([{ text: 'no marks\nat all', final: true }])
  })
})
