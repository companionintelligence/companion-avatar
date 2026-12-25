# CI Portal sign-in and Companion Memory history

The app signs in to the CI Portal (`hub.ci.computer`) with the device grant, as client
`companion-unity-avatar`. In the Android and iOS apps it now also keeps that sign-in alive and can read
the person's history from their Companion Memory: the days they were active in the last 30, and a
day's places and trail. History is behind a build flag, `VITE_MEMORY_HISTORY_ENABLED=true`, and is off
by default. When it is on, it sits in Settings under the account section.

The rules and GraphQL documents are ported from Companion Compass in
[companion-unity](https://github.com/companionintelligence/companion-unity) (`PortalSignIn.cs`,
`MemoryConnection`, `MemoryHistory.cs`). The code is in `packages/core/src/services/account/` (sign-in,
renewal, transport, token store) and `packages/core/src/services/memory/` (finding the Memory, the
documents, the client and the History view's state). The sign-in reads history only. Recalling or
saving conversations with a Portal token is not part of this.

## What each build can do

| Build | Sign in | Stays signed in | Finds the Memory | Reads history | Suggestion |
|---|---|---|---|---|---|
| Android and iOS (Capacitor) | Yes | Renews 60 s before the hour runs out, while the app is open | Yes, from the Portal's list | Yes, from Memory 2026.12.5 or later | Test with a self-hosted Memory (below) |
| Website | Yes | One hour, then sign in again | No | No | Wait for the Portal and Memory CORS changes |
| Desktop (Tauri) | Yes | One hour, then sign in again | No | No | Add the Tauri HTTP plugin |
| visionOS | Yes | One hour, then sign in again | No | No | Wait for the Portal and Memory CORS changes |

Why only the phone apps:

- **Portal CORS.** The production Portal allows the app's origins only on the device grant
  (`/api/auth/device/code`, `/api/auth/device/token`) and the profile (`/api/auth/oauth2/userinfo`).
  A refresh to `/api/auth/oauth2/token` is a form POST, which the browser sends without asking first.
  The Portal would spend the refresh token, since each one works once, and the browser would then hide
  the answer. The person would be signed out by the attempt. So the website, desktop and visionOS
  builds keep no refresh token, never try a renewal, and never ask for `/api/users/me/apps`.
- **Native HTTP.** The phone apps send the refresh, the Portal's list and the Memory queries through
  `CapacitorHttp.request`, called directly. It runs outside the web view, so CORS does not apply. The
  `CapacitorHttp` setting in `apps/mobile/capacitor.config.ts` stays off: turning it on would patch
  `fetch` for the whole app and break the streamed chat.
- **Memory CORS.** Memory allows the Capacitor and localhost origins only.
- **Tokens stay in memory** in every build. Closing the app signs out. The seam for secure storage is
  `PortalTokenStore`, installed with `portalAccountSession.useTokenStore(store)`. A Keychain and
  Keystore implementation needs a native plugin that this change does not add.

## What waits on the owner

| Waiting on | What it unlocks | Suggestion |
|---|---|---|
| The production catalog's Memory at 2026.12.5 or later. The catalog installs 2026.12.1, which refuses this app's tokens. | History for anyone whose Memory the Hub installed | Publish Memory 2026.12.5 or later to the production catalog |
| opencompanion.org in the Portal's list for the device grant and userinfo. It has avatar.ci.computer and the Pages address (2026-12-25). | Signing in at the website's main address. Until then it works at avatar.ci.computer | Add the address beside the other two, with its test |
| Portal CORS for `/api/auth/oauth2/token` and `/api/users/me/apps`, for the app's origins: opencompanion.org, avatar.ci.computer, the Pages previews, localhost, `capacitor://localhost` and `tauri://localhost` | Renewal and finding the Memory in the website, desktop and visionOS builds | After it ships, widen the `kind === 'native'` checks in `portalAccountSession.ts` and `memoryLookup.ts` |
| Memory CORS for opencompanion.org, avatar.ci.computer and the Tauri and visionOS origins | History in those builds | Ship it with the Portal change |
| A Tauri HTTP plugin (`@tauri-apps/plugin-http`, scoped to the Portal and Memory hosts) | Desktop renewal and history, without the CORS changes | Return a native transport from `defaultHttpTransport()` for `isDesktopShell()` (see `httpTransport.ts`) |
| A Keychain and Keystore token store | Staying signed in across app launches | Choose a plugin, then decide about backups and the store privacy forms |

## Test against a self-hosted Memory from the Android or iOS app

You need:

- Companion Memory 2026.12.5 or later that the CI Portal lists for your account.
- An HTTPS address for it that the phone can reach: on the public web, or on your Private VPN with the
  phone joined to it. The apps refuse plain HTTP. A Memory set to "This machine only" can't be read
  from a phone.

Steps:

1. Build the web bundle with the flag on, then copy it into the native project:

   ```bash
   VITE_MEMORY_HISTORY_ENABLED=true pnpm --filter @ci-avatar/web build
   pnpm --filter @ci-avatar/mobile exec cap sync android   # or: pnpm --filter @ci-avatar/mobile sync:ios
   ```

   Then build and run the app as `apps/mobile/README.md` describes.

2. In the app, open **Settings**, then **Sign in** under Companion account. On the Portal's page, approve
   the code and pick your Memory. A sign-in without a Memory picked can't read history.
3. Under **History**, press **Show history**, then open a day.

What you may see:

| The page says | Meaning | Suggestion |
|---|---|---|
| A list of days | It works | Open a day for its places and trail |
| "This Memory needs version 2026.12.5 or later…" | Memory refused the sign-in, even after a renewal | Update Memory in the Hub, then sign out and in again |
| "Your Memory is on your Private VPN, at …" | No answer from its Private VPN address | Join the phone to the Private VPN, then **Try again** |
| "The CI Portal lists no Memory for this account." or "…is not among the N…" | The Portal has no Memory for this sign-in | Sign in again and pick the Memory |
| "This sign-in is not for a Memory…" | No Memory was picked while approving | Sign in again and pick it |
| "For now only the Android and iOS apps can read your history…" | A website, desktop or visionOS build | Use the phone app |

To check renewal, keep the app open past an hour. Under Companion account the page says the sign-in is
"renewed while the app is open", and History still loads.

The unit tests cover the same ground with mocked `fetch` and `CapacitorHttp`: `pnpm test` runs
`services/account/*.node.test.ts`, `services/memory/*.node.test.ts` and
`components/control/MemoryHistorySection.dom.test.tsx` in `packages/core/src`.
