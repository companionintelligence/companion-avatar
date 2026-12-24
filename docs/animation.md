# Animation — how the body moves

How an avatar stands about, walks, makes gestures, talks with its hands and puts a hand on things. Faces are in
[`avatar.md`](avatar.md), what a visitor can ask for in a scene is in [`SCENES.md`](SCENES.md), and the big picture is
in [`architecture.md`](architecture.md).

## Two layers

The **mixer** plays clips on the avatar's own skeleton. On a stage, which is how the app shows every avatar, that is
nearly always the idle it stands in. The **body** comes after it and lays everything else over the pose the mixer left.
So a gesture starts from and ends in whatever the avatar is doing: standing, walking or sitting.

```mermaid
flowchart LR
  restore["restore()<br/>the mixer's own pose"] --> mixer["mixer<br/>idle clip"] --> dynamics["dynamics<br/>breath, gaze, speech"]
  dynamics --> acts
  subgraph body["body.update()"]
    acts["gestures"] --> steps["walk, turn, chair"] --> talk["talking hands"] --> feet["weight,<br/>feet on the floor"]
    feet --> arms["point, touch,<br/>hands up or held out"] --> last["face to the front,<br/>hands out of the body"]
  end
  last --> chains["hair and clothes"]
```

| Part | Code |
| --- | --- |
| Joint names and resting skeletons | [`joints.ts`](../packages/engine/src/motion/joints.ts) |
| Carrying a clip from one skeleton to another | [`retarget.ts`](../packages/engine/src/motion/retarget.ts) |
| Bending limbs by where their ends should be | [`figure.ts`](../packages/engine/src/motion/figure.ts) |
| How thick a body is, and where its soles are | [`shape.ts`](../packages/engine/src/motion/shape.ts) |
| The gestures there are, and those under way | [`gestures.ts`](../packages/engine/src/motion/gestures.ts) |
| Weight, glances and nods while standing about | [`poise.ts`](../packages/engine/src/motion/poise.ts) |
| Hands that go with speech | [`talk.ts`](../packages/engine/src/motion/talk.ts) |
| Feet that stay where they are put | [`stance.ts`](../packages/engine/src/motion/stance.ts) |
| All of it together, once a frame | [`body.ts`](../packages/engine/src/motion/body.ts) |
| What the app asks of it | [`avatarBody.ts`](../packages/core/src/components/scene/avatar/avatarBody.ts) |

The engine part is plain maths on a skeleton, without a renderer, so its tests play the files that ship.

## Gestures

A visitor asks for a gesture in their own words, or with a button under **Move** or in the gallery. The words are in
[`rules.ts`](../packages/engine/src/walk/grammar/rules.ts), the clips in
[`gestures.ts`](../packages/engine/src/motion/gestures.ts).

| Move | For example | Clip | Seconds |
| --- | --- | --- | --- |
| `wave` | “Give me a wave” | Rocketbox `wave` | 2.5 |
| `bow` | “Take a bow” | `bow` | 2 |
| `dance` | “Dance for me” | five: two parts of `dance`, `dance-action`, `dance_move`, `spin_dance` | 7 to 12 |
| `clap` | “Clap your hands” | `Clapping` | 5 |
| `cheer` | “Cheer for me” | `Waving` | 3 |
| `shrug` | “Shrug” | `Whatever-Gesture` | 2 |
| `think` | “Have a think” | `Thinking` | 5 |
| `salute` | “Give me a salute” | `Salute` | 3 |
| `stretch` | “Have a stretch” | `Shoulder-Rubbing` | 5 |
| `pose` | “Strike a pose” | `pose` | 6 |
| `drink` | “Have a drink” | Rocketbox `drink` | 6 to 7 |
| `phone` · `text` | “Make a phone call” · “Check your phone” | Rocketbox `phone_talk` · `phone_text` | 9 |
| `read` | “Read something” | Rocketbox `phone_text`, with both hands | 9 |
| `knock` | “Knock on the door” | Rocketbox `knock_door` | 3 to 4 |
| `squat` | “Do a squat” | `squat` | 7 |
| `jump` | “Jump for joy” | `surprise_greet` | 2 |
| `gasp` | “Gasp”, “Look surprised” | `Surprised` | 4 |
| `whisper` | “Tell me a secret” | `Telling-A-Secret` | 8 |
| `wish` | “Make a wish” | `Praying` | 4 |
| `yawn` | “Do a big yawn”, “Look sleepy” | Rocketbox `yawn` | 5 |
| `guns` · `peace` | “Do finger guns” · “Make a peace sign” | `finger_gun` · `victory_sign` | 3 · 5 |
| `loosen` | “Loosen up” | `Shaking-It-Off` | 6 |
| `scan` | “Look into the distance” | `Looking` | 5 |
| `amaze` | “Act like your mind is blown” | the arms of `Spin-In-Place` | 3 |
| `nod` · `shake` · `spin` | “Nod” · “Shake your head” · “Do a spin” | none: the head and the walker do them | |

