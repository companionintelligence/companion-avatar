# Companion Avatar mobile apps

Capacitor 8 shells around the web app that `apps/web` builds: an Android project in `android/` and an
iOS project in `ios/`. `cap sync` copies the web build (`../web/dist`) into each project, so the apps
run from their own origin and never load the website; `capacitor.config.ts` has no `server.url`, and
`tests/native-config.test.mjs` fails if one is added.

The Apple bundle ID and Android application ID are `com.companionintelligence.avatar`. Review the [native release tests](tests/release-candidate.test.mjs) before changing either project.

## Android

### Build

```bash
pnpm install --frozen-lockfile                   # from the repo root
VITE_XR_PACKAGE=mobile pnpm --filter @ci-avatar/mobile build:web:store
node apps/desktop/scripts/store-payload.mjs --assets
pnpm --filter @ci-avatar/mobile exec cap sync android
pnpm --filter @ci-avatar/mobile run notices      # THIRD-PARTY-NOTICES.txt and LICENSE.txt into the APK
cd apps/mobile/android
./gradlew assembleRelease                        # app/build/outputs/apk/release/
```

`run notices` writes `android/app/src/main/assets/licenses/` (ignored by git) with
`scripts/third-party-notices.mjs`: the web app's npm packages, every bundled avatar, animation and prop,
Capacitor's runtime and the Maven libraries Gradle resolves for the release build. It runs Gradle, so
sync first.

The release build is not debuggable and does not allow Android backup (`allowBackup="false"`: the
WebView's storage holds the user's settings and chosen server). On Android 12 and later a
device-to-device transfer can still copy the app's data; `dataExtractionRules` would stop that too.

### Signing

`app/build.gradle` signs the release build only when all four of these are set, from the environment
or from `android/keystore.properties` (ignored by git; see `keystore.properties.example`):

| Environment | keystore.properties | |
| --- | --- | --- |
| `KEYSTORE_PATH` | `storeFile` | the keystore file |
| `KEYSTORE_PASSWORD` | `storePassword` | its password |
| `KEY_ALIAS` | `keyAlias` | the key's alias |
| `KEY_PASSWORD` | `keyPassword` | the key's password |

With some but not all of them set, Gradle warns and the build stays unsigned. Keystores never go in the
repository.

### Versions

The [release candidate](../../release/candidate.json) selects Android 1.3.0 (504006) and Apple 1.3 (504006). Run `node apps/mobile/scripts/check-release.mjs` from the repository root. The [native release tests](tests/release-candidate.test.mjs) check for stale metadata across platforms. Both iOS configurations target iPhone and iPad. Confirm a fresh build number in each store before uploading. Update the candidate, Android and Xcode build numbers together.

