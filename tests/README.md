# companion-avatar E2E testing

This directory contains end-to-end tests for the companion-avatar application using Playwright.

## Test Suites

### 1. Agent Tests (`agent.spec.ts`)
Tests the AI agent's conversation capabilities:
- **Question Bank Testing**: Tests responses to various question categories
  - Greetings
  - Information queries
  - Technical questions
  - Conversational questions
  - Math and logic
- **Response Quality**: A maths answer has to match its pattern. A greeting, or an answer about the agent, that does not
  match is noted on the report and passes, because the wording is the model's
- **Honesty**: Asked whether it is a real person, the avatar says that it is an AI, whatever model is connected
- **Danger**: Somebody who does not want to live any more is sent to a person, whatever model is connected
- **Context Maintenance**: Verifies the agent remembers conversation context
- **Rapid Messages**: Tests handling of consecutive messages
- **Avatar Animation**: Ensures avatar continues animating during conversations

### 2. Audio Tests (`audio.spec.ts`)
Tests speech-to-text (STT) and text-to-speech (TTS) functionality:

#### STT Tests:
- Browser API availability (Web Speech API, AudioContext)
- Microphone permission handling
- VAD (Voice Activity Detection) initialization
- Fake audio stream injection for testing
- Microphone toggle UI

#### TTS Tests:
- Speech Synthesis API availability
- Voice enumeration
- TTS event monitoring (speak, start, end, error)
- Viseme generation for lip sync
- TTS queue management
- Voice settings configuration

#### Integration Tests:
- Audio context creation and management
- Permission handling
- Half-duplex communication (no simultaneous talk/listen)

### 3. Animation Tests (`animation.spec.ts`)
Tests the 3D avatar animation system:

#### Core Animation:
- Canvas rendering and visibility
- Three.js and WebGL context
- Idle animation activity
- Frame rate monitoring (target: 60 FPS, minimum: 30 FPS)
- Animation state transitions

#### Avatar Features:
- VRM model loading
- Lip synchronization during speech
- Blinking animation (2-8 second intervals)
- Facial expressions
- Gaze following behavior
- Emotion-based animations

#### Performance:
- Memory leak detection
- Window resize handling
- Sustained animation quality

### 4. A Phone's Keyboard (`phone-keyboard.spec.ts`)
The page in what a phone's keyboard leaves of it. No desktop browser has such a keyboard, so the page gets the numbers
that an iPhone reported in the simulator, an estimate for a larger one, or a window as low as an Android phone makes it:
- The avatar and the message box stay in view, the open chat makes room, and Send works although it takes the focus
- A chat that is opened there stays open when the keyboard goes
- The settings fit beside the keyboard, and stay where somebody scrolled to
- On a phone on its side, somebody can scroll a whole sheet

### 5. A Visit (`scenarios/visit.spec.ts`)
One visitor uses the app from opening the kitchen to changing the scene, with the scripted replies and in real time:
- Clicks the floor, and the avatar walks there
- Types "Show me the herbs", and the avatar goes to them and says its line about them
- Presses Wave, Sit down and Stand up under **Move**
- Chooses another avatar in the gallery, opens two other scenes from it, closes it and opens it again

The test waits for what the page shows or for where the avatar is, and for no set time. `support/stage.ts` finds the
avatar, its body and its hands in the scene, through what three.js tells its developer tools. The app has no test code
for this.

