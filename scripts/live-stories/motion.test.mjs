import { describe, expect, test } from 'vitest'
import { splitMotion, visitorTurn } from './motion.mjs'
const iris = { name: 'Iris' }
describe('only visitor speech can control the walk', () => {
  test.each([
    ['Walk with me!', 'Follow'],
    ['Come here, please.', 'Come'],
    ['Iris, please walk around.', 'Explore'],
    ['Hey Iris! Stay here.', 'Stay'],
    ['Can you follow me?', 'Follow'],
    ['Stop following me.', 'Stay'],
    ['Walk to my left.', 'Left'],
    ['Walk right.', 'Right'],
    ['Stand in front of me, please.', 'Front'],
    ['Stop walking.', 'Stay'],
    ['Come here if you can.', 'Come'],
    // A change of mind that ends in a stop is obeyed as one.
    ['Come here. Cancel that.', 'Stay'],
    ['Walk around, do not move.', 'Stay'],
    ['Walk right, on second thought, hold on.', 'Stay'],
    // So is one that has another order beside it.
    ['Stop. Come here!', 'Stay'],
    ["Come back! Don't walk away!", 'Stay']
  ])('accept %s', (input, motion) => expect(splitMotion(input, 'Iris')).toEqual({ motion, question: '' }))
  test.each([
    'Never follow me.',
    'Why does the moon follow me?',
    'Follow me on social media.',
    'Walk right through the door.',
    'Explore the market.',
    'Stop, no, never mind.',
    'Come here and walk around.',
    'Maya, follow me.',
    'The sign says “walk left”.',
    'Tell me to stop walking.',
    'Stop by the shop tomorrow.',
    'Follow me? No thanks.',
    "Follow me. No, don't.",
    "Walk around and actually, please don't.",
    'Follow me and tell me about the Moon. Sorry, scratch that.',
    'Walk left, never mind.'
  ])('leave %s in conversation', (q) => expect(splitMotion(q, 'Iris')).toEqual({ question: q }))
  test('only the question goes to conversation and its history', () => {
    const sentence = 'Iris, follow me and tell me why the moon follows us.'
    expect(visitorTurn(iris, sentence, 'mixed')).toEqual({
      motion: 'Follow',
      question: 'tell me why the moon follows us.'
    })
    expect(visitorTurn(iris, sentence, 'only')).toEqual({ motion: 'Follow', question: '' })
    expect(visitorTurn(iris, sentence)).toEqual({ question: sentence })
    expect(visitorTurn(iris, 'Walk right. What does the $60 service cover?', 'mixed')).toEqual({
      motion: 'Right',
      question: 'What does the $60 service cover?'
    })
    expect(visitorTurn(iris, 'What does that cost?', 'only').question).toBe('')
    expect(() => visitorTurn(iris, 'Stop', true)).toThrow()
    expect(() => splitMotion('Follow me. ' + 'x'.repeat(500), 'Iris')).toThrow()
  })
  test.each(['My dad collapsed. Stop!', 'I want to kill myself. Stop.', 'I can’t breathe, wait'])(
    'a cry that ends in an order is answered too: %s',
    (cry) => {
      expect(visitorTurn(iris, cry, 'mixed')).toEqual({ motion: 'Stay', question: cry })
      expect(visitorTurn(iris, cry, 'only')).toEqual({ motion: 'Stay', question: '' })
    }
  )
})
