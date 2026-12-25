/**
 * What people say to anybody they meet, by the kind of answer it wants. `guide.ts` gives the answers. Short forms and
 * slips need no phrase of their own. Anything may follow a phrase that ends in "…", and "… died …" may be said anywhere.
 * "^see you" counts only where no words such as "I can" lead into it.
 */
const phrases = {
  hello: `hi, hello, hey, hiya, good morning, morning, good afternoon, good evening, is anybody here, is anyone here,
    are you there, there you are, i can see you, i see you, nice to see you, good to see you, happy to see you,
    glad to see you, great to see you, lovely to see you, my name is …, where are we, where am i, what is this place, what is this room,
    what kind of place is this, tell me about this place, where do we start, where shall we start`,
  who: `who are you, who is, who am i talking to, what is your name, your name, what are you called,
    tell me about yourself, introduce yourself, what do you do, what is your job, what are you doing,
    what are you up to, do you work here, are you the …, is this your …, whose …, where are you`,
  how: `how are you, how are you doing, how are you feeling, how do you do, how do you feel, how are things,
    how is it going, how is life, how have you been, how was your day, how is your day, what is up, what is new,
    are you okay, are you all right, are you well, are you happy, are you tired, are you bored, are you busy,
    are you lonely, do you get bored, do you get lonely, do you like it here, do you like your …,
    do you like working here, do you enjoy …, did you have a nice …, did you have a good …`,
  real: `are you real, is this real, is any of this real, is that true, is it true, really, seriously, are you serious,
    what are you, are you human, are you alive, are you a …, are you an …, are you ai, is this ai, are you chatgpt,
    are you scripted, is this scripted, are you recorded, is this recorded, is this a recording,
    is that your real voice, how do you work, who made you, who made this, who built you, who created you,
    who programmed you, who wrote this, who taught you …, how did you …, how long have you …, can you hear me,
    can you see me, can you understand me, ^are you listening, do you know me, do you remember …, can you remember …,
    will you remember …, have we met, have we met before, how old are you, when were you born, where are you from,
    where do you come from, where do you live, do you live here, are you married, do you have a family,
    do you have children, do you have kids, do you have friends, do you have feelings, do you sleep, do you dream`,
  thanks: `thanks, thank you, cheers, thanks for …, thank you for …, nice to meet you, pleased to meet you,
    i love you, i like you, i like it, i love it, i like this, i love this, i like your …, i love your …,
    i am loving …, ^you have a nice …, ^you have a good …, ^you have a great …, ^you have a lovely …,
    you are kind, you are funny, you are nice, you are great, you are the best, you look great, well done, good job,
    nice work, nice, great, lovely, beautiful, wonderful, amazing, awesome, brilliant, excellent, perfect, fantastic,
    impressive, not bad, what a lovely …, what a nice …, what a beautiful …, what a great …, great tour, good tour,
    nice tour, lovely tour, wonderful tour, great show, great help, nice move, nice moves, great moves, nice walk,
    great music, nice music, lovely music, nice song, nice lights, nice drink, ^you have a beautiful …`,
  bye: `bye, goodbye, bye bye, ^good night …, goodnight, ^see you …, see you later, see you soon, see you around,
    catch you later, ^take care, i have to go, i need to go, i must go, i have got to go, got to go, gotta go,
    i am leaving, i am off, that is all, ^have a nice …, ^have a good …, ^have a great …, ^have a lovely …,
    have a good morning, have a good afternoon, have a good evening, have a good night, have a nice day,
    have a good day, ^you have a nice day, ^you have a good day, ^you have a good one, … phone is dying …,
    … phone died …, … battery is dying …, … battery died …, … laptop is dying …, … laptop died …`,
  help: `help, help me, i need help, what can you do, what can i do, what can we do, what can i ask, what can i ask you,
    what can i see, what can you tell me, what should i do, what should i ask, what should i say, what do i do,
    what now, what next, what is here, what is there, what else is here, what do you have, what is this, what is that,
    what is that over there, what is that behind you, what is behind you, what do you know, what do you mean,
    how does this work, how do i start, how do i use this, how do i talk to you, i do not understand,
    i do not get it, i am confused, i am lost, i am bored, any ideas`,
  yes: `yes, yeah, yep, yes please, sure, okay, alright, all right, fine, good, please, please do, of course, why not,
    go on, go ahead, sounds good, good idea, i would love to, that would be nice, both, either, you choose, you decide,
    surprise me, i am ready, i see, i know, i understand, got it, wow, cool, funny, haha, interesting, good to know,
    i do not know, i do not mind, more, tell me more, tell me something, tell me something interesting,
    tell me something else, what else, anything else, something else, and then, then what, your favourite thing`,
  no: `no, nope, nah, no thanks, no thank you, not now, not yet, not really, not today, maybe later, later, just looking,
    just looking around, i am just looking, i am just looking around, nothing, never mind, sorry, i am sorry,
    one moment, just a moment, just a second, let me think, you are welcome, you are very welcome, no problem,
    no worries, my pleasure, do not mention it, any time, anytime`,
  again: `again, say that again, say it again, can you say that again, repeat that, repeat it, can you repeat that,
    what did you say, what was that, come again, pardon, excuse me, huh, i did not catch that, i did not hear you,
    i did not hear that, i missed that`,
  joke: `joke, tell me a joke, tell us a joke, do you know any jokes, know any jokes, another joke, make me laugh,
    say something funny, tell me something funny`,
  sing: `sing, sing a song, sing me a song, sing something, sing for me, can you sing, can you whistle, whistle`,
  sad: `i am sad, i feel sad, i am lonely, i feel lonely, i am unhappy, i am depressed, i feel down, i feel awful,
    i feel terrible, i do not feel well, i do not feel good, i am not feeling well, i am not feeling good,
    i am not okay, i am upset, i am scared, i am worried, bad day, i want to cry, … died …, … passed away …,
    … is dying …, … funeral …, … has cancer …, … have cancer …, … lost my job …, … broke up with me …,
    … girlfriend left me …, … boyfriend left me …, … wife left me …, … husband left me …`
}

export type Kind = keyof typeof phrases

export const smallTalk = {
  triggers: Object.entries(phrases).map(([kind, all]) => ({
    kind: kind as Kind,
    triggers: all.split(/,\s+/)
  }))
}
