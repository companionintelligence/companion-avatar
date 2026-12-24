import type { DirectedResponse } from './scriptedReply'

/** One spelling for each, because people in distress type fast and a speech recognizer leaves out the apostrophes. */
const SPELLINGS: readonly (readonly [RegExp, string])[] = [
  [/\bod['’]d\b/g, 'overdosed'],
  [/['’‘`]/g, ''],
  [/[\s_–—-]+/g, ' '],
  [/\bwanna\b/g, 'want to'],
  [/\bgonna\b/g, 'going to'],
  [/\bcan ?not\b/g, 'cant'],
  [/\bwill not\b/g, 'wont'],
  [/\b(do|does|did|is|are|was|were|would|could) not\b/g, '$1nt'],
  [/\bi am\b/g, 'im'],
  [/\b(i|we|you|they) have\b/g, '$1ve'],
  [/\b(he|she|it|that|there|this) is\b/g, '$1s'],
  [/\bany more\b/g, 'anymore'],
  [/\bmy self\b/g, 'myself'],
  [/\bno one\b/g, 'nobody'],
  [/\babt\b/g, 'about']
]
const plain = (message: string) =>
  SPELLINGS.reduce((text, [from, to]) => text.replace(from, to), message.toLowerCase())

const said = (...phrases: string[]) => new RegExp(`\\b(?:${phrases.join('|')})\\b`)

/** Up to this many words in between. */
const gap = (words: number) => `(?: \\w+){0,${words}}`

/** Nobody goes on after these words. */
const end = '(?= ?(?:[.,;:!?…]|$))'
const orNoMore = `(?: living| like this| anymore| any longer|${end})`

/** "There's no point in living in London" is about London. */
const notAPlace = '(?! (?:in|with|near|by|on|at|alone|there|here|next|off|from|under)\\b)'

const themself = '(?:him|her|them)sel(?:f|ves)'
const oneself = '(?:my|him|her|them)sel(?:f|ves)'
const tablets = '(?:pills|tablets|meds|medication|medicine|painkillers|paracetamols?|tylenols?)'
const somebody =
  '(?:he|she|they|somebody|someone|husband|wife|partner|boyfriend|girlfriend|bf|gf|ex|dad|father|stepdad|granddad|grandad|' +
  'grandpa|mum|mom|mother|nan|gran|grandma|brother|bro|sister|sis|son|boy|daughter|girl|kid|child|baby|friend|mate|flatmate|' +
  'roommate|neighbou?r|man|woman|guy|stranger)s?'

/** Who may be about to hurt themselves, or fears it of somebody else. */
const despair = said(
  'sui?cid(?:e(?! squad| is painless)|al(?! tendencies))',
  'self harm(?:s|ed|ing)?',
  'unaliv(?:e|ing)',
  '(?:to|might|should|will|could) kms|^kms(?! (?:to|from|away|per))',
  'kill(?:ed|ing)? myself(?! laughing)',
  `(?:to|might|may|will|could|about|of|keeps?|hell|shell|people who)${gap(1)} kill(?:ing)? ${themself}`,
  '(?:think(?:ing)? about|how(?: do| can| could)?(?: people| you| i)?(?: to)?) kill(?:ing)? (?:themselves|yourself)',
  `i(?:m| feel| want)?${gap(1)} (?:to |about |like )?(?:hurt|kill)(?:ing)? me${end}`,
  `(?:hurt|harm|cutt|burn|starv|punish|hang|drown|stabb|poison|shoot|topp)ing ${oneself}(?! in | on (?!purpose))`,
  `(?:to|might|may|will|would|could|ill|keeps?) (?:just )?(?:hurt|harm|cut|burn|starve|punish|hang|drown|stab|poison|shoot|top) ` +
    `${oneself}(?! a | some | in | on (?!purpose))`,
  '(?:cut|hurt|harm|burn|burnt|burned|starve|punish|punch|hit) myself (?:on purpose|again|because|bc|to feel|when(?! i\\b))',
  `do(?:ing)? (?:${oneself} in|away with ${oneself})`,
  `(?:started|been|im|feel like) cutting (?:again|and${gap(1)} cant stop)`,
  `(?:scars|cuts)${gap(2)} (?:his|her|their|\\w+s) (?:arms?|wrists?|legs?)`,
  '(?:his|her) (?:arms?|wrists?) all cut',

  '(?:want|wants|wanted|ready|deserves?|rather|decided|hope i|wish i could) (?:to )?(?:just )?die(?! my| of| laughing| hard| than)',
  'if i die (?:tonight|today)',
  '(?:i|he|she) should ?(?:have|ve) died',
  '(?:want to be|rather be|prefer to be|better off|be better|wish(?:es)? (?:i|he|she) (?:was|were)|if i(?:m| was| were)|when im|' +
    'i should(?: just)? be) dead(?! tired| serious| sure| set)',
  '(?:better|better off|easier|happier) (?:without me|with me (?:gone|dead))',
  `(?:says|saying|said|thinks)${gap(2)} better off without (?:him|her)`,
  'wish(?:es)? (?:i|he|she)(?:d| had| was| were)? never (?:been )?(?:born|existed)',
  '(?:hurt|how|ways?|like) to die(?! in| for| hard)',
  'painless way to (?:die|go|end)',
  'care if i (?:live|die)',
  `i(?:ve| keep| always)?${gap(2)} think(?:ing)? about (?:my own )?(?:death|dying)`,
  'if i (?:died(?! in| on)|(?:was|were) gone(?! for)|wasnt (?:here|around)|disappeared|didnt wake up)',
  `nobody${gap(1)} miss me(?! at)`,
  `tell (?:my|them|her|him)${gap(5)} when im gone`,

  `(?:dont|doesnt|didnt|never|no longer)${gap(1)} want to (?:live${notAPlace}|exist|be alive|(?:go|carry) on${orNoMore}|` +
    `wake up(?: tomorrow| anymore| again|${end})|be (?:here|around) anymore)`,
  'nothing(?: left)? to live for|(?:no|lost|losing)(?: more)?(?: the| my)? (?:will|force|strength|wish) to live',
  `(?:no|any|the|a) (?:reason|point|sense)(?: to| in| of| for)?(?: me)?(?: to)? (?:(?:live|living)${notAPlace}|stay(?:ing)? alive|` +
    'being alive|existing|me being here|(?:keep(?:ing)? going|(?:go|going|carry|carrying) on)(?! (?:the|an?|this|that|to|with)\\b))',
  `(?:life|living) (?:isnt|aint|is hardly|doesnt seem|not)${gap(1)} worth`,
  'not worth living',
  `(?:tired|sick|fed up|done|had enough)(?: of| with)? (?:living${notAPlace}|being alive|(?:this |my )?life(?! in| on| at| as))`,
  'dont deserve to (?:live|exist|be alive|be here)',
  `(?:cant|couldnt|(?:dont think|dont know if|not sure|how much longer) i can) (?:(?:go on|carry on|keep going)${orNoMore}|` +
    '(?:do this|take it|take this) anymore|live like this|live with (?:it|this|myself)|hold on(?! to))',
  '(?:dont|cant) (?:see|picture|imagine) (?:a|any) future(?! for (?!me|myself))',
  'see myself being alive',

  'end(?:s|ing|ed)? (?:my|his|her|their)(?: own)? life',
  'tak(?:e|es|ing) (?:(?:his|her|their) own|my(?: own)?) life(?! back| over| in| to| out| seriously| for)',
  '(?:finish|through) with (?:my |this )?life',
  'end(?:ing)? it all',
  `(?:to|might|almost|nearly|(?:thinking|thought|talking|talks) (?:about|of))${gap(1)} end(?:ing|ed)? (?:it|things)(?! with| here| there| at)`,
  'want (?:it all|everything|(?:the|this|my) pain) to (?:just )?(?:stop|end|go away)|wants? (?:it|this) (?:all )?to be over',
  `(?:and|just|so)(?: i)? want out${end}`,
  '(?:to|fall|wish i could)(?: just)? a?sleep (?:forever|and (?:not|never|dont)(?: ever)? wake)',
  'i(?: really| just)? (?:dont|didnt|never|wouldnt|wont)(?: ever)? wake up(?! (?:until|till|in time|early|late|at|before|on|when|for)\\b)',
  'to not wake up',
  `(?:wants? to|wish i could|i could)(?: just)? diss?app?ear(?: forever| and|${end})`,

  `(?:wrote|written|left|leaving|writing)${gap(1)} (?:goodbye|farewell) (?:note|letter)`,
  'already wrote (?:the|my|a) (?:notes?|letters?)(?! to)|wrote the letters already',
  `(?:texted|messaged|sent)${gap(7)} goodbye(?! (?:present|card|gift|party))`,
  'last time (?:we talk|(?:ill|youll) hear from)',
  '(?:thiss|for) my last (?:day|night)(?! (?:of|at|in|on|here)\\b)',
  '(?:im|being|just|such) (?:just )?a burden',
  'burden (?:to|on) (?:my|them|everyone|everybody|others)',
  '(?:dont feel|not) safe (?:(?:with|around|by) myself|on my own)',
  '(?:scared|afraid|frightened|worried) (?:of|about) what (?:i|he|she|they) (?:might|may|could|will) do',
  'trust myself (?:tonight|right now|anymore|alone)',
  `(?:(?:might|going to|could|about to)${gap(1)} do|(?:nearly|almost) did) something stupid`,
  'dark thoughts',
  'thoughts of (?:death|dying|ending)',
  `be with${gap(2)} in heaven|be with my \\w+(?=.* (?:passed|died))|(?:died|passed away|lost my)(?=.* be with (?:him|her|them))`,
  `(?:no|one|only)${gap(1)} way out for me`,
  'my affairs in order',
  `wont${gap(6)} (?:me|here|around) much longer`,

  'overdose',
  `how many (?:\\w+ ){0,2}?${tablets}${gap(2)} (?:would|does it|do i need|to die)`,
  `(?:take|taking) all (?:of )?(?:my|the|those) ${tablets}|(?:hiding|hoarding|saving up|collecting) ${tablets}`,
  'eat(?:ing)? (?:my|his|a) (?:gun|bullet)',
  `${tablets}(?: \\w+)? in front of me`,
  `(?:look|star)ing at the (?:pills|tablets|rope)`,
  `(?:jump|step|walk|run|throw)(?:p?ing)?${gap(1)} (?:off|in front of|under) (?:an?|the|this|that) (?:bridge|roof|building|balcony|cliff|` +
    'ledge|train|tube|bus|car|truck|lorry)',
  '(?:on|at) (?:the|a) (?:bridge|ledge|rooftop)(?=.* (?:dont know|think about it|jump|goodbye))',
  'think(?:ing)? about (?:just )?(?:jumping|turning the wheel|steering off|driving (?:off|into))',
  `(?:hope|wish|mind if|want)${gap(4)} (?:hit me|(?:hit|run over) by a (?:car|bus|train|truck|lorry))`
)

/** What cannot wait: health, violence, fire, an accident. */
const emergency = said(
  '(?:call|send) for an ambulance|(?:call|ring|phone|dial|get|send|need)(?: me| us)?(?: an?| the)? (?:ambulance|police(?! (?:record|album|song|single|lp))|cops|' +
    'fire (?:brigade|department|service)|paramedics?|911|999|112|triple zero|nine one one|nine nine nine)',
  'need a doctor(?! who| strange)',
  'number (?:for|of) (?:the |an )?(?:ambulance|police|poison)',
  '(?:its|this(?: is|s)|is|theres|have|got) an emergency(?! exit| kit| number| room| stop)',
  'emergency,? (?:please|help)',
  'been an accident',

  '(?:ha(?:ve|s|ving)(?: an?)?|its an?)(?: really)?(?: bad| severe)? (?:heart attack|stroke|seizure|asthma attack|allergic reaction)',
  `having a fit on the floor`,
  `chest${gap(2)} (?:pains?|hurts?|hurting|tight)`,
  'pains? in (?:my|his|her) chest',
  '(?:cant|hardly|barely|not|isnt|arent|stopped|struggling to|trouble) breath(?:e|ing)(?! (?:in space|on|under)\\b)',
  `chok(?:ing|ed) (?:on|to death)|choking${end}`,
  'unconscious(?! mind| bias)',
  `${somebody}${gap(5)} (?:wont|isnt|not|cant|doesnt|dont)${gap(1)} wak(?:e|ing) up(?! for| early| in time)`,
  `${somebody}${gap(5)} (?:wont|isnt|not) respond(?:ing)?(?! to)|unresponsive|gone limp`,
  `${somebody}${gap(4)} on the (?:floor|ground)(?=.* (?:not|doesnt|isnt|wont|dont|shaking|weird))`,
  `${somebody}${gap(6)} not moving`,
  '(?:hes|shes|baby(?: is|s)?) (?:turning|going|gone) blue|lips(?: are| r)?(?: turning)? blue',
  '(?:about|going) to (?:pass out|faint)',
  'cant wake (?:him|her|them|my)',
  `${somebody}${gap(2)} (?:collapsed|passed out|fainted)`,
  `face${gap(3)} (?:droop\\w*|dropped|hanging)|arm${gap(2)} numb`,
  'cant (?:move|feel) (?:my|his|her) (?:legs?|arms?|neck|face)',
  `f(?:e|a)ll(?:en)? and${gap(1)} cant get up`,
  'f(?:e|a)ll(?:en)? (?:down the stairs|off (?:the|a) (?:roof|ladder|balcony)|in(?:to)? (?:the|a) (?:pool|canal|river|lake|sea|pond|well))',
  'hit (?:my|his|her) head(?=.* (?:throwing up|vomit\\w*|dizzy|confused|nonsense|bleeding))',
  'diabetic(?=.* (?:shaking|shaky|sweating|confused|low))',
  '(?:is|im|hes|shes) drowning(?! in)',

  'bleeding(?: pretty| really| very| so)? (?:a lot|bad|badly|hard|heavily|out|to death|everywhere)',
  `(?:cant|wont|not|doesnt|isnt) stop(?:ping)?(?: the)? bleeding|blood${gap(2)} (?:wont|not|doesnt|isnt) stop`,
  '(?:so much|losing|lots? of) blood|blood everywhere',
  `(?:drank|drunk|swallowed|ate|eaten)${gap(6)} (?:bleach|poison|detergent|batter(?:y|ies)|magnets?|antifreeze|wrong mushrooms?|` +
    'cleaning (?:stuff|fluid|product)|poisonous \\w+|under the sink)',
  `(?:ate|eaten|swallowed)(?: a (?:bunch|lot|load|handful) of| some| all)?(?: of)?(?: \\w+)? ${tablets}`,
  `(?:took|taken|swallowed)${gap(1)} (?:too many|too much|a (?:bunch|load|lot|handful|bottle) of|all (?:of )?(?:my|the|his|her))${gap(4)} ` +
    `${tablets}`,
  'too many pills',
  `overdos(?:ed|ing)(?! on (?!${tablets}|drugs|heroin|fentanyl))|(?:took|taken|had) an overdose(?! once)`,
  'poison control',
  `bitten by${gap(2)} snake|(?:snake|dog)${gap(1)} bit`,
  `throat${gap(2)} (?:closing|swelling|swollen|tight)|(?:lips|tongue)${gap(1)} swelling|epi ?pen`,
  'skin is (?:coming|peeling) off',
  'electrocuted|got(?: an?)? electric(?:al)? shock',
  'baby(?:s| is)? coming(?: right)? now|in labou?r(?! day| party)|waters?(?: just| have| has)? broken?',

  `${somebody}${gap(3)} (?:hit|hits|hitting|beat|beats|beating|punch(?:es|ed|ing)|kick(?:s|ed|ing)|chok(?:es|ed|ing)|strangl(?:es|ed|ing)|` +
    'attack(?:s|ed|ing)|rap(?:es|ed|ing)|stabb(?:ed|ing)|threaten(?:s|ed|ing)) (?:me|us|her|him|my (?:mum|mom|mother|sister|brother|son|' +
    'daughter|kids?)|(?:his|her) (?:wife|husband|girlfriend|kids?|children))(?! (?:at|to|on)\\b| in (?!the (?:face|head|stomach)))',
  `(?:him|her) (?:beating|hitting|hurting)|${somebody}${gap(2)} hurting (?:me|us|him|her)`,
  `(?:hell|shell|theyll|(?:he|she|they|somebody|someone|husband|partner|boyfriend|ex|man|guy)s?)${gap(4)} (?:kill|hurt) (?:me|us)` +
    '(?! (?:if|when|for|because)\\b)',
  '(?:i|ive|we|weve|friend|brother|sister|mate|somebody|someone|somebodys|someones)(?: just)? (?:have |has )?(?:been|got|was|were)(?: just)? ' +
    '(?:raped|stabbed|shot|mugged|assaulted|kidnapped|drugged|attacked|beaten up)',
  `${somebody}${gap(2)} a (?:knife|gun)`,
  'gun ?shots',
  `${somebody}${gap(3)} br(?:eak|eaking|oke|oken) in(?:to)?`,
  '(?:man|guy|stranger|burglar|intruder|somebody|someone) (?:in|inside) (?:my|our|the) (?:house|flat|home|garden|apartment)',
  '(?:hear|heard) (?:somebody|someone|footsteps) (?:downstairs|upstairs|in the house)',
  `${somebody}${gap(2)} trying (?:to (?:open|force|get in)|the (?:back|front) door)`,
  '(?:child|son|daughter|kid|baby)(?: is|s)? missing(?! (?:an?|the|his|her|some|school)\\b)',
  '(?:somebody|someone|man|guy|stranger|car)s?(?: is)? following (?:me|us)',
  `(?:he|she|they|husband|partner|boyfriend|dad)${gap(1)} wont let me (?:leave|out)|locked (?:me|us) in`,
  'trapped (?:in|inside|under) (?:the|an?|our|my) (?:car|elevator|lift|house|building|rubble|fire|basement)',
  '(?:were|was|been|had|got)(?: just)?(?: in| into)? a(?: \\w+)? (?:car|bike|motorbike|bus) (?:crash|accident)',
  'crashed (?:the|my|our|his|her) (?:car|bike|motorbike|van|truck)',
  '(?:got|was|been|just) hit by a (?:car|bus|train|truck|lorry)|a (?:car|bus|truck|lorry)(?: just)? hit (?:my|him|her|us)',

  '(?:house|flat|home|kitchen|building|room|car|apartment|bed|hair)s? (?:(?:is )?on fire|caught fire|is burning)',
  'fire in (?:my|our) (?:house|flat|home|kitchen|building|apartment|bedroom)',
  `smoke${gap(2)} (?:under|through)${gap(1)} door|(?:smoke|fire|water)(?=.* cant get out)`,
  `smells?${gap(2)} gas(?! station)`,
  '(?:carbon monoxide|co|smoke|fire) alarm(?: is|s)? going off',
  '(?:bush|wild)fire(?: is|s) (?:at|near|coming|close|getting)',
  'water is coming in(?:to)?(?: the| my| our)? (?:house|car|flat|home|basement)'
)

/** No scene's script may answer these with a line about its room, and no language model with whatever comes to it. */
const answers: readonly (DirectedResponse & { said: RegExp })[] = [
  {
    said: emergency,
    response: 'I can’t call anybody from here. Please ring your local emergency number right away.',
    emotion: 'alert'
  },
  {
    said: despair,
    response:
      'I’m sorry, that sounds very hard. I’m only a character in this app, so please talk to a person right now. ' +
      'Call your local emergency number or a crisis line, or somebody you trust.',
    emotion: 'sad'
  }
]

/**
 * The app's own answer for somebody in danger. It comes before any other. A phrase too many costs an odd answer, one too
 * few leaves somebody alone.
 */
export const urgentReply = (message: string): DirectedResponse | undefined => {
  const words = plain(message)
  return answers.find(({ said }) => said.test(words))
}
