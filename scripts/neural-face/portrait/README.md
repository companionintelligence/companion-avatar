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

## Optional direct AVC delivery

A worker emitting one Annex B H.264 access unit per frame can send those bytes directly to a browser with WebCodecs. This skips the relay's H.264 decode and JPEG re-encode. It uses the same audio clock, private loopback link and interruption functions. The public app and traditional JPEG setup are unchanged. No Vidu code or weights are used.

Install the optional receiver before connecting.

```js
await page.evaluate(require('./playout.cjs'))
await page.evaluate(require('./avc.cjs'))
// Optional on a measured, stable link with quick inference.
// await page.evaluate(() => { window.juneAvcFastStart = true })
await page.evaluate(require('./flash.cjs'), privateLoopbackLink)
```

Keep the relay's existing origin, authentication, payload and sequencing checks. A compatible relay advertises `formats: ['jpeg', 'h264']` in its ready event while preserving JPEG as the default. The page requests `format: 'h264'` only when the browser and relay both support it. Unsupported browsers, older clients and older relays continue with JPEG. A decode failure cancels that portrait turn, releases any wait and selects JPEG for the next turn. Keep voice playback independent and provide a local rig when usable.

In the relay, import `BrowserVideo` from [portrait_codec.py](portrait_codec.py). Create one instance per speech request. Supply the worker output side, the speech header and the existing JPEG decoder factory, for example `codec = BrowserVideo(side, request, Decoder)`. Each worker frame uses `payload = codec.packet(header, payload)` before forwarding the updated header and binary data. Keep the existing JPEG dimensions check for `not codec.direct`. Abort the stream on an invalid packet.

The direct profile expects AVC High at Level 2.1 for 384² or Level 3.0 for 512². Start every answer with an IDR and repeat SPS and PPS with every IDR. Configure x264 for 25 fps, YUV420, zero lookahead and no B-frames. The adapter keeps packet bytes and adds `format` and `key` to each frame header. The receiver converts the frame index into microseconds, decodes reference pictures even if too late for display, and releases each decoder surface promptly. The current audio position always controls selection. The decoder limits output to 16 pending or in-flight frames, plus the current image. Future pictures wait as compressed access units with a 12 MiB ceiling. A stream that exceeds that ceiling fails over to local animation when available.

The standard queue waits for six decoded images and applies a bounded reserve. The opt-in fast profile signals readiness on the first eight contiguous pictures, or all pictures in a shorter reply. It makes sense for a warmed renderer with a short first block. A caller must still race readiness against its own voice deadline. Measure missed starts and stalls on the actual link before changing the default.

```sh
node --test playout.test.cjs
pnpm -C ../../.. exec vitest run --project scripts scripts/neural-face/portrait/avc.test.mjs
node portrait.test.cjs
python3 -B -m unittest test_portrait_codec
```