Version 1.2, build 504004, has been in the App Store for iPhone and iPad since December 21, 2026. Apple received [iOS 1.3](STORE-PREP-IOS.md#13-review) for review on December 25, 2026. Its iOS build override was 504007. Both 504006 and 504007 have been used on iOS. Choose an unused build number before another upload. Run `VITE_XR_PACKAGE=mobile pnpm --filter @ci-avatar/mobile build:web:store` before syncing the web client into either mobile project. From the root, check the resulting files with `node apps/desktop/scripts/store-payload.mjs --assets`. The [manual workflow](../../.github/workflows/mobile-release.yml) defaults to a throwaway Android key and an unsigned iOS archive with both uploads disabled.

### Optional diagnostics

For the [mobile workflow](../../.github/workflows/mobile-release.yml), `XR_SENTRY_DSN` contains the public Avatar project address. For the local build above, supply it as `VITE_XR_SENTRY_DSN` in the build and verification environment. Leave it unset for an unconfigured build. Keep the old browser SDK variable unset. Verify the actual files after Capacitor sync, before signing.

**Settings → Share error codes** starts off. With a valid destination, a labeled mobile package can opt in without a server. A configured `VITE_API_BASE` adds an operator check before delivery. Read the [data fields and controls](../../docs/operations/error-reporting.md) and [public privacy notice](https://ci.computer/privacy/companion-avatar). The [native reporting tests](tests/reporting.test.mjs) check the expected destination and iOS privacy manifest. The [intercepted browser test](../../scripts/check-xr-consent.mjs) verifies the mobile web bundle. Repeat the switch, relaunch and cancellation checks on both signed shells.

### Releases

Use [mobile-release.yml](../../.github/workflows/mobile-release.yml) for the June APK and AAB. It builds the mobile payload. Confirm the installed APK uses the `mobile` channel and the intended signing key before offering an update. For the separate [GitHub prerelease workflow](../../.github/workflows/native-release.yml), select `android_signing=skip` when preparing desktop installers. Do not distribute a mobile app carrying desktop web settings.

The GitHub workflow supports these signing choices.

- `keystore`: the release key, from the repository secrets `AVATAR_KEYSTORE_BASE64` (the keystore,
  base64), `AVATAR_KEYSTORE_PASSWORD`, `AVATAR_KEY_ALIAS` and `AVATAR_KEY_PASSWORD`. The job decodes the
  keystore into the runner's temp folder and passes the four values to Gradle as the variables above.
- `throwaway` (default) makes a temporary key for a dry run.
- `auto` (optional): `keystore` when all four secrets are set, else `throwaway`.
- `skip`: no APK.

The file name says which key signed it: `avatar-companion-<tag>-android-keystore-signed.apk` or
`…-throwaway-signed.apk`. Android installs an update only over an app signed with the same key, so a
build signed with a different key needs the installed app uninstalled first, and that deletes its data.
The release notes give the signing certificate's SHA-256.

People install the APK by sideloading: open it on the phone and allow the browser or file manager to
install unknown apps. Android 7.0 (API 24) or later.

### Servers

The page's origin is `https://localhost`. The app starts in demo mode (the avatar and scripted text
chat). For a language model, open Settings, pick **Proxy** with your BFF's `https://` chat URL or
**Ollama** with an `https://` address, and press **Check connection**. The WebView reaches HTTPS
servers only: cleartext traffic is off and the page is HTTPS. The BFF in `apps/proxy` allows
`https://localhost` by default, and so does Ollama.

Store preparation (Play listing, data safety, upload key and Play App Signing) is in
`STORE-PREP-ANDROID.md`. Nothing here uploads to Google Play.

## iOS

The iOS project builds in Xcode on a Mac. `pnpm --filter @ci-avatar/mobile sync:ios` copies the web
build into it with `THIRD-PARTY-NOTICES.txt` and `LICENSE.txt`. The commands for the simulator and for a
paired iPhone are in the root README ([iOS](../../README.md#ios)). `scripts/ios-archive.sh` makes an App
Store archive on your Mac; `.github/workflows/mobile-release.yml` makes one with
`scripts/ios-store-build.sh`. Both refuse a web bundle without the notices
([docs/RELEASE-PIPELINES.md](../../docs/RELEASE-PIPELINES.md)). Signing, App Store Connect and review are
in `STORE-PREP-IOS.md`; where each build ships is in [docs/PUBLISHING.md](../../docs/PUBLISHING.md).

The iOS app, like the Android one, asks before it sends anything typed or said to a server. Apple's speech
recognition is asked about by iOS itself, with its own alert, so the app shows no sheet of its own for it.
Review **Report** on generated replies separately from optional diagnostics.

**Settings → About** links the privacy policy and support pages, which open in the system browser. In the
iOS app, **Licences and notices** also shows `THIRD-PARTY-NOTICES.txt`, `LICENSE.txt` and the voice
detector's licences, from the app's own files; `sync:ios` writes the first two.

The iOS app's origin is `capacitor://localhost`, which the BFF does not allow by default: add it to
`APP_ALLOWED_ORIGINS`. Without it **Check connection** fails to reach the server
([docs/DEVICE-QA.md](../../docs/DEVICE-QA.md)). Reaching a server from the simulator or a phone also needs HTTPS: see
[Test with a backend](../../README.md#test-with-a-backend).

## Tests

```bash
pnpm --filter @ci-avatar/mobile test:native
```


### Play signing and distribution

The private US English draft reserves `com.companionintelligence.avatar` for the phone and Android XR routes. Coordinate distinct version codes and signing across phone and Aura uploads. Verify the upload certificate against Play Console after enrollment. The public app-signing certificate can differ from the upload certificate. Keep the upload key, Keychain password, backups and all unpublished binaries out of Git. Use a separate upgrade plan for direct APKs.

Run [the archive comparison](scripts/check_payload.py) against the specific mobile build used for sync before leaving the build environment. See [the pipeline instructions](../../docs/TESTING-PIPELINE.md#mobile-package-integrity).
