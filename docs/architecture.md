# Architecture of Companion Avatar

How the whole system fits together: a talking, emoting 3D avatar you converse with, in
the browser and in XR. This doc is the map; [`animation.md`](animation.md) describes how the
body moves (gestures, personalities and the mixer), [`avatar.md`](avatar.md) details the avatar
+ facial systems, and [`SCENES.md`](SCENES.md) lists the scenes and what can be asked for in them.

## What an "embodied agent" is here

A normal chat agent returns text. An **embodied agent** turns each response into a
performance: the avatar **speaks** (TTS), **lip-syncs** (visemes), shows a **facial
emotion** (emote), and **moves its hands** with the words — rendered as a 3D character
on desktop, mobile, or a spatial headset. Two puppetry systems run in parallel: one for
the **face** (visemes + emotes), one for the **body** (steps, gestures and talking hands,
laid over the animation mixer).

The avatar also does what the visitor asks: it walks, sits, shows things and makes
gestures. Orders come from the visitor's words and buttons. A reply can give none
([test](../packages/core/src/services/useAgent.stage.dom.test.tsx)), though it can name
a clip to play at a word ([how](animation.md#the-mixer)).

## Monorepo

```mermaid
flowchart TD
  subgraph packages
    core["packages/core<br/>shared library: services + scene + UI + platform"]
    engine["packages/engine<br/>rigs · lip-sync · motion · walking · orders"]
  end
  subgraph apps
    web["apps/web<br/>WebXR SPA · marketplace container (nginx)"]
    vp["apps/vision-pro<br/>WebSpatial / visionOS"]
    proxy["apps/proxy<br/>BFF: /api/chat · /api/tts (Hono)"]
  end
  web --> core
  vp --> core
  core --> engine
  web -. "same-origin /api" .-> proxy
  proxy -. "upstream" .-> ext["Ollama / OpenAI-compat / CI-Server / CosyVoice"]

  assets["assets/{avatars,animations,environments,voices}<br/>single source"] -->|"pack-assets.mjs (pre-build)"| web
  assets -->|"pack-assets.mjs"| vp
```

| Package / App | Stack | Role |
|---|---|---|
| `packages/core` | React 19 · three.js · @react-three/fiber · @pixiv/three-vrm | All services, the 3D scene, UI components, platform tiers — consumed by every app |
| `packages/engine` | TypeScript · three.js | What needs no page: rigs, lip-sync, motion, walking and the orders to the avatar. Its tests run in Node |
| `apps/web` | Vite 6 · nginx | The WebXR SPA; built into the marketplace container |
| `apps/desktop` | Tauri 2 | The web build as an app for macOS, Windows and Linux |
| `apps/mobile` | Capacitor 8 | The web build as an app for iPhone, iPad and Android |
| `apps/vision-pro` | Vite · `@webspatial/*` | Native spatial build (visionOS; Android XR / Pico roadmap) |
| `apps/proxy` | Hono · Node ≥20 | Same-origin BFF that streams chat + TTS from a configurable upstream, keeping keys server-side |

## The embodied-agent pipeline

```mermaid
flowchart LR
  mic([Mic]) --> vad[VAD] --> stt["STT / Whisper"]
  txt([Text input]) --> agent
  stt --> agent{{useAgent<br/>orchestrator}}
  agent -->|"orders"| stage[Stage<br/>walks · gestures · things]
  agent -->|"the rest"| llm[LLM<br/>Ollama · OpenAI · proxy · WebLLM]
  llm --> resp[Response text]
  resp --> tts[TTS<br/>word timings]
  resp --> emo[emotion detect]
  tts --> vis[Viseme service<br/>lip-sync]
  tts --> hands[Talking hands]
  emo --> face[Emote service<br/>facial expression]
  vis --> rig
  face --> rig
  hands --> rig
  stage --> rig[Avatar rig]
  rig --> render[["three.js render<br/>WebGL · WebGPU · WebXR · WebSpatial"]]
```

## A conversation turn (sequence)

The load-bearing wiring lives in `useAgent.ts`: it carries out the orders in what the visitor
said, sends the rest to the model, and has the face, the mouth and the hands go with the reply.

```mermaid
sequenceDiagram
  participant U as User
  participant AG as useAgent
  participant ST as Stage (orders)
  participant LLM as LLM service
  participant TTS as TTS service
  participant EM as Emote (face)
  participant AN as Animation (body)
  participant VI as Viseme (lip-sync)
  participant AV as AvatarModel (useFrame)

  U->>AG: text / speech (STT)
  AG->>ST: takeOrders(text), carried out at once
  AG->>LLM: what is left of it (stream)
  LLM-->>AG: response text (chunks)
  AG->>TTS: synthesize → word timings (whisper)
  Note over AG: createReactionFromMessage(text)<br/>detectEmotionFromText → emotion + intensity
  AG->>EM: performAction({emotion})
  AG->>AN: performAction({clip}) for a [gesture:NAME] tag
  AG->>VI: generateSequence(whisper)
  loop every frame
    ST->>AV: where it stands, sits, looks and reaches
    AV->>AN: update(delta)
    AV->>VI: update + applyToRig(delta)
    AV->>EM: update + applyToVRM/MorphTargets
  end
  Note over U: a new message or utterance, or Stop, cancels the reply<br/>(cancelTurn): the LLM stream, the speech and the tags
```

A sentence that is only an order asks no model
([test](../packages/core/src/services/useAgent.stage.dom.test.tsx)). The avatar carries it out and, where there is
something to say, says a few words of its own. [`SCENES.md`](SCENES.md#how-it-works) says how an order gets from
the words to the walk.

## Service orchestration

`useAgent(config)` instantiates and wires every service; components read the resolved
services off it. All services are pure state machines updated per-frame from `AvatarModel`.

```mermaid
flowchart TD
  useAgent --> conversation
  useAgent --> llm
  useAgent --> tts
  useAgent --> stt
  useAgent --> vad
  useAgent --> visemes
  useAgent --> emotes
  useAgent --> animations
  useAgent --> stage
  llm -->|response| reaction["integration/<br/>createReactionFromMessage"]
  reaction -->|"{emotion}"| emotes
  llm -->|"[gesture:NAME]"| animations
  tts -->|whisper| visemes
```

| Service | Module | Responsibility |
|---|---|---|
| LLM | `services/llm` | Chat completion (Ollama / OpenAI-compat / same-origin proxy / in-browser WebLLM); `AbortController` cancellation for barge-in |
| TTS | `services/tts` | Speech synthesis + word/viseme timings (`whisper` data) that drive lip-sync |
| STT | `services/stt` | Whisper transcription of mic input |
| VAD | `services/vad` | Voice-activity detection to gate STT |
| Viseme | `services/visemes` | `whisper → sequence → rig`; 14 Oculus visemes (GLB) or 5 VRM mouth expressions — see [avatar.md](avatar.md#face-system-a--visemes--lip-sync) |
| Emote | `services/emote` | Emotion → facial morphs/expressions + blink/gaze + barge-in relax |
| Animation | `services/animation` | The body **mixer** — the idle, the clips a reply names, crossfade and queue — see [animation.md](animation.md#the-mixer) |
| Stage | `services/stage` | Orders to the avatar's body, what it answers to them, and the buttons for them — see [SCENES.md](SCENES.md) |
| Characters | `services/characters` | Who the avatars are, their voices and clothes, and the shelves of the picker — see [avatar.md](avatar.md) |
| Conversation | `services/conversation` | Message history |
| **Agent** | `services/useAgent` | Orchestrates all of the above into one `agent` object |

## Rendering & platform

`Scene3D` mounts the room of the open scene, and a `Stage` with `AvatarModel` on it, inside an
`@react-three/xr` session; `packages/core/src/platform`
detects the **surface** and has a render preset for each, which no app reads yet (see [WEBSPATIAL-PLAN.md](WEBSPATIAL-PLAN.md)).

| Surface | Detect | Render preset (DPR · shadows · post · foveation · WebGPU · fps) |
|---|---|---|
| desktop | default | 2 · soft · high · 0 · yes · 60 |
| mobile-ios / android | UA | 1.5 · none · low · 0 · no · 30 |
| quest | `OculusBrowser` | 1.2 · none · off · 1.0 · no · 72 |
| vision-pro | `visionOS\|WebSpatial` | 1.0 · none · medium · 0.5 · yes · 90 |

The web app, also inside the native shells, and the Vision Pro app render with WebGL, and neither looks for a WebGPU
adapter before the scene is drawn ([test](../packages/core/src/components/scene/rendering/RendererConfig.node.test.ts)).
A trial is the one exception: on a desktop, `/?env=retrofutura&renderer=webgpu` waits for an adapter for up to 1.5 seconds
and draws Bay 07 with WebGPU if there is one
([test](../packages/core/src/components/scene/rendering/guideRenderer.node.test.ts)). The avatar has a material for that
(`MToonNodeMaterial`). XR uses WebXR in the browser and WebSpatial in the native builds. What a visitor sees and does in a
headset, or through a phone's camera, is in [HEADSET.md](HEADSET.md).

On a flat screen the camera stands in for the visitor and has a place of its own in the room. It turns to keep the avatar
in the picture, stands back to see all of it, comes along when it goes far, and is in its place again when the avatar
returns ([`onlooker.ts`](../packages/core/src/components/scene/stage/onlooker.ts),
[test](../packages/core/src/components/scene/stage/onlooker.node.test.ts)). A thing that the avatar shows comes into the
same picture, clear of the logo, the chat and the bar that a host has across the top of a phone
([test](../packages/core/src/components/scene/stage/uncovered.dom.test.ts)). A drag or a pinch gives the camera another
place. The framings and **Recenter** bring it back to the avatar, wherever that is by then
([`useCameraFraming.ts`](../packages/core/src/components/scene/useCameraFraming.ts),
[test](../packages/core/src/components/scene/useCameraFraming.dom.test.ts)). A headset moves its own camera.

## Deployment

```mermaid
flowchart LR
  subgraph container["Marketplace container"]
    nginx["nginx<br/>serves apps/web/dist<br/>/config.json (env) · /api → proxy"]
    proxysvc["proxy (BFF)"]
  end
  nginx --> proxysvc
  proxysvc -->|host.docker.internal| ollama["Ollama / CI-Server"]
  runtipi["runtipi / Hub"] -->|"env: APP_OLLAMA_URL …"| nginx
```

Runtime config is generated from env into `/config.json` at container start (no rebuild to
retarget an LLM), merged as `localStorage > /config.json > build-time defaults`.

## Where to look next

- **How the body moves: gestures, personalities and the mixer** → [`animation.md`](animation.md)
- **The scenes, their hosts, and what to ask for** → [`SCENES.md`](SCENES.md)
- **Avatars, the rig contract, visemes/emotes, facial tiers, the HumGen→VRM pipeline** → [`avatar.md`](avatar.md)
- **Virtual and augmented reality: the panel, moving, the avatar in your own room** → [`HEADSET.md`](HEADSET.md)
- **Testing (unit → visual WebP → E2E)** → [`TESTING-PIPELINE.md`](TESTING-PIPELINE.md)
