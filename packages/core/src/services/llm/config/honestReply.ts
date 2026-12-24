import { plain } from './scriptedReply'

const really = '(?: (?:really|actually|even|just|also|maybe))*'
const real = '(?:(?:real|actual|living|live) )*'
const kind =
  `(?:an? |another )?${real}` +
  '(?:real|alive|person|human(?: being)?|ai|robot|bot|chat ?bot|computer|machine|program)'

/** A few words may come before the question, such as "Hey, wait", and next to nothing after it. */
const asked = new RegExp(
  '^(?!(?:why|how|when|since|what|where|who) )(?:\\w+ ){0,4}?' +
    `(?:(?:are you|(?:if|whether) you are)${really} ${kind}|` +
    `you are(?: not)?${really} ${kind} (?:are you(?: not)?|right|correct)|` +
    `am i${really} (?:talking|speaking|chatting|writing|typing) (?:to|with) ${kind}|` +
    `is (?:this|it|there)${really} (?:an?|any) ${real}(?:person|human(?: being)?|ai|bot|chat ?bot))` +
    '(?: (?:there|here|typing|answering|talking|behind this|on the other (?:end|side)))*' +
    `(?: or${really} (?:not|what|${kind}))*(?: (?:then|though|too|now))?$`
)

/**
 * The app's own answer to whether this is a person, for when a model is connected. The smallest cannot be trusted with
 * it. Told to be honest, they still claimed to be one now and then. Told the words to use, they had them for Abraham
 * Lincoln as well: "No, I’m an AI." `name` is what the avatar answers to.
 */
export const honestReply = (message: string, name = ''): string | undefined => {
  const words = ` ${plain(message)} `.replace(name ? ` ${plain(name)} ` : /^$/, ' ').trim()
  return asked.test(words) ? 'I’m an AI, not a person.' : undefined
}
