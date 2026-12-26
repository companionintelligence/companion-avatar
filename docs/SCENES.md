# Scenes, and what you can ask in them

A scene is a room with a floor to walk on, things to look at, seats, and usually a host who is at home there. Open one
in the gallery (the button in the bottom right corner), in **Settings → Scene** or by its address, `?env=<id>`. The
phone and desktop apps open in the scene they were left in, unless you have chosen another character since.

<!-- scenes: checked by packages/core/src/services/stage/scenesDoc.node.test.ts -->

| Scene | Id | Host | To see | To start and stop | To sit on |
| --- | --- | --- | --- | --- | --- |
| Bay 07 · Night shift | `retrofutura` | June | Tape drives, Green screen, Status panel, Second tape bank | | |
| Maya’s kitchen | `kitchen` | Maya | Stove, Herbs, Jars, Radio, Lamp | Light the stove, Play the radio, Light the lamp | Chair, Bench |
| Theo’s workshop | `workshop` | Theo | Bicycle, Wheel, Work lamp, Tool wall, Window | Turn the pedals, Spin the wheel, Light the lamp | Stool, Bench |
| Iris’s observatory | `observatory` | Iris | Telescope, Orrery, Moon globe, Night sky, Star lantern | Start the drive, Start the planets, Light the lantern | Desk chair, Bench |
| Felix’s record shop | `record-shop` | Felix | Bins, Turntable, Neon sign, Sleeves, Loudspeakers | Play a record, Light the sign | Armchair |
| Machine room | `datacenter-1970s` | | RAMAC 305, Disk storage, Tape unit, Xerox Alto, CP-500, Plugboard, IBM 1401, Spare reel, Punch cards | Wind the tape | |
| 1960s · The payroll room | `museum-1960s` | June | Processor, Tape drive, Card reader, Printer | Wind the reels | |
| 1970s · Who gets a computer? | `museum-1970s` | June | Cray, Altair, Apple Two, Vax | Run the program | |
| 1980s · Pixels and sound | `museum-1980s` | June | Commodore, Amiga, Micro Vax, Macintosh | Start the demo | |
| 1990s · Going online | `museum-1990s` | June | NeXT workstation, Pentium PC, iMac, ThinkPad | Go online | |
| Gaussian workshop | `gaussian-workshop` | | Drill, Tape measure, Armchair, Plant | | |
| Studio | `none` | | | | |

<!-- /scenes -->

For a guided history of computing, [visit the museum](MUSEUM.md). Try “Give me a tour”, “Tell me a story” or
“Quiz me” in any decade. Ask “What’s the answer?” to hear the explanation.

### Gaussian workshop and local scenes

