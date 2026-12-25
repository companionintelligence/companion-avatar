# Recorded tour on iOS Simulator

The [UI test](Tests/Tour.swift) starts with an empty app container, taps Continue, selects Tape drives, opens Chat and reads June’s recorded reply. It then restarts the process to check that onboarding stays dismissed. This exercises both WebKit startup and the first gesture that enables audio. A launch screenshot alone cannot detect a freeze on that gesture.

Use Xcode, XcodeGen and an installed iOS simulator runtime on a Mac. From the repository root, build the mobile payload and simulator app once. The examples use the iOS 27.0 runtime. Choose installed identifiers from `xcrun simctl list devicetypes` and `xcrun simctl list runtimes` if yours differ.

```bash
pnpm --filter @ci-avatar/mobile build:web:store
pnpm --filter @ci-avatar/mobile sync:ios
OUT="$(mktemp -d)"
xcodebuild -project apps/mobile/ios/App/App.xcodeproj -scheme App \
  -configuration Debug -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$OUT" CODE_SIGNING_ALLOWED=NO build
APP="$OUT/Build/Products/Debug-iphonesimulator/App.app"
apps/mobile/tests/ios-tour/run.sh "$APP" iPhone-17-Pro-Max iOS-27-0
apps/mobile/tests/ios-tour/run.sh "$APP" iPad-Pro-13-inch-M5-12GB iOS-27-0
```

Each run creates its own simulator, prints its output directory and removes only the simulator it created. Open `Tour.xcresult` in that directory for launch, transcript and restart screenshots. A failed check includes XCTest diagnostics. The checks do not grant microphone access, contact a model server or measure speech latency.
