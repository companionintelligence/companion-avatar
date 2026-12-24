import type { DirectedResponse } from './scriptedReply'

const phrases = (list: string) => new RegExp(`\\b(?:${list.replace(/\s*\n\s*/g, '')})\\b`, 'i')

/** Nobody goes on after these words. With more, it is about a place: "There’s no point in living in London." */
const end = '(?=\\s*(?:[.,;!?…]|$))'

/**
 * Somebody in danger. No scene's script may answer that with a line about its room, and no language model with whatever
 * comes to it, so this comes before any of them.
 */
const answers: readonly (DirectedResponse & { said: RegExp })[] = [
  {
    said: phrases(`
      kill(?:ing)? (?:my|him|her|them)sel(?:f|ves)|
      (?:hurt|harm)(?:ing)? myself|
      cutting myself|
      self[- ]harm|
      suicid(?:e(?! squad)|al)|
      end(?:ing)? my (?:own )?life|
      tak(?:e|ing) my (?:own )?life(?! back| over| in)|
      end(?:ing)? it all|
      want(?:ed)? to die(?! of | laughing)|
      (?:don['’]?t|do not) want to (?:be alive|live any ?more|live${end})|
      wish I (?:(?:was|were) dead|(?:was|were|had) never (?:been )?born)|
      better off (?:dead|without me)|
      no (?:reason|point) (?:to|in) (?:go on living|(?:live|living|going on)(?: any ?more)?${end})
    `),
    response:
      'I’m sorry it hurts this much. I’m only a character in this app, so please talk to a person right now. ' +
      'Call your local emergency number or a crisis line, or somebody you trust.',
    emotion: 'sad'
  },
  {
    said: phrases(`
      call (?:an ambulance|the police|the fire (?:brigade|department)|911|999|112)|
      need (?:an ambulance|a doctor(?!['’]s))|
      (?:this is|it['’]?s) an emergency|
      having a (?:heart attack|stroke)|
      chest pains?|
      can(?:['’]?t|not) breathe|
      (?:not|isn['’]?t|stopped) breathing|
      can(?:['’]?t|not) stop the bleeding|
      overdos(?:e|ed|ing)|
      too many pills
    `),
    response: 'I can’t call anybody from here. Please ring your local emergency number right away.',
    emotion: 'alert'
  }
]

export const urgentReply = (message: string): DirectedResponse | undefined =>
  answers.find(({ said }) => said.test(message))