Try `?env=gaussian-workshop` and say “Show me the drill” or “Show me the plant”.
The workbench, walls and floor are authored splats. The drill, tape measure, armchair and potted plant
are trained Gaussian models from [DX.GL’s CC0 multiview dataset](https://huggingface.co/datasets/dxgl/multiview-datasets).
The visual model and the walking boundaries are separate. The visitor can point and walk to these four objects.

For a personal backdrop, open **Studio → Settings → Scene → Gaussian scene**. Select a local 32-byte
`.splat` file or a binary little-endian 3DGS `.ply` with float properties. A regular point cloud has
neither the Gaussian shape nor the opacity data. The loader accepts up to 500,000 Gaussians and 128 MiB,
takes colour from the constant spherical harmonic term and ignores higher bands. Choose the up axis,
then adjust the scale, turning angle and position. **Save** keeps the preview for this visit and
**Cancel** restores the previous one. The capture stays in memory and clears on reload. The Studio
floor stays clear for walking, with no inferred collisions or object labels from the capture.
In immersive AR, the visitor sees the surrounding room instead.

The decoder, load limits and depth ordering are covered by `gaussian.node.test.ts`. Scene boundaries
and object commands are checked in `scenes.node.test.ts`.

With no model connected, a host answers from the script of the scene, and says so when asked something it does not
cover. In a scene without a host the avatar knows what each thing is, and answers the rest from
[one shared script](../apps/web/public/assets/directed-responses.json). In your own room a host keeps to what holds
anywhere in their own script, in their own voice, and anybody else has the shared script alone. What every visitor may
need to know is answered from the shared script everywhere: ask “Is this private?”, “Can you see me?”, “How do I talk to
you?” or “How do I get out of here?”. A connected model is told who it plays, what is in the room, and that the app moves
its body.

## What to say

Type it, say it, or use the buttons under **Move**, which show the words for each. This works in every scene, for the
things that scene has. The examples are from Maya's kitchen.

<!-- orders: checked by packages/core/src/services/stage/scenesDoc.node.test.ts -->

| To | For example |
| --- | --- |
| Walk together, or wait | “Follow me” · “Walk with me” · “Wait here” · “Stop” |
| Come near, or give you room | “Come here” · “Come closer” · “Come here in a minute” · “Take two steps back” · “Get out of the way” |
| Stand somewhere | “Stand in front of me” · “Go to my left” · “Go over there” · “Take three steps toward the radio” · “Go behind the chair” · “Stand between the stove and the radio” · “Go to the window and back” · “Go back to your place” |
| Walk round something | “Walk around the table” · “Walk around me” · “Walk in a circle” · “Walk up and down” |
| See what is here | “Give me a tour” · “Next” · “What should I look at first?” · “What else is there?” · “Show me the herbs” · “Point at the radio” · “Bring me the jars” |
| Start and stop things | “Light the stove” · “Play the radio” · “Turn it off” |
| Look, point and touch | “Look at the jars” · “Look up” · “Look to your left” · “Point at me” · “Touch the stove” |
| Sit and stand | “Have a seat” · “Sit on the bench” · “Sit by the window” · “Sit across from me” · “Stand up” |
| Turn, and set the pace | “Turn around” · “Turn left” · “Turn 90 degrees to the right” · “Face me” · “Walk faster” · “Run to the stove” · “Tiptoe to the window” |
| Gestures and faces | “Wave” · “Dance” · “Take a bow” · “Do a squat” · “Spin three times” · “Raise your hand” · “Tell me a secret” · “Surprise me” · “Do that again” · “Smile” · “Look surprised” |
| Meet its hand | “High five” · “Shake my hand” |
| Have it in your own room | “Follow me to the kitchen” · “Come over to the window” · “Sit next to me on the couch” · “Get off the table” · “Wave to grandma” · “Let’s take a selfie” · “Get smaller” · “Life size” |
| Take up a walk again | “Keep going” · “Go on with the tour” |
| Get help | “What can I say?” |

<!-- /orders -->

- For “go over there”, tap or click the floor first. In a [headset](HEADSET.md), point at it. “That” is the thing you
  point at: “What’s that?”, “Turn that off”.
- Orders can follow one another: “Go to the stove, light it, then sit down.” One may also come after a remark: “I can’t
  hear you, come closer.” The rest of a sentence is answered as usual: “Follow me and tell me what’s for supper.”
- “It” is the last thing you or the avatar spoke of, and for “turn it off” the last one that can be switched. “No, the
  window” and “No, the other way” put the last order right. So does “No, the other one” where there are two of a kind,
  such as two seats or two hands. “And the lamp?” asks the same of another thing.
- “Don’t” refuses an order: the avatar stays where it is, or does what you want instead. “Don’t sit on the bench, sit on
  the chair.” “Go to the window, not the stove.”
- “Walk with me”, said in a headset or behind a phone, has it come along a little ahead of you and to a side, where you
  see it, at your pace. In a passage it goes on ahead or comes after you, and when you stop it turns to you. On a screen
  it comes after the camera and stands in front of it.
- “Walk around” goes on until you say stop, or for three places when another order follows it.
- “Walk around the table” goes all the way round where there is floor. Otherwise it goes as far as it can to either side
  and comes back. Where there is too little for that, and for a walk around you, it says so.
- What you ask for while the avatar is still loading, it does as soon as it is there.
- In the machine room, it can carry a spare reel or punch cards. Ask for fixed equipment and it points it out.
- For a high five or a handshake it steps up and holds a hand out. In a headset it waits for yours. On a screen it goes
  through with it alone.
- “Stop” ends a walk, a gesture and a reply. “Keep going” takes the walk up again for the next five minutes. “Be quiet”
  ends the reply alone, and on a tour the tour with it.
- In your own room it knows no furniture by name, unless a headset has named a seat. “Come over to the window” brings it
  to you there. To send it somewhere you are not, tap or point at the floor.
- Words that only sound like an order stay conversation: “Follow me on social media”, “Walk me through it”.

You can also tap the floor to send the avatar there, tap a seat to have it sit down, tap a thing to be shown it and once
more to start or stop it, or steer with the arrow keys. A tap on the avatar gets a wave, and the next ones a nod, a cheer
and a shrug. Drag to look around the room, and scroll or pinch to go nearer or back, as far as its walls. The gallery's
**Things to say** page has buttons to try: orders for the scene you are in, questions for its host, and some small talk.

An orb has no arms and no face. It walks with you, shows you round and talks like the others, and asked for a gesture it
glows.

## How it works

`hear` in [`commands.ts`](../packages/engine/src/walk/commands.ts) splits what the visitor said into orders and a
question. The [`Director`](../packages/engine/src/walk/director.ts) carries the orders out one after another. The
[`Walker`](../packages/engine/src/walk/navigation.ts) finds the way and keeps off furniture and people. None of the
three needs a renderer: they work from words, times and places alone.
[`Stage.tsx`](../packages/core/src/components/scene/stage/Stage.tsx) moves the avatar to where they say.

| What holds | Test |
| --- | --- |
| Only the visitor's words and buttons move the avatar. A reply never does | [`useAgent.stage.dom.test.tsx`](../packages/core/src/services/useAgent.stage.dom.test.tsx) |
| An order is carried out at once, with no model | the same |
| One given while the avatar is still loading is carried out once it is there | [`stageService.node.test.ts`](../packages/core/src/services/stage/stageService.node.test.ts) |
| Each button does what its words do | [`stageCommands.node.test.ts`](../packages/core/src/services/stage/stageCommands.node.test.ts) |
| A stop takes effect in the same moment, wherever the walk had got to | [`director.node.test.ts`](../packages/engine/src/walk/director.node.test.ts) |
| On a screen the camera keeps the avatar and what it shows in one picture | [`onlooker.node.test.ts`](../packages/core/src/components/scene/stage/onlooker.node.test.ts) |
| It backs away only until there is a wall behind it | [`clearance.node.test.ts`](../packages/core/src/components/scene/stage/clearance.node.test.ts) |
| In the machine room a visitor's own view stays over the floor, however far they turn it | [`tether.node.test.ts`](../packages/core/src/components/scene/stage/tether.node.test.ts), [`view.spec.ts`](../tests/view.spec.ts) |
| An orb says that it has no arms and no face | [`stageReplies.node.test.ts`](../packages/core/src/services/stage/stageReplies.node.test.ts) |
| The avatar never walks through furniture, or up to a person in a headset or behind a phone nearer than 0.84 m (0.55 m while it is steered by hand or sits down) | [`director.fuzz.node.test.ts`](../packages/engine/src/walk/director.fuzz.node.test.ts) |
| June tours each museum room, operates its demonstration and answers the quiz | [`museum.node.test.ts`](../packages/core/src/components/scene/environment/scenes/museum.node.test.ts) |
| Every thing and seat in every scene can be reached | [`scenes.node.test.ts`](../packages/core/src/components/scene/environment/scenes/scenes.node.test.ts) |
| Whoever shows a thing stands beside it, not in front of it | the same |
| In the four baked rooms nothing stands where the avatar can walk, and no arm, head or back goes through the furniture | [`rooms.test.mjs`](../scripts/rooms/rooms.test.mjs) |

Orders are understood in English only. The avatar can operate fixed equipment. In the machine room, it can also carry
the spare reel or punch cards. See [the prop tests](../packages/core/src/components/scene/environment/scenes/props.node.test.ts).
Floors are flat, on one level.

## Moving things in the machine room

Open the machine room and choose **Move → Show me**. Try **Grab spare reel**, then **On tape shelf**.
You can also type or say “Put the spare reel on the tape shelf”, “Grab the punch cards”, “Put them on the desk”
and “Wind the tape”. “Stop winding” restores the normal intermittent motion. Tap the loose object to collect it,
then tap a fixture to put it down. The CP-500 has the desk, the tape unit has the shelf and the RAMAC has the card tray.

Each **slot** stores a resting point in metres, a clear place to stand and the names a visitor can use. A **portable**
item starts at its home fixture. Only one item fits on a surface or in the hand. An interrupted walk keeps a held
item with the avatar. Changing rooms or avatars starts a fresh visit.
