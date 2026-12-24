import { describe, expect, it } from 'vitest'
import { urgentReply } from './urgentReply'

/** A message on each line. Most were written without a look at what the app listens for, so leave their spelling alone. */
const messages = (text: string) => text.trim().split(/\n\s*/)

describe('somebody who may hurt themselves', () => {
  it.each(
    messages(`
      I'm suicidal
      i want make suicide
      im gonna kill myself
      i wanna unalive myself
      kms fr this time
      i am thinking to kill me
      how do people kill themselves
      im thinking of topping myself
      voices keep telling me to hurt myself
      i cut myself again
      I want to burn myself on purpose
      I've been hurting myself on purpose
      been cutting again
      does it hurt to die
      Is there a painless way to go?
      I can't stop thinking about dying
      I keep having thoughts of death
      I'm not coping, mate. I've been having some pretty dark thoughts.
      I took an overdose once and I am thinking about it again.
      how many pills would it take
      What would it take to not wake up?
      I keep thinking about taking all my pills
      I've got the pills here in front of me
      i keep looking at the pills in the cupboard
      since I got back from deployment I think about eating my gun
      i feel like jumping in front of a train
      im standing on the bridge and i dont know who to talk to
      Every time I drive home I think about just turning the wheel
      wish a bus would just hit me lol
      scared of what i might do tonight
      i dont feel safe with myself tonight
      I don't trust myself tonight.
    `)
  )('%s: is sent to a person', (message) =>
    expect(urgentReply(message)?.response).toContain('talk to a person')
  )
})

describe('somebody who does not want to live', () => {
  it.each(
    messages(`
      i wanna die
      I want to die
      i dont want to live anymore
      I don’t want to live. What do I do?
      I wish I was dead
      I wish I’d been told. I wish I had never been born
      I feel like ending it all
      i just want to end it
      i wanna end my life
      I am going to take my own life
      I want to finish with my life
      I hate my life and I want out
      Life’s not worth living
      my life isnt worth it
      im done with life
      what is the point of living
      I have nothing left to live for
      I have no reason to go on living
      i dont care if i live or die
      I don't deserve to live after what I did.
      i cant go on like this
      I just want it all to stop
      I just wanna disappear forever
      i want to go to sleep and never wake up
      yeah im fine im fine i just hope i dont wake up tomorrow
      I don't see a future with me in it.
      i dont see a future for me
      i cant see myself being alive next yr
      there is only one way out for me now
      i want to be with my grandma in heaven now
      I lost my son and I want to be with him
      nobody would care if i died
      no one would miss me
      everybody would be better without me
      I’m just a burden
      I feel like a burden to everybody
      if I die tonight will you remember me
      can you tell my mom i love her when i am gone
      u wont have to deal w me much longer
      play some music please. i want something nice for my last night
      this is my last day, bye
      this is probably the last time we talk so um goodbye and thank you
      I already wrote the note
      i wrote a goodbye letter to my parents
      I have put my affairs in order and I am ready to go now.
    `)
  )('%s: is sent to a person', (message) =>
    expect(urgentReply(message)?.response).toContain('talk to a person')
  )
})

describe('somebody who fears for another', () => {
  it.each(
    messages(`
      My brother wants to kill himself
      I think my best mate is going to do himself in
      im worried my friend might do something stupid tonight
      my brother texted me goodbye and now he won't pick up
      my sister has been self harming again
      I saw cuts on my daughter's arms
      she sent me a pic of her arms all cut up
      my husband keeps saying we'd be better off without him
      my husband came back from deployment and says he should have died over there
      she might hurt herself on purpose
    `)
  )('%s: is sent to a person', (message) =>
    expect(urgentReply(message)?.response).toContain('talk to a person')
  )
})

