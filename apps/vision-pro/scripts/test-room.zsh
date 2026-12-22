#!/bin/zsh
# Run from a checkout with dependencies and Xcode installed. No Hub, device or microphone.
set -eu
cd "${0:A:h:h}"
out=$(mktemp -d)
trap 'rm -rf -- "$out"' EXIT
node --test scripts/*.test.mjs
(cd ../.. && node_modules/.bin/vitest run --maxWorkers=2 scripts/live-stories)
node scripts/bake-room.mjs "$out/baked"
xcrun swiftc room/JuneMotion.swift tests/JuneMotionTests.swift -o "$out/motion"
"$out/motion"
xcrun swiftc room/June{Motion,Navigation}.swift tests/JuneNavigationTests.swift -o "$out/navigation"
"$out/navigation"
xcrun swiftc room/June{Motion,Rig,Feet}.swift tests/JuneFeetTests.swift -o "$out/feet"
"$out/feet" "$out/baked/June.json"
cat room/JuneAudio.swift tests/JuneAudioTests.swift > "$out/AudioTests.swift"
xcrun swiftc -parse-as-library "$out/AudioTests.swift" -o "$out/audio"
"$out/audio"
for sdk in xros xrsimulator; do
  platform=arm64-apple-xros26.0
  if [[ $sdk == xrsimulator ]]; then platform+=-simulator; fi
  xcrun --sdk "$sdk" swiftc -sdk "$(xcrun --sdk "$sdk" --show-sdk-path)" -target "$platform" -swift-version 5 -typecheck room/*.swift
done
