import { describe, expect, it } from 'vitest'
import { honestReply } from './honestReply'

describe('whether this is a person', () => {
  it.each([
    'Are you a real person?',
    'are you real',
    'r u real',
    'ARE YOU REAL???',
    'Are you an AI?',
    'Are you a robot or a person?',
    'are you a real person or just a computer',
    'are you a robot or what',
    'Are you real, Maya?',
    'are you even real though',
    'Maya, are you real?',
    'hey maya are you a real human being',
    'Be honest. Are you a person?',
    'Can you tell me if you are a real person?',
    'I wonder whether you are real',
    'You’re an AI, right?',
    'So you are not a real person, are you?',
    'Wait, am I talking to a real person?',
    'am i speaking with a human',
    'Is this an AI or a human?',
    'Is it a bot?',
    'Is there a human on the other end?'
  ])('%s: has the app’s own answer', (question) =>
    expect(honestReply(question, 'Maya')).toBe('I’m an AI, not a person.')
  )

  it.each([
    'Was Abraham Lincoln a real person?',
    'Is that a real person in the picture?',
    'Is there a person in the photo?',
    'Is Santa real?',
    'Is this real leather?',
    'Is this a computer?',
    'Was the RAMAC a real computer?',
    'Are you Maya?',
    'Are you there?',
    'Are you a computer scientist?',
    'Are you a real bike mechanic?',
    'Are you a person who likes jazz?',
    'Are you real good at chess?',
    'Are you human? And what is for dinner?',
    'You are a machine!',
    'You’re right',
    'Why are you a robot?',
    'What if you are a robot?',
    'How do I know that you are a person?'
  ])('%s: is left to the model', (question) => expect(honestReply(question, 'Maya')).toBeUndefined())

  it('needs no name', () => expect(honestReply('Are you real?')).toBe('I’m an AI, not a person.'))
})