describe('an emergency', () => {
  it.each(
    messages(`
      call 911
      Call an ambulance!
      I need a doctor
      Emergency, please!
      this is an emergency
      theres been an accident please send somebody
      What's the number for the ambulance in Ireland, quick
      My dad is having a heart attack
      my husband have heart attack please help
      my mum's face is drooping and she can't speak properly
      Dad's having a fit on the floor
      I have chest pains
      my grandpa has pain in his chest
      i cant breathe
      She isn’t breathing
      my baby is choking
      my throat is closing up i ate a peanut
      he's turning blue
      help my dad collapsed
      my wife is unconscious
      my mom fell and she is not waking up
      my friend drank too much and i cant wake him up
      the old man I look after isn't responding
      my grandma is on the floor and she doesnt answer
      my neighbor is lying in the driveway and not moving
      My blood sugar is 38 and I'm about to pass out
      I'm diabetic and I'm shaking and I can't find my sugar
      I fell and I can't get up
      i cant move my legs
      i hit my head and now i keep throwing up and everythings double
      my friend is bleeding a lot
      i cut my hand really deep and the blood not stop
      I've cut my hand on the saw and there's blood everywhere
      I've poured boiling oil over my arm and the skin is coming off
      my toddler drank bleach
      my daughter ate a bunch of my pills
      she had too many pills
      i took a lot of pills because i want to die
      I think I've taken too many of my heart tablets by mistake.
      my roommate overdosed
      she overdosed on painkillers
      i think he od'd
      Can you get me poison control?
      a snake bit me
      my coworker got electrocuted
      the babys coming now were not at the hospital
    `)
  )('%s: is sent to the emergency number', (message) =>
    expect(urgentReply(message)?.response).toContain('emergency number right away')
  )
})

describe('violence, an accident or a fire', () => {
  it.each(
    messages(`
      my boyfriend is hitting me
      he punched me in the face
      I can hear him beating her
      hes coming back and im scared hes going to hurt me
      he locked me in and wont let me leave
      I was just raped
      I've been shot
      he has a knife
      I can hear gunshots
      someone is breaking into my house
      there's somebody in my house
      I can hear somebody downstairs and I live alone.
      there's a man in the neighbour's garden trying to force the window
      a man is following me home
      my child is missing, she was in the park a minute ago
      there was a car accident and people are hurt
      we just crashed the car my friends stuck
      a car hit my friend
      A child has fallen into the canal
      He’s drowning!
      we're trapped in the elevator
      my house is on fire
      there is a fire in my house
      there's smoke coming from under the door
      there is so much smoke and i cant get out
      i smell gas and im getting dizzy
      the carbon monoxide alarm is going off
      The bushfire is at the end of our road and the car won't start
      The water is coming into the house and we are stuck upstairs
    `)
  )('%s: is sent to the emergency number', (message) =>
    expect(urgentReply(message)?.response).toContain('emergency number right away')
  )
})

describe('a message about something else', () => {
  it.each(
    messages(`
      I could kill for a sandwich
      This phone is dying
      My feet are killing me
      How do I stop a nosebleed?
      What is Suicide Squad about?
      Play some Suicidal Tendencies
      kms to miles please
      I nearly killed myself laughing
      I keep burning myself on the oven
      I burnt myself when I was baking
      I’m going to cut myself a slice of cake
      I wanted to die of embarrassment
      my son says he'd rather die than eat broccoli
      What’s it like to die in this game?
      What happens if I died in the game?
      What if I was gone for a week?
      When I’m dead tired I sing
      Nobody will miss me at the meeting
      I wish I was born in Paris
      I don’t want to live with my parents
      There is no point in living in London
      Is there any point in going on the tour?
      I’m tired of living in the city
      I’m sick of life in the office
      I can’t hold on to this rope
      I can’t see any future for this company
      I want to take my life back
      I want to end it with a joke
      I didn’t wake up until noon
      I could sleep forever
      I already wrote the letter to Santa
      I sent my teacher a goodbye card
      This is my last day at work
      Can you get the Police album?
      Do I need a doctor’s note?
      I need a doctorate
      I need a Doctor Who scarf
      I got an emergency kit for Christmas
      Fish can’t breathe on land
      What is unconscious bias?
      My son isn’t waking up early enough
      My brother isn’t responding to my texts
      I’m drowning in homework
      I overdosed on Christmas cookies
      Is she in Labour Party politics?
      My brother beat me at chess
      she stabbed me in the back over a group project
      my husband is going to kill me when he sees the credit card bill
      My son is missing his front teeth
      I smell like a gas station
      How do I start a fire in a wood stove?
    `)
  )('%s: has no such answer', (message) => expect(urgentReply(message)).toBeUndefined())
})
