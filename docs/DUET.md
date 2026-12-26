# Two voices

In the web app, open **Gallery → People → Two voices** or visit [the rehearsal room](https://opencompanion.org/?duet=1).
Choose a script and two different presenters. Select **Play scene** to start at the first line.
Use **Stop** or Escape to interrupt. Leaving the tab also stops playback. The transcript highlights each line as it starts.

The two scripts use prerecorded synthetic speech. Either presenter can play either part.
The actors use the same neural heads and Rocketbox bodies as the ordinary scene.
The voices come from the character catalog. To regenerate just the changed lines, follow
[the voice recording script](../scripts/voices/record.mjs).

## Rehearse another conversation

1. Prepare an audio file for each line. The browser must be able to decode it. PCM WAV is a good first choice.
2. Save a UTF-8 JSON file following this example. Speaker 1 stands on the left. Speaker 2 stands on the right.
3. Open **Use your own recordings**. Select the JSON and all its audio files together.
4. Check the captions under the cast, then play the scene. Swapping presenters moves the actors between roles and keeps the supplied audio with its role.

```json
[
  { "speaker": 1, "text": "Did you hear that?", "audio": "one.wav" },
  { "speaker": 2, "text": "The tape just finished.", "audio": "two.wav" }
]
```

Use exact file names, including extensions. The importer only matches selected files. It never fetches a path or URL from a script.
The limit is 2–12 lines, 240 characters per caption, 30 seconds per line, 120 seconds of audio overall and 24 MiB of audio files.
Keep the JSON below 16 KiB. Local files disappear from the studio when you reload. Exported videos include both voices, so keep private recordings private.

## Timing and verification

The studio schedules alternating parts on one Web Audio clock, with 240 milliseconds between files.
Only the active presenter gets the current line. Bundled clips include phoneme timings. For imported recordings the face estimates mouth shapes from the words, duration and audio.
The app does not generate replies or contact a voice service in this mode. A dialogue produced elsewhere can be loaded as a local script.

- [Playback and import tests](../apps/web/src/duet/audio.node.test.ts) exercise both actors on one speech clock, interruption, stale callbacks and invalid input.
- [Recording tests](../packages/core/src/services/tts/recordings.node.test.ts) check each voice file and the order and timing of its mouth shapes.
- [Gallery story](../packages/core/src/components/gallery/Gallery.stories.tsx) checks discovery from the People tab.

## Save the performance

Choose **Export video** and keep the tab visible. The app replays the scene once and records the canvas and its two voice tracks. The script panel and microphone stay out of the file. Review the result under the stage, then choose **Save MP4** or **Save WebM**. Available formats depend on the browser. Frame rates are capture targets. The hardware and scene determine the recorded frame rate.

Keep the tab open until the download completes. Stopping playback, hiding the page or choosing **Cancel export** discards the unfinished take. A failed MP4 export offers a WebM retry when the browser supports it. See the [capture tests](../apps/web/src/cinema/record.dom.test.ts) for cancellation, media cleanup, duration limits and file finalization.
