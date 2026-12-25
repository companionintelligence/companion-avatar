# Companion Avatar for visionOS

The [v1.2.0-rc.2 candidate](../../release/candidate.json) sets the app version to 1.2.0, Apple marketing version to 1.2 and build to 504004. Confirm that Apple has not already used this build and that the bundle ID matches the existing visionOS record. The separate iPhone and iPad release targets 1.2 in place of the 1.1 draft, with manual release. Check the visionOS listing independently.

## Verify the inputs

Use a clean release checkout on a Mac with Xcode and the visionOS SDK. Supply the values in an untracked `.env.local` inside `apps/vision-pro`. The [check](scripts/store-build.mjs) requires the registered team and bundle ID and public HTTPS endpoints without credentials or query strings.

| Variable | Purpose |
|---|---|
| `XR_TEAM_ID` | Apple signing team |
| `XR_BUNDLE_ID` | Existing visionOS bundle identifier |
| `XR_PRE_SERVER` | Staging WebSpatial site for the preview IPA |
| `XR_PROD_SERVER` | Approved WebSpatial site for the store IPA |
| `REPORT_ENDPOINT` | Destination for user-confirmed feedback on a generated reply |
| `XR_SENTRY_DSN` | Optional public ingestion address for the Avatar project, separate from reply feedback |
| `XR_VERSION` | Optional cross-check against the Apple marketing version |

Keep model credentials, Apple passwords and private QA settings out of this environment. The installed WebSpatial publisher logs parsed command options. The [package scripts](package.json) therefore use only its build command. Deno tasks delegate to the same local pnpm scripts. Neither task runner uploads an IPA or accepts an Apple password.

Run these checks from the repository root.

```bash
pnpm install --frozen-lockfile
node apps/mobile/scripts/check-release.mjs
node --test apps/mobile/tests/release-candidate.test.mjs apps/mobile/tests/reporting.test.mjs apps/vision-pro/scripts/store-build.test.mjs
pnpm --filter @ci-avatar/vision-pro check:avp
VITE_XR_PACKAGE=vision XR_ENV=avp pnpm --filter @ci-avatar/vision-pro build
```

The last command builds the spatial web client. Deploy the approved spatial build to its own HTTPS origin. The preview and store commands fetch the selected entry page and `/manifest.json` before signing. They require the spatial page marker and an exact JSON match to the local candidate. The offline `check:avp` command only validates configuration. A regular browser build cannot establish that the installed headset app works. The [Vite configuration](vite.config.ts) and [report tests](../../scripts/report-endpoint.test.mjs) check the HTTPS setting. Exercise the actual report flow and verify that the receiver returns a successful response to a consented report.

## Verify the spatial web client

The [wrapper](scripts/store-build.mjs) reads `XR_SENTRY_DSN`, rejects credentials in Vite variables and sets `VITE_XR_PACKAGE=vision` plus `VITE_XR_SENTRY_DSN` for its child build. When separately building the hosted web client with the command above, set `VITE_XR_SENTRY_DSN` to the approved public address in **that command’s environment only**. Supply the same value to `node scripts/check-xr-reports.mjs apps/vision-pro/dist`. Leave it unset for the unconfigured route. Do not persist this Vite variable in the wrapper’s environment.

Review [consent behavior](../../docs/operations/error-reporting.md) against the [public privacy notice](https://ci.computer/privacy/companion-avatar). The [artifact tests](../mobile/tests/reporting.test.mjs) distinguish a public project address from credentials. The [candidate workflow](../../.github/workflows/june-candidate.yml) scans a compiled browser fixture. Check the actual WebSpatial site and installed build for an initially unchecked **Share error codes** switch where configured. Verify local opt-in and revocation. If the build sets an operator route, verify that denial blocks the event.

## Produce a local IPA when authorized

```bash
pnpm --filter @ci-avatar/vision-pro build:avp
pnpm --filter @ci-avatar/vision-pro build:avp:store
```

The preview and store commands write separate directories under `apps/vision-pro/build`. They can invoke Xcode signing and provisioning. Neither command uploads. The wrapper passes the numeric build to WebSpatial, sets the marketing version through an Xcode configuration and checks the exported IPA for the XROS platform, bundle ID and both versions. It rejects an existing output folder.

The [application property list](scripts/Avatar.plist) supplies the microphone purpose and keeps default transport security. The wrapper checks both in the exported app. On a WebSpatial SDK update, compare the generated scene and URL configuration with this file before signing. No deep links are configured in this candidate.

Before any separately authorized upload, check the installed app on Vision Pro for launch, gaze selection, text input, microphone denial, resume, permissions and reply reporting. Verify the intended record and use an authenticated Apple upload tool. Review processing status and release controls in App Store Connect before submitting.