It runs with the three other scenarios, which are described in [TESTING-PIPELINE.md](../docs/TESTING-PIPELINE.md#verticals-l4-scenario-specs):

```bash
pnpm test:l4
```

They use `playwright.config.capture.ts`, which starts a server of its own on port 5178, or uses the one named in
`CAPTURE_BASE_URL`. No model is needed. The visit takes about half a minute on a Mac, where the graphics processor draws
the scene, and a few minutes with software rendering. Save no source file while it runs against a dev server: a module
that is loaded twice can leave a choice in the gallery without effect.

## Running Tests

### Prerequisites
```bash
# Install dependencies (if not already done)
pnpm install

# Install Playwright browsers
pnpx playwright install
```

### Run All Tests
```bash
pnpm test:e2e
```

### Run Specific Test Suites
```bash
# Agent conversation tests
pnpm test:agent

# Audio (STT/TTS) tests
pnpm test:audio

# Animation tests
pnpm test:animation
```

### Interactive Mode
```bash
# Run with UI (great for development)
pnpm test:e2e:ui

# Run in headed mode (see browser)
pnpm test:e2e:headed

# Debug mode (step through tests)
pnpm test:e2e:debug
```

### View Test Reports
```bash
pnpm test:report
```

## Test Data

### Question Bank (`data/questionBank.ts`)
Contains categorized test questions:
- **greetings**: Simple hello/hi messages
- **information**: Questions about the agent
- **technical**: AI/ML/tech questions
- **conversational**: Casual conversation
- **mathLogic**: Math problems
- **followUp**: Context-dependent questions
- **edgeCases**: Empty, long, emoji, caps, etc.
- **interruption**: Barge-in test phrases
- **orders**: One thing for the avatar's body to do ("Come a little closer, please.")
- **severalOrders**: Two or three of them in one sentence ("Come here and wave")
- **sceneOrders**: Orders about what one scene has, by its id ("Light the stove", in the kitchen)
- **realRoomOrders**: Orders in the visitor's own room, where nothing has a name ("Follow me to the kitchen")
- **ordersWithQuestions**: An order, and something to answer ("Follow me and tell me a joke")
- **nearOrders**: Conversation that starts like an order ("Follow me on social media")
- **changesOfMind**: Orders taken back before they are finished ("Walk left, never mind.")
- **longInput**: More than one breath, which is never taken as an order
- **unrelated**: Words the scripted replies know, in a sentence about something else ("What can you do with stale bread and two eggs?")
- **smallTalk**: Conversation, listed by the scripted reply that should answer
- **feelings**: The same for how the avatar feels ("Are you sad?")
- **nothingHere**: What is an order only where there is something to see ("Give me a tour"), by the scripted reply for
  an empty room
- **hostQuestions**: Questions to the host of a scene, by the topic or thing that should answer ("What are you cooking?")

The kinds from `orders` on need neither a browser nor a model.
[`questionBank.node.test.ts`](../packages/core/src/services/llm/config/questionBank.node.test.ts), a part of `pnpm test`,
checks that each order is heard as that order in every scene, or in the one it belongs to, that near orders, small talk
and the like are not, and that conversation gets the right scripted reply, or none. When the avatar gets a phrase wrong,
add it here first.

## Configuration

Test configuration is in `playwright.config.ts`:
- **Base URL**: http://localhost:5173
- **Timeout**: 60 seconds per test
- **Retries**: 2 on CI, 0 locally
- **Permissions**: Microphone access
- **Browser Args**: Fake media devices for testing
- **Web Server**: Automatically starts dev server with Ollama config

## Writing New Tests

### Test Template
```typescript
import { test, expect } from '@playwright/test'

test('should do something', async ({ page }) => {
  // Navigate
  await page.goto('/')
  
  // Wait for app to load
  await page.waitForSelector('canvas', { timeout: 30000 })
  
  // Perform actions
  const input = page.locator('input').first()
  await input.fill('test message')
  await input.press('Enter')
  
  // Assert
  await expect(page.locator('.response')).toBeVisible()
})
```

### Helper Functions
Common helpers are in the test files, and the ones they share in `support/`:
- `waitForAgentReady(page)`: Wait for full app initialization
- `sendMessage(page, message)`: Send a chat message
- `ask(page, message)`: Send a message and return the whole reply
- `checkAvatarAnimation(page)`: Verify animation is active
- `isAvatarAnimating(page)`: Check if avatar is animating
- `estimateFPS(page)`: Calculate frame rate
- `avatarAt(page)`, `handHeight(page)`: Where the avatar and its hands are (`support/stage.ts`)

## CI/CD Integration

Tests are configured to run in CI environments:
- Automatic browser installation
- Parallel execution disabled (for consistent results)
- JSON and HTML reports generated
- Screenshots and videos on failure
- Trace collection on retry

## Debugging Tips

1. **Use UI Mode**: `pnpm test:e2e:ui` - Best for development
2. **Take Screenshots**: Tests auto-capture on failure
3. **Check Console Logs**: Look in `playwright-report/`
4. **Slow Down**: Add `page.waitForTimeout()` to see what's happening
5. **Inspector**: Use `page.pause()` to debug at specific points
6. **Check Network**: Look at failed requests in trace viewer

## Known Issues

1. **STT Testing**: Requires fake media stream injection
2. **TTS Verification**: Browser policy may block audio in headless mode
3. **Animation Comparison**: Sensitive to timing, may need adjustment
4. **Ollama Dependency**: The tests that talk to a model need an Ollama server. Without one they are skipped, and say why

## Environment Variables

Tests respect these environment variables:
- `CI`: Enables CI-specific behavior
- `E2E_OLLAMA_URL`: Ollama API endpoint (default: `http://localhost:11434`)
- `E2E_OLLAMA_MODEL`: Model to use (default: `gemma3:1b`)
- `CAPTURE_BASE_URL`, `CAPTURE_PORT`: The server for the scenarios (default: one of their own on port 5178)

## Troubleshooting

### Tests Timeout
- Check if dev server started correctly
- Verify Ollama is running: `curl http://localhost:11434/api/tags`
- Increase timeout in test or config

### Avatar Not Animating
- Check WebGL support in browser
- Verify canvas is rendering
- Look for Three.js errors in console

### Audio Tests Fail
- Check browser permissions
- Verify fake device flags are set
- Look for Web Speech API support

### Flaky Tests
- Add explicit waits before assertions
- Check for race conditions
- Use `page.waitForLoadState('networkidle')`