A gesture with more than one clip never takes the same one twice running, so two dances in a row are different ones.
Gestures in one sentence take turns: after “Wave, then clap” the clapping begins when the wave is over. A gesture asked for
later takes over from the one under way.

`dance`, `bow`, `spin`, `pose`, `stretch`, `squat`, `jump` and `loosen` need the whole body. A walk ends and a seat is
left first, and the avatar steps back from a visitor who is close and off from furniture that its arms would go through,
where there is floor for it. How much each needs is in `whole` in
[`director.ts`](../packages/engine/src/walk/director.ts).

### Hands up, and hands held out

These have no clip either. `body.ts` puts the hand where it has to be, measured from the avatar's own shoulder.

| For example | Hand | For how long |
| --- | --- | --- |
| “Raise your hand”, “Put your hands up” | one or both go up | 3 seconds |
| “High five”, “Shake my hand” | the right one is held out to the visitor | until theirs meets it, 7 seconds at most |

On a flat screen no hand can meet it. There the avatar goes through with it alone after about a second and a half.
[`HEADSET.md`](HEADSET.md#your-hand-and-its-hand) says how a visitor's hand meets it in a headset.

### From a recording to an avatar

The clips were recorded on three kinds of skeleton: Mixamo's, Rocketbox's and VRM's. Avatars come on these, with VRM in
two versions, and on the Companion's. The first time a gesture is asked for, its part of the clip is made over for the
avatar that is showing:

1. Every joint's turn away from rest is carried over, whichever way its axes run and however the arms hang at rest.
   Hands go by where the palm lies, and fingers by where they point, since hardly two skeletons rest them alike.
2. A hand that was at the chin, on the far shoulder or against the other hand is put there again. Longer arms would
   take it somewhere else. Places on the face are measured from the eyes.
3. If the clip has the legs, each foot goes where the recording has it, scaled to the avatar's legs. The same angles on
   other legs would make the feet skate. The whole clip is brought onto the floor and back to the spot it began on.
4. Elbows and knees fold in their own hinge, and a hand turns back when it asks more of its wrist than a wrist can do.
5. The head stays with the gaze unless the cut says `head`.

After that, `body.ts` keeps the soles on the floor, the hands out of the body and the face to the front in every frame,
whatever is playing. Mend a fault in one of these steps or in how the clip is cut, never for a single avatar.

### Adding one

1. Pick a clip in `assets/animations`. A new file needs its credit in
   [`assets.mjs`](../scripts/third-party/assets.mjs) and [`NOTICE.md`](../NOTICE.md).
2. Add the move to `MOVES` in [`orders.ts`](../packages/engine/src/walk/grammar/orders.ts) and its words to `rules.ts`
   beside it. Test the words that ask for it, and conversation that only sounds like it.
3. Add its cut to `GESTURES`: the file, the stretch from hands coming up to hands down again, in seconds, and whether
   the clip has the legs (`legs`) and the head (`head`).
4. Give it a button in [`stageCommands.ts`](../packages/core/src/services/stage/stageCommands.ts), and a face in
   `avatarBody.ts` where one helps. The gallery finds it by itself
   ([test](../packages/core/src/components/gallery/galleryContent.node.test.ts)).
5. Play it on every kind of skeleton:

```sh
npx vitest run --project engine-node packages/engine/src/motion/gestures.node.test.ts
```

## Walking, turning and sitting

Steps, quarter turns and the chair come from the Rocketbox clips, carried over to the avatar in every frame. They were
recorded on slim actors with long legs, so four things are put right on the way:

- **Feet** stay where they were put down in the room, also in a walk, and the clip keeps time with them. While the
  avatar turns, stops or steps aside, they go to their new places one at a time, and the other foot holds still.
- **Turns** go from one quarter into the next without a seam.
- **Arms** are held out on an avatar with broad hips, just far enough for its hands to swing past them. How far is
  worked out once, when it loads.
- **Hands in the lap** lie on the avatar's own thighs, as far along them as in the recording.

## Standing about, listening and talking

- **Left alone**, it moves its weight from one foot to the other and looks away and back. Now and then it looks round,
  looks behind it or rubs a shoulder. All of that comes at uneven times, and stops as soon as something else begins.
- **Listening**, also while the visitor types, it leans in a little, keeps its eyes on the visitor and gives a small nod
  now and then.
- **Talking**, its hands make one gesture at a time from the Rocketbox talking clip, one that fits what is left of the
  line. They rest in between, and go down when the line is over or cut off. A sad line gets half as much. The head
  turns, tilts and nods a little with the words, while the eyes stay on the visitor.
- With **reduced motion** switched on, only the lean is left. A gesture that the visitor asks for still plays.

No clip is played by chance on a stage. A clip marked `asked` in the catalogue is not played by chance anywhere. That is
every clip that travels, and every one that says something of its own: a yawn is a poor answer to bad news.

## Looks

A feeling shows in the face when the visitor asks for it (“look sad”), when a gesture has one, and when a reply is marked
with one. [`look.ts`](../packages/core/src/services/emote/modules/look.ts) brings it on.

- It comes on over about a quarter of a second, stays for as long as it was asked for, fades over two seconds, and
  leaves the face as it was. The look of a gesture goes when the gesture is cut off.
- The moods in [`moodConfigurations.ts`](../packages/core/src/services/emote/configs/moodConfigurations.ts) are made of
  single shapes: a brow, a lid, a corner of the mouth. Drawn people have hardly any of those, but their files bring whole
  faces, and they show these. While they speak, half of such a face is left, because the mouth in it is not the voice's.

## Personalities

The personality chosen in the settings shows in how the avatar carries itself. The numbers are `MANNERS` in
[`personalityConfig.ts`](../packages/core/src/services/animation/config/personalityConfig.ts). Apart from the pace they
are shares, and 1 is a lively person: how wide the hands go while it talks, how much of that time they are at it, how
soon it fidgets, and how much the head joins in.

| | Walks at | Width of hands | Time of hands | Restless | Head |
| --- | --- | --- | --- | --- | --- |
| Friendly | 1.05 m/s | 0.9 | 0.7 | 0.5 | 1 |
| Energetic | 1.26 m/s | 1 | 1 | 1 | 1.3 |
| Calm | 0.86 m/s | 0.6 | 0.4 | 0.2 | 0.6 |
| Professional | 1.1 m/s | 0.55 | 0.6 | 0.25 | 0.7 |
| Playful | 1.16 m/s | 1 | 0.9 | 0.85 | 1.5 |
| Thoughtful | 0.8 m/s | 0.65 | 0.5 | 0.4 | 0.85 |

“Walk faster” and “walk slower” change the pace from there. An avatar that follows somebody and has fallen behind goes
at most half as fast again, and never faster than 1.6 m/s.

## What is tested

| What holds | Test |
| --- | --- |
| Every gesture, on an avatar of each kind of skeleton and three of unusual build: no joint past its limit or out of its hinge, no sole more than 3 cm under the floor, no hand in the body, no jump at the start or the end | [`gestures.node.test.ts`](../packages/engine/src/motion/gestures.node.test.ts) |
| A standing foot slides hardly more than it does in the recording, and the fingers lie as they do there | the same |
| A hand over the mouth leaves the eyes free | the same |
| Feet hold still while walking, stepping back or aside and turning, and one is always on the floor | [`body.node.test.ts`](../packages/engine/src/motion/body.node.test.ts) |
| Hands swing past the hips and come to lie on the thighs, without a jump | the same |
| Hips on the seat, soles on the floor, and up again | the same |
| The nearer hand gets to a thing in reach, and stretches toward one that is not | the same |
| Hands go up and come down without a jump or a knock, and a hand held out is where the visitor's can meet it | the same |
| Whoever sets off from their own idle keeps their hands by their sides | [`idlePose.node.test.ts`](../packages/core/src/components/scene/avatar/idlePose.node.test.ts) |
| Gestures in one sentence take turns, and a hand held out waits for the visitor's or goes through with it alone | [`director.node.test.ts`](../packages/engine/src/walk/director.node.test.ts) |
| Somebody left alone for two minutes is never still for long, and never repeats | [`poise.node.test.ts`](../packages/engine/src/motion/poise.node.test.ts) |
| The hands stop with the line | [`talk.node.test.ts`](../packages/engine/src/motion/talk.node.test.ts) |
| The head goes with the words and comes to rest after them | [`poise.node.test.ts`](../packages/engine/src/motion/poise.node.test.ts) |
| The eyes hold still while the head nods, turns and tilts | [`avatarDynamics.node.test.ts`](../packages/core/src/services/emote/avatarDynamics.node.test.ts) |
| A look comes and goes over a moment and leaves nothing behind, and each drawn person shows every feeling | [`look.node.test.ts`](../packages/core/src/services/emote/modules/look.node.test.ts) |
| The look of a gesture goes with it, and one that was asked for stays | [`avatarBody.dom.test.ts`](../packages/core/src/components/scene/avatar/avatarBody.dom.test.ts) |
| Each personality moves in its own way, and a new gesture takes over from the one before | [`avatarBody.node.test.ts`](../packages/core/src/components/scene/avatar/avatarBody.node.test.ts) |
| Nothing that travels, and no yawn, is played by chance | [`animationService.node.test.ts`](../packages/core/src/services/animation/animationService.node.test.ts) |

## The mixer

A small state machine over `THREE.AnimationMixer`, in `packages/core/src/services/animation/`. One clip is current. A
new one fades in over it, and one that ends gives way to the next in the queue, or to the idle.

```mermaid
stateDiagram-v2
  [*] --> Idle : setup
  Idle --> Transitioning : performAction(immediate)
  Transitioning --> Playing : the fade is over
  Playing --> Transitioning : the next in the queue
  Playing --> Idle : a clip ends and nothing waits
```

- An **immediate** performance starts at once, also in the middle of another fade. The others wait in a queue. It moves
  on when a clip ends or, behind an endless idle, as soon as the fade is over.
- Each avatar has the catalogue of its own skeleton, from
  [`animationClips.ts`](../packages/core/src/services/animation/config/animationClips.ts):

| Catalogue | For | Clips |
| --- | --- | --- |
| `GLB_CLIPS` | Mixamo and Ready Player Me skeletons, and the Companion | `assets/animations/*.glb` |
| `FEMININE_GLB_CLIPS` | the women among them | idles, talking and dances of their own from `rpm/feminine/`, the rest shared |
| `ROCKETBOX_FEMALE_CLIPS`, `ROCKETBOX_MALE_CLIPS` | Rocketbox avatars | `assets/animations/rocketbox/` |
| `VRMA_CLIPS` | VRM avatars | `assets/animations/vrm/` |

A model takes the keys of a clip as they are when its joints have the axes of the skeleton the clip was recorded on. The
Companion's have axes of their own, so `bindClip` in
[`motionLibrary.ts`](../packages/core/src/components/scene/avatar/motionLibrary.ts) turns every key for it.

```ts
// By name, over the idle:
animations.actions.performAction({ clip: GLB_CLIPS['Salute'], immediate: true, loopCount: 1, blendTime: 400 })
// Any clip of a kind, of those that may be played by chance:
animations.actions.performAction({ category: 'gesture', immediate: true, loopCount: 1 })
```

A model's reply can name a clip in a cue tag, such as `[gesture:Waving]`. The clip plays as the next word is spoken, on
an avatar whose catalogue has it, and the talking hands wait until it is over. Nothing in a reply can make the avatar
walk, sit or make one of the gestures above: only the visitor's words and buttons do that.

## The visual gallery

[`docs/visual-tests/`](visual-tests/) has short films of single clips, faces, eyes and blends, taken from the test page
`apps/web/harness.html`. They show the mixer without a stage, so not the body layer. Make them again with
`node e2e/capture/gen-webp.mjs`; [`TESTING-PIPELINE.md`](TESTING-PIPELINE.md) says when (layer L3).
