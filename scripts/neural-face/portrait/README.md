# Private portrait receiver

This optional comparison runs beside June’s hybrid rig. The default web app never opens a portrait connection. The caller supplies a loopback-only relay, a permitted portrait at `/__portrait.png`, and a private origin. No model downloads or service credentials belong in this directory.

## Connect the comparison view

Run both installers with Playwright’s `page.evaluate` in a page that already displays the avatar. A disposable test page should own the receiver.

```js
await page.evaluate(require('./playout.cjs'))
await page.evaluate(require('./flash.cjs'), privateLoopbackLink)
```

The page must install `juneState()` and `juneMark(event, id, fields)` on window first. State returns the current turn’s string `id`, boolean `speaking` and `listening`, and `elapsed` in seconds from the scheduled Web Audio start. Use the audio sample clock. Optional clockMs interpolates coarse timer updates using the wall time of the scheduled start. The receiver bounds this within 24 ms of raw playback and always uses the raw clock to drop stale frames. A caller can provide an aligned, independently animated 3D portrait as `juneFallbackCanvas` before the turn starts. A preexisting `juneCanvas` selects a three-panel comparison instead of two. The receiver returns its output via `window.juneCanvas`.

For each turn, call `juneSend(id, pcm)` with only authorized synthesized mono 24 kHz Int16 samples. Never forward visitor audio. Race `juneGpuReady(id)` against the time left in the voice budget. Do not hold audio once that deadline has passed. `juneInterrupt(id)` invalidates decoded frames, tells the relay to stop and releases waits. The app still owns playback cancellation. Call `juneClose()` before disposing the page. Avoid logging the private link or the response text.

## Wire and timing

The relay greets the page with a ready message indicating 25 fps and a square 384 or 512 px image. It receives a speech header with id, rate and sample count followed by binary PCM. A frame header carries id, index, bytes, optional side and pts_ms equal to 40 times index. Each header is followed by one binary JPEG. The final event is done or stop. Relays may use another codec behind this browser boundary.

Frames older than 85 ms are discarded. The nearest available frame can lead by up to 20 ms. When assist is enabled the renderer waits for five contiguous frames at the playback position before switching away from local animation. This prevents brief bursts from flickering in and out after a stall. Raw display events under `juneGpuStats` distinguish actual GPU frames, late intervals and fallback selections. Frame age measures scheduling. Use the exported audio and visible lip motion to evaluate animation.

## Test without any avatar assets

```sh
node --test playout.test.cjs
node portrait.test.cjs
```

The browser test uses an in-memory portrait and fake transport. It requires the repository’s Playwright Chromium installation. Neither test needs a GPU worker, microphone, model weights or sign-in.
