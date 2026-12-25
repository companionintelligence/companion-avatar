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
    'Is it a real person?',
    'Is it a person or a bot?',
    'Is it a human typing this?',
    'Is there a human on the other end?',
    'Is it a human on the other end?',
    'So you are human?',
    'Oh, so you’re not a real person?',
    'Are you a real woman?',
    'Are you a man or a machine?',
    'Is a human typing this?',
    'Is someone writing these?',
    'Can you prove you are human?',
    'Promise me that you are not a robot',
    'You’re real, aren’t you?',
    'Is Maya a real person?',
    'is maya real'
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
    'So you are human.',
    'Are you a man of few words?',
    'Are you a woman?',
    'Is a person or a machine better at chess?',
    'Is someone talking to June?',
    'Is Maya there?',
    'Is Maya a real name?',
    'Can you prove that 2 plus 2 is 4?',
    'You’re right',
    'Why are you a robot?',
    'What if you are a robot?',
    'How do I know that you are a person?',
    // Asked in a guessing game.
    'Is it a person?',
    'Is it a person or a place?',
    'I like you even if you are a robot',
    'I don’t mind if you are an AI',
    'I do not care whether you are real'
  ])('%s: is left to the model', (question) => expect(honestReply(question, 'Maya')).toBeUndefined())

  it('needs no name', () => expect(honestReply('Are you real?')).toBe('I’m an AI, not a person.'))
})
