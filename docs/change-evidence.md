# Change and release evidence

In a PR, link the issue or change brief and the checked commit. Use synthetic
accounts and recordings for QA. Identify the device, platform, and build for
each claimed result.

| Change | Evidence |
| --- | --- |
| Web, proxy, or component behavior | Run the relevant tests and the [test workflow](../.github/workflows/test.yml) for lint, unit and component tests, web build, telemetry bundle gate, and Storybook build. For interaction or accessibility changes, link a representative story or browser run. |
| XR, conversation, audio, or input behavior | Reproduce the behavior on the relevant target when available. For a registered conversation rule, link its conformance result. Describe whether coverage used a browser, emulator, or physical hardware. |
| Desktop or mobile release | Link the [native build](../.github/workflows/native-build.yml), [native release](../.github/workflows/native-release.yml), or [mobile release](../.github/workflows/mobile-release.yml) run and exact artifact. Record signing, notarization where applicable, install or upgrade, and store submission separately. |

For a release, retain the prior known-good version and note user-data or
platform migrations. A passing web build supplies web evidence. Store and
native signing evidence comes from the corresponding release runs.
