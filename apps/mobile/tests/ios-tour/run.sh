#!/usr/bin/env bash
# Run against a built simulator .app. No development signing or connected devices.
set -euo pipefail
if [[ $# != 3 ]]; then
  echo "Usage: $0 App.app iPhone-17-Pro-Max iOS-27-0" >&2
  exit 2
fi
app="$1"
device="$2"
runtime="$3"
[[ -d "$app" && "$device" =~ ^i(Phone|Pad)[A-Za-z0-9.-]+$ && "$runtime" =~ ^iOS-[0-9-]+$ ]]
[[ "$(plutil -extract DTPlatformName raw -o - "$app/Info.plist")" == iphonesimulator ]]
[[ "$(plutil -extract CFBundleIdentifier raw -o - "$app/Info.plist")" == com.companionintelligence.avatar ]]
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d "${TMPDIR:-/tmp}/avatar-tour.XXXXXXXX")"
echo "Test output: $work"
cp -R "$here/Tests" "$here/project.yml" "$work/"
(cd "$work" && xcodegen generate)
xcodebuild build-for-testing -project "$work/AvatarLab.xcodeproj" -scheme AvatarLab \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$work/dd" -jobs 3
run=("$work"/dd/Build/Products/AvatarLab_*.xctestrun)
[[ ${#run[@]} == 1 && -f "${run[0]}" ]]
id="$(xcrun simctl create "Avatar tour $device" "com.apple.CoreSimulator.SimDeviceType.$device" \
  "com.apple.CoreSimulator.SimRuntime.$runtime")"
cleanup() {
  xcrun simctl shutdown "$id" >/dev/null 2>&1 || true
  xcrun simctl delete "$id"
}
trap cleanup EXIT
xcrun simctl boot "$id"
xcrun simctl bootstatus "$id" -b
xcrun simctl install "$id" "$app"
xcodebuild test-without-building -xctestrun "${run[0]}" \
  -destination "platform=iOS Simulator,id=$id" -parallel-testing-enabled NO \
  -resultBundlePath "$work/Tour.xcresult" -only-testing:AvatarLab/Tour/testRecordedTourFromCleanInstall
