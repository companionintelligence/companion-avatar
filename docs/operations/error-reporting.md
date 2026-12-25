# Error reporting for Companion Avatar

The June client offers **Settings → Share error codes** when the build has a valid reporting destination. It starts off. People can take the recorded tour without turning it on. Turning it off cancels pending attempts immediately. It cannot recall a delivered event. Read the [Avatar privacy notice](https://ci.computer/privacy/companion-avatar) and the [switch test](../../packages/core/src/components/control/ErrorSharing.dom.test.tsx).

This control covers the fixed JavaScript error codes below. Sending feedback about a particular generated reply uses its own confirmation and destination. A separately operated proxy has its own [server settings](#separate-proxy-and-legacy-sdk-settings). Unity and Unreal builds have separate code and release checks.

## Projects and configuration

Keep the existing Sentry projects in the `companion-intelligence` organization separate.

| Product | Project | Scope |
|---|---|---|
| Companion Avatar | `ci-avatar` | The clients built from this repository |
| Companion Scan | `ci-scan` | Scan builds only |
| Companion Compass | `ci-compass` | Compass builds only |

Use the Avatar project's **public ingestion address** for `XR_SENTRY_DSN` in the release environment. For a direct Vite build pass that value as `VITE_XR_SENTRY_DSN`. Vite embeds it in public files. Keep auth tokens, private keys, signing credentials and other projects' addresses out of client builds. Do not set the legacy browser variable `VITE_SENTRY_DSN` for June. The [artifact tests](../../apps/mobile/tests/reporting.test.mjs) check destination matching, SDK and credential markers, and Apple diagnostic declarations.

The [client implementation](../../packages/core/src/services/telemetry/xrDiagnostics.ts) accepts an HTTPS Sentry SaaS project address with a public key, a supported ingestion host and a numeric project ID. A missing or invalid address leaves the new switch unavailable. A nonempty XR address suppresses the legacy browser SDK even if the XR address is invalid. See [SDK precedence tests](../../apps/web/src/lib/telemetry.init.node.test.ts).

### Which builds ask an operator?

| Build | Channel | Permission after the local switch is on |
|---|---|---|
| Browser, WebXR and container | `web` (default) | The browser requires an affirmative operator response for each attempted category. The default route is the same origin. [Pages](../../.github/workflows/pages-deploy.yml) supplies the XR address only when a proxy URL is configured. |
| Capacitor iPhone, iPad and Android | `mobile` | The [mobile workflow](../../.github/workflows/mobile-release.yml) sets the package label. A serverless package asks only the user. A configured API base adds an operator check. An unlabeled mobile store build without an operator route omits the setting. |
| Tauri desktop | `desktop` | Set the label for the web bundle embedded in the installer. Serverless packages use local permission. Confirm the desktop channel in the actual bundle. |
| WebSpatial | `vision` | The [IPA wrapper](../../apps/vision-pro/scripts/store-build.mjs) passes the channel and public address to the child build. Check the hosted site separately. A standalone browser preview does not establish the installed headset's behavior. |

Set the native label with `VITE_XR_PACKAGE` at build time. A configured operator takes precedence on every channel. Supply **one** of `VITE_XR_PROXY_URL` or `VITE_API_BASE`. Both together, an unsupported channel, credentials in the operator URL, a non-HTTPS URL, query parameters or a fragment disable this configuration. Changing the chat provider in Settings does not rewrite these build inputs. See [client consent tests](../../packages/core/src/services/telemetry/xrDiagnostics.dom.test.ts).

For an operator-managed build, the client asks for `GET /api/config/telemetry` under the operator's base path. A terminal `/api/chat` is stripped before appending that route. Only an HTTP success with JSON `{"enabled":true}` permits sending. The result represents the operator's permission only. A redirect, failure, timeout or missing route prevents delivery. The client checks local permission again immediately before sending. The entire attempt has a five-second timeout. Do not proxy the permission request to an unrelated public API. Verify cross-origin access from the intended client separately from the chat preflight.

The [proxy route tests](../../apps/proxy/test/routes.config.test.ts) cover `CI_LOCAL_ONLY=true` and `CI_TELEMETRY=off`. Either setting on the proxy denies the operator check, even if a visitor opted in. Local-only takes precedence. The endpoint does not return a project address or require a proxy DSN. An unset veto can allow an attempt but cannot opt in the visitor. Serverless packages have no operator to consult.

## What a report contains

The [intercepted browser check](../../scripts/check-xr-consent.mjs) asserts the complete envelope. The only two messages are `avatar.xr.runtime_error` and `avatar.xr.unhandled_rejection`. Each event includes a random event ID, integer timestamp, JavaScript platform, error level, package channel and a release identifier derived from [candidate.json](../../release/candidate.json). For build 504006 that identifier is `companion-avatar@1.3.0+504006`.

The handler never reads the thrown value or rejection reason. It excludes exception text, stack traces, raw logs, prompts, replies, audio, images, account identifiers, camera data and location. The request to Sentry omits credentials and the referrer. Sentry receives the network address as part of the connection. Check IP scrubbing and retention in the destination project before release. This mechanism does not record native crashes, replay sessions or measure conversation latency.

The preference is local to the browser origin, channel, ingestion host and project. The client attempts each category at most once per page load, including failed attempts. A rate-limit response stops further reports for that client instance. There is no offline queue. If storage fails while disabling sharing, the current instance blocks delivery and displays a warning. Verify the saved preference before relying on it after a reload.

## Verify without sending data

Start in a clean checkout. The [June rehearsal](../../.github/workflows/june-candidate.yml) first checks unconfigured bundles. Its final step builds fresh test bundles with a synthetic project address. Never distribute those fixtures. Run the [diagnostics checks](../TESTING-PIPELINE.md#diagnostics-and-consent) before copying a production build into a shell.

| Failure | What to inspect |
|---|---|
| No setting appears | Confirm the correct app, the public address at build time, the channel label and operator URL. Run [the artifact checker](../../scripts/check-xr-reports.mjs) against the exact directory packaged. |
| Setting is on but there is no event | Check local storage, operator permission, origin policy, network restrictions and category suppression. Reproduce with the intercepted harness using a fresh page. Do not trigger a customer error. |
| Unexpected destination or SDK marker | Halt that build. Remove inherited legacy inputs, rebuild from clean output, then check the package again. A successful static scan alone cannot prove runtime delivery. |
| A user reports unintended sharing | Turn off sharing locally and block the operator route where applicable. Isolate affected releases, preserve non-content evidence and review the destination, consent history and public notice. |

## Separate proxy and legacy SDK settings

The Node proxy and older browser builds have a different, opt-out SDK path. Do not infer the June user's choice from these settings or reuse the Avatar client DSN for server logs.

- **Node proxy.** [Settings tests](../../apps/proxy/test/telemetry.settings.test.ts) cover the runtime `SENTRY_DSN`, local-only and operator switches. Without a DSN the proxy SDK stays off. With one, either veto disables it. To keep server telemetry disabled, leave the server DSN unset and verify the deployment environment. Set the operator veto too if clients must be blocked. The [bootstrap](../../apps/proxy/src/instrument.ts) removes captured locals and automatic exception handlers, disables traces and profiling, and omits the server name.
- **Older browser builds.** [Initialization tests](../../apps/web/src/lib/telemetry.init.node.test.ts) cover the legacy `VITE_SENTRY_DSN` path. When configured on its own, it checks the proxy before SDK initialization and disables console breadcrumbs. That initialization check differs from June's per-category consent check. Rebuild without this variable before testing the new consent flow.
- **SDK event scrubbing.** The [proxy tests](../../apps/proxy/test/telemetry.scrubEvent.test.ts) and [browser tests](../../apps/web/src/lib/telemetry.node.test.ts) exercise redaction of conversation fields, credentials, identity headers, home directories, request bodies and URL parameters. Keep the shared fixtures and key filters aligned. Free-form exception strings can contain sensitive prose even after pattern filtering. Avoid placing user content in thrown messages or logs.

### Maintaining the proxy

The proxy's [configuration tests](../../apps/proxy/test/telemetry.settings.test.ts) cover the `SENTRY_ENV`, `APP_ENVIRONMENT` and `NODE_ENV` fallback order. `SENTRY_RELEASE` overrides the release assembled from the component and `APP_VERSION`. Keep those labels distinct from client release IDs. An operator can verify the effective proxy status and disabled reason at startup without printing addresses or credentials.

Keep [instrument.ts](../../apps/proxy/src/instrument.ts) first in [server.ts](../../apps/proxy/src/server.ts) so SDK initialization precedes route imports. When changing the integration, check that an unconfigured proxy retains Node’s default crash behavior. In a synthetic test process with reporting enabled, check that fatal errors still exit with status 1 after a bounded flush, and that termination signals are re-raised once. Test with isolated synthetic input and a mock transport. Never trigger a crash on a running customer service.
