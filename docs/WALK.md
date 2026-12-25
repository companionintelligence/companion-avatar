# Walk with a companion

Walk is a WebXR experiment for clear, level indoor spaces. The routes move the **avatar**. Keep your own path clear and observe your headset boundary. Furniture, people, stairs, drop-offs and other hazards can be absent or wrong in a room model. Stay indoors and off roads. The software never guides a person through a space.

Walk is a page of its own, opened with `?walk=` and the ID of a story. The app has scenes to walk about in, many more things to ask for and its own way into a headset. Read [SCENES.md](SCENES.md) for its scenes and orders, and [HEADSET.md](HEADSET.md) for a headset or a phone's camera.

## Start in the courtyard

Start the built web app with the [README preview commands](../README.md#walk-with-a-companion). Pick a story or use the selector at the top. Changing companions starts a new session.

| Character | Link | Topic |
| --- | --- | --- |
| Maya | [Open](http://127.0.0.1:5191/?walk=supper) | Dinner ideas |
| Theo | [Open](http://127.0.0.1:5191/?walk=wheels) | Sales practice |
| Iris | [Open](http://127.0.0.1:5191/?walk=moon) | Everyday science |
| Felix | [Open](http://127.0.0.1:5191/?walk=vinyl) | Launch marketing |

1. Click the paving on the opposite side of the planter. Follow the dots as the character turns and walks. Select another spot to redirect.
2. Choose **Follow** and use **More → Move me** to move your marker across the courtyard. The character aims for a point beside you and waits when close.
3. **Stay** cancels motion. **Come** brings the character to you once. **Explore** tries nearby destinations, pausing between walks, until you choose something else.
4. **More** has single steps: **Closer**, **Step back**, **To my left** and **To my right**.
5. Use **More → Mark obstacle** to add a circular exclusion, then mark the same spot to remove it. **Place** repositions the character directly. **Small** switches to a smaller companion, with the same conservative route clearance.

## Talk and walk

The private [Live Stories server](../scripts/live-stories/README.md#walking-and-talking) adds push-to-talk in the courtyard and on the room control strip. In AR, place the character first. Select **Talk**, say a short command, then select **Send**. In a full conversation, start with the command and add a question. Try “Follow me and tell me what the bike service includes.” Only the question continues to the conversation. Use **Move** during a reply to give a separate movement command, then **Send**. This path ignores extra questions. **Stop** cancels speech. **Stay** stops walking. In the courtyard, **More** also has a field to type in instead.

| Try saying | What the character does |
| --- | --- |
| “Walk with me” or “Follow me” | Walk along a little ahead of the wearer and to a side, where they see it, at their pace. In a passage it goes on ahead or comes after them. It hurries, at up to 1.6 m/s, when it has fallen behind, and waits where there is no way until there is one. |
| “Come here” | Approach once, leaving space. |
| “Stand in front of me” | Walk round into the wearer's view, about a metre and a half away. |
| “Come closer” | Come up to a little over a metre from the wearer, and nearer still when asked again. |
| “Step back” | Take a step or two away from the wearer, facing them. |
| “Walk left” or “Walk right” | Aim to the wearer's side based on the view at command time. |
| “Walk around” | Explore: walk to a spot nearby, pause, and go on to another until the next command. |
| “Wait here”, “Stay” or “Stop walking” | Cancel the route and stop following. |

Only final visitor input can move the character. A phrase like “follow me on social media” stays in conversation. The page reads your words with the app's own grammar and acts on these commands alone, one per turn. Of two commands in one turn it obeys only a stop. Without one, both stay in conversation, and so does an order that only the app's scenes can carry out, such as “sit down”. A distance or a pace is not passed on, so “take three steps back” is the same as “step back”. Speech can be misheard. Use the on-screen **Stay** control at any time. Relative moves can shorten at the edge of a small floor and will stop if their destination is blocked.

## Try a simulated Quest 3 on a computer

Run these from the repository root after installing the workspace and Playwright Chromium. Leave the preview running on port 5191. The utility opens an isolated browser with an IWER Quest 3 profile and the synthetic environment module's meeting room. The gray room represents a capture. This is a single-view simulation with scripted input available for testing.

```sh
pnpm exec playwright install chromium
node scripts/simulate-avatar-walk.mjs moon
```

Add `--voice` for the command server on port 5196 or `--live` for the conversation server on port 5179. Start that server first. Allow microphone access only when you choose to speak.

Use **How to walk** (the question mark) for the input guide. In the simulator a mouse click emulates the trigger. Press **G** to squeeze and release the controller grip. Add `--hands` to start with a simulated pinch instead. For an automated placement, walk, follow and stop check, run both profiles.

```sh
node scripts/simulate-avatar-walk.mjs --check moon
node scripts/simulate-avatar-walk.mjs --check --hands wheels
```

Use `--voice` on both commands with the local command server to check that a delayed transcript cannot restart a stopped walk. Add `--port=5291` when your preview runs on another port.

Click open floor on the left to place Iris, then on the right to send her around the table. Use the strip in the scene to choose Follow. **More** on the strip has Closer, Back, Left, Right, Mark and Place. Press **A** or **D** to move sideways, turn with the **arrow keys** and press **R** to reset your view. **Exit** returns to the courtyard. Close the browser to quit. Replace `moon` with any story ID from the links above.

## Use a compatible headset browser

Open the same path from a trusted HTTPS origin, or with a device-local loopback preview in development. The computer's localhost address only works on that computer unless the port is forwarded. If embedded, the host must allow spatial tracking. Choose **Enter AR** and review the browser and system requests for access to your space. Use the controller trigger or a supported pinch ray. For Android XR simulation, use tracked hands and a pinch ray. Check that the room controls and contact shadow draw cleanly after the transition. The emulator may supply only a bounded square. Mark missing obstacles yourself. A successful emulator session does not establish hand input or floor tracking on Aura.

| What appears | What to do |
| --- | --- |
| Room floor | Check the scanned room. Select a clear starting spot at least 90 cm away. |
| Play area | The runtime supplied a boundary. Inspect the space and use **More → Mark** for missed objects. |
| Mark four corners | Select four floor points around a clear rectangle in order, including your standing position. Use **Undo** or **Reset** to start again. |
| No clear route | Pick a closer point with more clearance. Use **More → Place** if your starting location is blocked. |
| Waiting for space | Nothing is free where the character could go. It keeps trying, and walks on as soon as there is a way. |
| Step back onto the marked floor | You left the area the headset knows. The character waits, and walks on when you return. |
| Paused | The headset lost its position, or something else covered the view, for longer than a blink. Check your surroundings, then select **Resume** to carry on, or any other command. A reset of tracking space requires fresh placement. |

| Input | Selection | Stop walking |
| --- | --- | --- |
| Tracked hand | Point and pinch using the browser's primary select gesture | Select **Stay** |
| Tracked controller | Point and use the trigger | Select **Stay**, or squeeze and release the grip if the runtime supports it |
| Touch or mouse | Tap or click a destination | Press **Stay** |

The ray and ring show where the runtime is pointing. A coral target warns of a blocked or out-of-bounds destination. Pointing alone never selects anything. Hand tracking is optional. Walk uses the runtime target ray and select event, without recording or uploading joint positions. If a runtime supplies neither hands nor controllers, use its primary select action if available or return to the courtyard.

In AR the courtyard disappears. Select the floor again to send the character there. The strip fades as they walk and brightens when targeted. **More → Mark** toggles an obstacle. **Exit** ends the session and clears the room map.

## What runs locally

- The renderer shares the Live Stories rig. Traveled distance drives a captured walk cycle, scaled by measured stride. Idle, gaze and speech continue to use the existing performance code.
- A flat A* grid plans routes across the floor, as far as 20 m from the character. Its cells are 16 cm wide, or 8 cm where those find no way. A 29 cm character radius, an extra margin and a separate wearer exclusion constrain the route. Shortcuts and each step are checked for obstructions. A missing route stops the character or makes it wait. The planner, the walker and the command grammar are the app's own, in [packages/engine/src/walk](../packages/engine/src/walk), so the character moves by the same rules in the app's scenes.
- A gap in tracking of up to three quarters of a second goes unnoticed. The character stands still for it and then carries on. After a longer gap it never starts again by itself. The [tracking tests](../apps/web/src/walk/tracking.node.test.ts) check both.
- The runtime must provide `local-floor`. Room planes, a bounded reference space and CPU depth are optional. The planner intersects available bounds, projects tables and walls to the floor, opens a wall where the device reports a door in it and joins the floors on both sides, and keeps temporary depth obstacles for 3.5 seconds. It can only account for geometry the browser exposes and obstacles the user marks. It does not build a full 3D reconstruction or provide visual occlusion of the avatar behind real objects.
- Walk keeps room state in session memory and requests no raw camera feed. The static preview needs no account or microphone. The private Live Stories host can expose its separate **Talk** and **Send** controls. Speech and text then follow the existing voice server and Hub path. The local planner applies movement commands. No room geometry goes to the language model.

## Regression checks

```sh
pnpm exec vitest run --project scripts --project web-node --maxWorkers=2
node scripts/simulate-avatar-walk.mjs --check moon
```

The browser check expects the default static preview, with no voice button. It drives the mouse ray through placement, walk, arrival, Follow, lateral motion, a pause and Resume, Stay, a step back, a step closer and Exit. Check the images in `output/playwright/walk-*-*.jpg`. Confirm on each target headset that floor height, actual obstructions, tracking loss, boundary changes, input, frame rate and exit all behave correctly before enabling this in a release.

Run `node scripts/simulate-avatar-walk.mjs --voice --check moon` against the local command server to repeat the same route and a delayed-command test. The script submits a typed “Follow me”, holds the server response until the user has chosen **Stay**, and verifies that only a new command restarts the walk. No test microphone permission is needed.

The [command grammar tests](../packages/engine/src/walk/commands.node.test.ts), [movement parser tests](../scripts/live-stories/motion.test.mjs), [pending motion and speech tests](../apps/web/src/live/session.node.test.ts), [wearer-relative planning tests](../apps/web/src/walk/relative.node.test.ts) and [Android XR texture checks](../apps/web/src/walk/textures.node.test.ts) cover these behaviors separately.
