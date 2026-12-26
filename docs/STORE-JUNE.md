# Companion Avatar · store drafts for 1.3

> The message-box instructions below describe the 1.3 review build. For later builds, direct reviewers to
> **Chat** → **About this session** ([scripted session](../tests/scenarios/safety.spec.ts), [AI session](../tests/ai-notice.spec.ts)).

These are review drafts for the matching builds. Confirm the feature list on the device before use. Start with the [release gates](RELEASE-JUNE.md) and [test matrix](RELEASE-MATRIX.md). Use the [tour test](../scripts/check-tour.mjs) as the web walkthrough reference. The copy below is for the [1.3 candidate](../release/candidate.json) on every channel. The App Store listing of 1.2 still has its own. Keep private review notes out of public copy.

## Shared English copy

**Title**  Companion Avatar

**Subtitle**  3D characters you can talk to

**Short description**  Visit June, Maya, Theo, Iris and Felix, and let them show you around.

**Suggested keywords**  AI,LLM,VRM,chat,voice,virtual guide,assistant,computer history,retro,record shop,telescope,tour

**What’s new**

Four more people have opened their doors. Maya is in her kitchen, Theo in his bicycle workshop, Iris in the observatory and Felix in his record shop. Each of them shows you around, like June on the night shift.

They can move now. Tap the floor to send them there, or write “come closer”, “sit down” or “raise your hand”.

The new gallery has every character, with their moves and voices. Many of them have been rebuilt and look better up close.

A label on the message box now says whether you are talking to a scripted character or to an AI. It is never a person. Tap the label for numbers to call if you are in danger.

**App Store and Google Play description**

Step into somebody else’s day. June is on the night shift in a 1970s computer room. Maya is in her kitchen, Theo mends bicycles, Iris has a telescope and Felix sells records. Each of them shows you around.

LOOK AROUND

• Tap the floor to send your host there, or write “come closer” or “sit down”.

• Light the stove, turn the pedals, play a record or set the planets going.

• Drag to look around the room, or move in for a close-up.

• Read along in Chat, and turn the room sound on or off.

The tours use recorded lines. You can take them without a microphone, an account or an AI server.

CHOOSE WHO YOU TALK TO

• The gallery has more than 40 characters, from people to glowing shapes.

• Try their moves and their voices, or load your own GLB or VRM model from a link.

ASK YOUR OWN QUESTIONS

Connect a compatible AI server in Settings. You choose which server receives the messages you allow the app to send. Speech features depend on your device and provider. You can report a reply if your server supports reports.

NOT A PERSON

A label on the message box says whether you are talking to a scripted character or to an AI. Tap it for numbers to call if you are in danger. The app often does not notice by itself that somebody needs help. In an emergency, call your local emergency number.

Sharing technical error codes is optional and starts off. You can change that choice in Settings.

**Optional diagnostics for builds that include the setting**

You can turn on Share error codes in Settings to help us diagnose problems. It starts off. Sentry receives the app version, platform, error category, time, a random event ID and the network address. The report excludes your conversations, camera images and raw logs. Turn it off at any time.

**Desktop and Microsoft Store lead**

Take a short break in somebody else’s day. Visit June in Bay 07, Maya in her kitchen or Theo in his workshop, follow along in the chat and switch between the room and a closer view. The guided tours come with the app. Configure your own compatible chat service for open questions.

**Headset draft for the Unity experience**

Meet June in a reconstructed machine room. Follow her short guided introduction and look around the tape cabinets and consoles. Complete this description with the verified controller bindings, supported play space, comfort options, language and headset model for each build. Remove this instruction before submitting. Do not reuse mobile voice or chat claims without an in-headset test.

**Steam concept pending product eligibility**

A short guided visit to a 1970s data center. Meet June and discover how early computers stored and displayed information. Confirm the actual desktop depot, control scheme, duration and hardware requirements before publishing. List standalone VR and PC streaming only when each has its own passing test.

## Reviewer notes for the bundled mobile tour

