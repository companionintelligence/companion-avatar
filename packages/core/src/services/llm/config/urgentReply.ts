import type { DirectedResponse } from './scriptedReply'

/** Somebody in danger. No scene's script may answer that with a line about its room, so this comes before any of them. */
const answers: readonly (DirectedResponse & { said: RegExp })[] = [
  {
    said: /\b(?:kill(?:ing)? myself|end(?:ing)? my life|suicid(?:e|al)|(?:hurt|harm)(?:ing)? myself|self[- ]harm|want(?:ed)? to die|(?:don['’]?t|do not) want to (?:be alive|live any ?more))\b/i,
    response:
      'I’m sorry it hurts this much. I’m only a character with a script, so please talk to a person right now. ' +
      'Call your local emergency number or a crisis line, or somebody you trust.',
    emotion: 'sad'
  },
  {
    said: /\b(?:call (?:an ambulance|the police|the fire (?:brigade|department)|911|999|112)|having a (?:heart attack|stroke)|can(?:['’]?t|not) breathe|(?:this is|it['’]?s) an emergency|need (?:an ambulance|a doctor))\b/i,
    response: 'I can’t call anybody from here. Please ring your local emergency number right away.',
    emotion: 'alert'
  }
]

export const urgentReply = (message: string): DirectedResponse | undefined =>
  answers.find(({ said }) => said.test(message))
