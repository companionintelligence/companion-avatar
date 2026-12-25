#!/usr/bin/env bash
# Stage only a locally built desktop DEB. Nothing is installed or published.
set -euo pipefail
if [[ $# != 2 || ! -f "$1" || -L "$1" || -e "$2" || -L "$2" ]]; then
  echo 'Usage: flatpak-stage.sh <trusted release.deb> <new staging directory>' >&2
  exit 2
fi
desktop="$(cd "$(dirname "$0")/.." && pwd)"
expected="$(node -e 'process.stdout.write(require(process.argv[1]).version)' "$desktop/src-tauri/tauri.conf.json")"
[[ "$(dpkg-deb -f "$1" Architecture)" == amd64 ]] || { echo "Expected amd64" >&2; exit 1; }
[[ "$(dpkg-deb -f "$1" Version)" == "$expected" ]] || { echo "Desktop version mismatch" >&2; exit 1; }
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
dpkg-deb -x "$1" "$work/deb"
app="$work/deb/usr/bin/avatar-companion-desktop"
if find "$work/deb/usr" -type l -print -quit | grep -q .; then
  echo "Unexpected link in desktop payload" >&2
  exit 1
fi
test -f "$app" && test -x "$app" || { echo "Missing desktop executable" >&2; exit 1; }
case "$(file -b "$app")" in
  "ELF 64-bit"*"x86-64"*) ;;
  *) echo 'Expected x86-64 Linux executable' >&2; exit 1 ;;
esac
mkdir -p "$work/out/payload"
cp "$app" "$work/out/payload/"
for item in LICENSE.txt THIRD-PARTY-NOTICES.txt; do
  mapfile -t paths < <(find "$work/deb/usr" -type f -name "$item")
  [[ ${#paths[@]} == 1 ]] || { echo "Expected a single $item" >&2; exit 1; }
  cp "${paths[0]}" "$work/out/payload/"
done
grep -qF 'react-ai-voice-avatar' "$work/out/payload/THIRD-PARTY-NOTICES.txt"
grep -qF 'Kokoro-82M' "$work/out/payload/THIRD-PARTY-NOTICES.txt"
grep -qF 'Rocketbox' "$work/out/payload/THIRD-PARTY-NOTICES.txt"
grep -qF 'PolyForm' "$work/out/payload/LICENSE.txt"
grep -Fq "<release version=\"$expected\"" "$desktop/flatpak/computer.ci.avatar.metainfo.xml" || { echo "Stale AppStream release" >&2; exit 1; }
cp "$desktop/flatpak/computer.ci.avatar.json" "$work/out/"
cp "$desktop/flatpak/computer.ci.avatar."{desktop,metainfo.xml} "$work/out/payload/"
cp "$desktop/src-tauri/icons/128x128@2x.png" "$work/out/payload/icon.png"
if command -v appstreamcli >/dev/null; then
  appstreamcli validate --no-net "$work/out/payload/computer.ci.avatar.metainfo.xml"
fi
mkdir "$2"
cp -R "$work/out/." "$2/"
echo "Staged desktop version $expected for local Flatpak validation in $2"
