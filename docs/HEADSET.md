# In a headset, or through a phone's camera

Open **Controls** and choose **Enter VR** to stand in the scene with the avatar, or **Enter AR** to have the avatar
stand in your own room. In a browser without WebXR the buttons are greyed out on a computer, and a phone or a tablet
has none. If a session does not start, a line under the buttons says so. [SCENES.md](SCENES.md#what-to-say) lists what
you can say. Entering never turns on the microphone.

## The panel

In a headset a small panel hangs low, an arm's length away: at your left, or at your right when the avatar stands on the
left. Point at it and select, pinch, or touch it with an index finger. It stays where it is while you look around, and
comes along when you turn or walk away.

| On the panel | What it does |
| --- | --- |
| The line at the top | Says what the avatar is doing, or what there is for you to do |
| **Talk to …** | Turns the microphone on, until you press again, leave, or take the headset off |
| **Stop** | Ends a walk, a gesture and a reply |
| **Walk**, **Show me**, **Gestures** | What the avatar can be asked for, as under **Move** on the page. An orb has no body, so it has no **Gestures** |
| **Adjust** | The avatar's size and the way it faces. In your own room also **Choose a place** |
| **Recenter** | Brings you and the avatar face to face |
| **Leave** | Takes you back to the page |
| **Hide** | Puts the panel away. **Menu**, in the same spot, brings it back. So does A, B, X or Y on a controller |

A companion in its own scene that answers from your server takes one question at a time: press **Send voice** when you
have asked it. There is no talk button where the browser cannot recognize speech and no server does it instead. Nor is
there one before you have allowed your speech to be sent, which only the page can ask you.

## In a scene

| To | Do this |
| --- | --- |
| Send the avatar somewhere | Point at the floor and select |
| Have it sit down | Point at a seat and select |
| Be shown a thing | Point at it until its name appears, and select. A machine behind a desk counts as soon as you see it over the desk |
| Start or stop it | Select it again when the avatar has got there. The name has changed to what that does, such as “Light the stove” |
| Say which one you mean | Point at it and call it “that”: “What’s that?”, “Go to that”, “Turn that on” |
| Get a wave, and the next time a nod, a cheer or a shrug | Select the avatar, standing or sitting |
| Go somewhere yourself | Push the left stick. The edge of the view darkens while you move |
| Turn yourself | Push the right stick, 30 degrees at a time |

You stay on the scene's floor, out of its furniture and out of the avatar. Go on pushing toward an avatar that stands in
your way and it steps back. Where it cannot, you get past it all the same. If your device is set to reduce motion, the
left stick takes you half a metre at a time instead, and nothing glides or darkens.

“That” is the thing nearest to where your hand points, or pointed in the last eight seconds. “Over there” is the spot on
the floor itself. Hold your hand still for a moment: a spot that it only passes over does not count, and neither does the
floor at your own feet.

## Your hand and its hand

Say “Give me a high five” or “Shake my hand”, or press **High five** or **Shake hands** under **Gestures**. The avatar
steps up to about a metre away and holds out its right hand, for a high five about as high as your eyes at most, so you
can reach it from a chair. Bring either of your hands to its palm, bare or with a controller in it. A high five claps, a
handshake goes on for a moment longer, and a controller gives a tap. Without a hand to meet, the avatar lowers its own
after seven seconds. “Stop” lowers it at once. An orb has no hand to hold out: touch its light, and it flares up.

On a phone there is no hand to follow, so the avatar goes through with it alone. On Apple Vision Pro the page does not
ask to follow your hands, because that shows a permission sheet and a pinch works without it. Expect the same there.

## In your own room

1. Look around until a ring lies on the floor.
2. Point where the avatar should stand. The arrow is the way it will face, and a thumbstick turns it.
3. Select. Where there is no room for it, the ring turns red and the panel says so.

Then ask as you would in a scene. Point at the floor and select to send the avatar there, or point and say “go over
there”. The left stick steers it. It walks around the furniture that your headset knows of. When the headset has marked a
couch, a bench, a chair or a stool with clear floor in front of it, point at that and select, or say “have a seat”, and
the avatar sits down there. Where a coffee table stands before a couch, it walks in between from the end, given 35 cm. The
scene's own things are not in your room, so they are not offered either, and there is nothing for “that” to mean.

Asked to walk with you, it comes along a little ahead of you and to a side, where your headset or phone shows it, and
keeps your pace. In a passage it goes on ahead or comes after you. In a small room with much furniture there is often no
floor beside you: then it waits or comes after you, and steps into view once you stand still. Walk right at it, and it
makes room.

It follows you into the next room when your headset has marked the floor of both rooms and the door between them.
Otherwise it waits where it is, and comes along again when you are back. Asked to get behind you or to walk around you,
it stays on your side of the wall, and it sits down in the next room only when it can use no seat in yours.

What a headset knows of a room can be incomplete or wrong. The ways it finds are for the avatar. Watch your own step.
Your own things do not hide the avatar yet: seen from across a table, its legs are drawn over the table.

If the headset loses its place, the avatar stops and stays where it is. The panel asks before it goes on.

**Recenter** on the panel brings the avatar to you. Your headset's own recenter leaves it where it stands in the room.

## On a phone

The page's buttons stay on the screen, over the picture from the camera. Aim the middle of the screen at the floor and
tap to place the avatar. After that a tap on the floor sends it there. The bar at the top has **Choose a place**, the
size, the way it faces, and the way out. The message box and **Move** stay at the bottom.

## What stays on the device

The shape of your room is read frame by frame to place the avatar and to steer it. It is not stored, logged or sent, and
no model is told of it. All it changes in what the avatar says is whether “have a seat” is among its suggestions. In a
scene the headset is not asked about your room at all.

Where your hands are is read frame by frame too, to draw them, to point with them, and to see whether one has met the
avatar's. Nothing keeps it.

The pictures of controllers and hands are fetched from `cdn.jsdelivr.net`. Without that host they are not drawn, and
everything still works.

## How it works

The code is in [`scene/xr`](../packages/core/src/components/scene/xr).
[`Headset.tsx`](../packages/core/src/components/scene/xr/Headset.tsx) runs a session. The headset moves its own camera,
and only the origin that it measures from is ever moved. In your own room the floor is always at height zero, and the
origin is moved until it is.

- The floor is the surface that the device calls one. Without that it is where twelve hit tests in a row agree, and after
  a few seconds of looking it is where the device supposes it to be. A surface that such hits find well above that is a
  table: a headset never takes it for the floor, and a phone, which only guesses its height, does so after three seconds.
  Once a lower one is seen, the floor goes there and the phone asks again where the avatar should stand.
- The place of the avatar is held by an anchor where there are anchors.
- [`Room`](../packages/engine/src/walk/room.ts) turns surfaces and depth into floor, furniture and seats for the
  [`Walker`](../packages/engine/src/walk/navigation.ts).
- [`RealRoomState`](../packages/core/src/services/stage/realRoom.ts) tells the page what is going on in the room: looking
  for a floor, choosing a place, here, or lost.
- [`useHands`](../packages/core/src/components/scene/xr/useHands.ts) finds the visitor's palms: the grip of a controller,
  or a joint in the palm of a bare hand. [`Stage.tsx`](../packages/core/src/components/scene/stage/Stage.tsx) tells the
  [`Director`](../packages/engine/src/walk/director.ts) when one is within 14 cm of the avatar's.
- A scene that takes a picture of itself, such as a shadow from above, sets `gl.xr.enabled` to `false` for it and puts
  back the render target that it found. Otherwise three.js takes the picture from the visitor's eyes, the headset sees no
  further than that other camera from then on, and the frame is drawn on the page and not in the headset.

| What holds | Test |
| --- | --- |
| Entering never turns on the microphone | [`ControlOverlay.dom.test.tsx`](../packages/core/src/components/control/ControlOverlay.dom.test.tsx) |
| Only a press turns it on in a headset, and leaving turns it off again | [`useVoice.dom.test.ts`](../packages/core/src/components/scene/xr/useVoice.dom.test.ts) |
| Every button on the panel is at least 22 mm high and wide, and the panel never hangs in front of the avatar's face or in a wall | [`panel.node.test.ts`](../packages/core/src/components/scene/xr/panel.node.test.ts) |
| A finger presses a button each time it lands on it, and only once | [`panelHands.node.test.ts`](../packages/core/src/components/scene/xr/panelHands.node.test.ts) |
| What is seen over a desk can be pointed at, and the desk itself below its top | [`touchable.node.test.ts`](../packages/core/src/components/scene/stage/touchable.node.test.ts) |
| The name of a thing hangs clear of the avatar's face, whatever the avatar stands in front of | [`tagPlace.node.test.ts`](../packages/core/src/components/scene/xr/tagPlace.node.test.ts) |
| The sticks keep a visitor on the floor, out of the furniture and off the avatar, and one that follows never shuts them in | [`visitor.node.test.ts`](../packages/core/src/components/scene/xr/visitor.node.test.ts) |
| The avatar steps up for a high five or a handshake, waits for a hand, and lowers its own when none comes | [`director.node.test.ts`](../packages/engine/src/walk/director.node.test.ts) |
| Its palm is within reach of somebody who sits | [`body.node.test.ts`](../packages/engine/src/motion/body.node.test.ts) |
| “That” is what the visitor points at, for a moment, and only a word when they point at nothing | the same, and [`commands.node.test.ts`](../packages/engine/src/walk/commands.node.test.ts) |
| A hand means a spot by staying on it, and not by passing over it | [`placing.node.test.ts`](../packages/core/src/components/scene/xr/placing.node.test.ts) |
| The avatar is put on clear floor, at least a metre away, and only where the visitor means it | [`placing.node.test.ts`](../packages/core/src/components/scene/xr/placing.node.test.ts), [`placement.node.test.ts`](../packages/core/src/components/scene/xr/placement.node.test.ts) |
| It keeps its spot in the room when the device corrects itself or is recentered, and a table is not taken for the floor | [`realFloor.node.test.ts`](../packages/core/src/components/scene/xr/realFloor.node.test.ts) |
| A gap in tracking under 0.75 s goes unnoticed. After a longer one nothing moves until the visitor says so | [`tracking.node.test.ts`](../packages/core/src/components/scene/xr/tracking.node.test.ts) |
| A seat in a real room has the right height, and clear floor in front of it or at the end of it | [`room.node.test.ts`](../packages/engine/src/walk/room.node.test.ts) |
| Asked along, the avatar walks where a headset, slim glasses or a phone shows it, at an even pace, and ahead of the visitor or after them in a passage | [`navigation.node.test.ts`](../packages/engine/src/walk/navigation.node.test.ts) |
| It makes room for somebody who walks right at it, and goes neither toward them nor through a wall for that | the same, and [`director.fuzz.node.test.ts`](../packages/engine/src/walk/director.fuzz.node.test.ts) |
| Who only turns on the spot, or looks for it with a phone held out, has not walked, so it does not run round them | [`visitorWalk.node.test.ts`](../packages/engine/src/walk/visitorWalk.node.test.ts) and the visit below |
| With a door between two rooms the avatar follows through it, and gets behind, walks around or sits across from the visitor only on their side of the wall. Where there is no way it waits and keeps the order | [`room.node.test.ts`](../packages/engine/src/walk/room.node.test.ts) |
| A hand held out at a marked door means the floor of the next room | [`placing.node.test.ts`](../packages/core/src/components/scene/xr/placing.node.test.ts) |
| On a phone, a tap on a button is not a tap on the floor behind it | [`PhoneBar.dom.test.tsx`](../packages/core/src/components/scene/xr/PhoneBar.dom.test.tsx) |

## Try it on a computer

Start the page with `pnpm dev:web` and open <http://localhost:5173>. In a browser without a headset, an emulated Quest 3
starts with the page, with controls for the head and the hands. At any other address it stays away.

This visits a scene and two captured rooms in the emulated headset. It uses the panel by ray, pinch and fingertip, and
loses its tracking half way through a walk. Then it turns round on the spot with a phone held out, which nobody should
take for a walk. It stops at the first thing that is not as it should be, and takes about a minute.

```sh
node scripts/check-june-xr.mjs http://localhost:5173 --pictures=/tmp/headset
```

It does not try a high five, a handshake or “that”. The tests above cover the avatar's side of those. Nothing tests how
the visitor's hands are followed.

The emulator has perfect tracking, clean surfaces and no weight. Try these on a device before you rely on them:

- a high five and a handshake, with bare hands, with controllers and on Vision Pro, and whether 14 cm feels right
- “that” and “over there” with a hand that is not quite still
- the ring, the floor and the furniture in a room that nobody has tidied, and with no room set up on the headset
- a look and a pinch on Vision Pro, and hands that shake
- talking in the headset's own browser, with its question about the microphone
- a phone's overlay, its taps, and floors with little to see on them
- taking the headset off and putting it on again, a dark room, and a long walk
- a walk together, and whether the avatar is where one looks for it and never in the way
- the same from one room into the next, with both rooms and the door between them set up on the headset
- how the panel reads, how the clicks feel, how the glide sits with people, and whether the picture keeps up