1. Launch from a fresh install, read the introductory message and tap Continue. June is in Bay 07. If the app opens in another scene, open the gallery, choose **Scenes** and then **Night shift**.
2. Choose Tape drives. Check the spoken explanation and caption. Open Chat, read the question and reply, then collapse the transcript.
3. Choose Green screen. Change camera framing and toggle room sound. Use Stop during a reply, then start another.
4. Tap the floor. June walks there. Open **Move** and choose Sit down, then a gesture.
5. Open the gallery, choose **Scenes** and visit another host. Under **People**, choose another character.
6. Tap the label on the message box. The card says what the avatar is, what to do in an emergency and which numbers to call. Calling or writing to them leaves the app.
7. Test with the microphone denied and the network disabled. The bundled tours should remain usable. Demonstrate external chat separately if supplied in the submitted configuration. Provide an approved review account through the store’s private field only if required.
8. On a configured build, open Settings and locate **Share error codes**. Check that the switch starts off on a fresh installation and the tour works with it off. It takes effect immediately. The [consent checks](../scripts/check-xr-consent.mjs) cover the switch and event format. The separate Report action is for feedback about a generated reply.

Do not paste internal notes, test logins or conjectures about review status into public copy. Repeat this script for the exact signed product. Test the Apple server reporting path, safe areas, text scaling and screen reader flow. Check Android on a small phone, tablet and a low-storage device with a split install. Attach failures to the relevant channel before submission.

## Evidence and media checklist

| Surface | Capture list | Required decision |
|---|---|---|
| iPhone and iPad | Each form factor in Room, Tape drives mid-gesture, the rooms of the other hosts, the gallery, transcript, sound controls | Confirm paid rights, accessibility, rating, privacy answers and manual release. Capture on the selected build. |
| Android and Android XR | Phone, tablet and separate XR session with visible input | Confirm signing key, version codes, form factor delivery, Play Data safety and large download behavior. |
| Vision Pro, Quest and PICO | In-headset framing, actual pointer or controller selection and recenter | Verify session comfort, supported inputs and permissions on each headset. |
| Desktop and Steam | Full window at default size, resized chat, working controls, actual storefront-specific build | Check identity, accessibility, first run, updates and uninstall. Record the store’s requested crop and trailer separately. |
| Web and Hub | Public HTTPS guest tour, then distinct paired model demo if supported | Mark recorded speech and live chat correctly. The current Marketplace image pair has its own version. |

Keep social edits out of store preview slots. Re-record device-specific UI and follow [Apple preview specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/app-preview-specifications/). Save clean images and accessible descriptions. Suggested alt text for the wide shot is “June stands between reel-to-reel machines and a green display beneath a Bay 07 sign.”

Compare actual network requests on first run, opt-in recording, chat, diagnostics, memory, history, user reports and deletion with the [privacy policy](https://ci.computer/privacy/companion-avatar). Map the receiving party, retention, linked identifiers, opt-out and deletion procedure for each enabled service. Require support and privacy URLs to open from logged-out devices. Do not claim universal offline use or that microphone data always stays on-device.

## Video campaign

These are draft social edits of the [recorded web tour](../scripts/check-tour.mjs). The diagrams illustrate June’s answers. Keep them separate from captures of the product UI. Clear the exact voice, character, animation, music, typography and artwork for promotion. Check every destination account and handle, region, link, caption position and channel preview before scheduling.

| Film | Format | Suggested post |
|---|---|---|
| Two stops in 1976 | 30 seconds · 1920 × 1080 · YouTube, LinkedIn and X | It’s 1976 and you’re on the night shift. Where do you start, the tape drives or the green screen? Join June for a recorded tour of Bay 07. |
| Afterglow | 13 seconds · 1080 × 1920 · Instagram, TikTok, Threads and Facebook | The beam moves on. The glow stays behind. June has thirteen seconds to explain. What was your first computer screen like? |

Use the short question for a teaser after creative approval. Start the full walkthrough when the public web tour and its deep link pass a signed-out check. Follow with the short explanation and a single invitation to choose a stop. For each store, wait until the named version is visible and installable in that region. Record a fresh device-specific clip, show a real interaction and link only that listing.

Review starts, completions and outbound taps after 24 hours, 72 hours and seven days. Compare one hook at a time on the same network and format. Use consented, aggregate tour activity where available. Keep store installs separate from link taps. Pause affected posts if a listing disappears or the depicted interaction changes.
