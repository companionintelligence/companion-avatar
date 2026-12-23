# Companion Avatar · store drafts for June 1.2

These are review drafts for the matching builds. Confirm the feature list on the device before use. Start with the [release gates](RELEASE-JUNE.md) and [test matrix](RELEASE-MATRIX.md). Use the [tour test](../scripts/check-tour.mjs) as the web walkthrough reference. The [iPhone and iPad submission](../release/candidate.json) joined the review queue on December 20, 2026 with manual release. The copy below is for planning other channels. Keep private review notes out of public copy.

## Shared English copy

**Title**  Companion Avatar

**Subtitle**  Meet June on the night shift

**Short description**  Explore a 1970s computer room with June, your animated 3D guide.

**Suggested keywords**  avatar,virtual guide,computer history,mainframe,tape,retro,3d,voice,tour

**What’s new**

June is on the night shift in Bay 07. Pick the tape drives or the green screen to hear how they worked. Switch camera views, turn on the room sound and follow along in the transcript. On smaller screens, the transcript sits above the message field.

**App Store and Google Play description**

Step inside a 1970s computer room. June is waiting beside the tape reels, ready to show you why the last record takes so long to find.

Choose a stop to hear a short explanation. See how an electron beam leaves a green trace. Pull back for a room view, then move closer to watch June speak. Turn the room sound on or off and read the conversation at your own pace.

The guided tour uses recorded lines. You can take it without a microphone or a model account. For open conversation, configure a compatible server in Settings. Internet access, voice features and data handling depend on the provider you choose.

**Optional diagnostics for builds that include the setting**

You can turn on Share error codes in Settings to help us diagnose problems. It starts off. Sentry receives the app version, platform, error category, time, a random event ID and the network address. The report excludes your conversations, camera images and raw logs. Turn it off at any time.

**Desktop and Microsoft Store lead**

Take a short break in Bay 07. Choose a machine, follow June’s explanation in the chat log and switch between the room and a closer view. The guided tour comes with the app. Configure your own compatible chat service for open questions.

**Headset draft for the Unity experience**

Meet June in a reconstructed machine room. Follow her short guided introduction and look around the tape cabinets and consoles. Complete this description with the verified controller bindings, supported play space, comfort options, language and headset model for each build. Remove this instruction before submitting. Do not reuse mobile voice or chat claims without an in-headset test.

**Steam concept pending product eligibility**

A short guided visit to a 1970s data center. Meet June and discover how early computers stored and displayed information. Confirm the actual desktop depot, control scheme, duration and hardware requirements before publishing. List standalone VR and PC streaming only when each has its own passing test.

## Reviewer notes for the bundled mobile tour

1. Launch from a fresh install, read the introductory message and tap Continue. If the app opens in another scene, open Night shift with June in Settings.
2. Choose Tape drives. Check the spoken explanation and caption. Open Chat, read the question and reply, then collapse the transcript.
3. Choose Green screen. Change camera framing and toggle room sound. Use Stop during a reply, then start another.
4. Test with the microphone denied and the network disabled. The bundled tour should remain usable. Demonstrate external chat separately if supplied in the submitted configuration. Provide an approved review account through the store’s private field only if required.
5. On a configured build, open Settings and locate **Share error codes**. Check that the switch starts off on a fresh installation and the tour works with it off. It takes effect immediately. The [consent checks](../scripts/check-xr-consent.mjs) cover the switch and event format. The separate Report action is for feedback about a generated reply.

Do not paste internal notes, test logins or conjectures about review status into public copy. Repeat this script for the exact signed product. Test the Apple server reporting path, safe areas, text scaling and screen reader flow. Check Android on a small phone, tablet and a low-storage device with a split install. Attach failures to the relevant channel before submission.

## Evidence and media checklist

| Surface | Capture list | Required decision |
|---|---|---|
| iPhone and iPad | Each form factor in Room, Tape drives mid-gesture, Green screen reply, transcript, sound controls | Confirm paid rights, accessibility, rating, privacy answers and manual release. Capture on the selected build. |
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
