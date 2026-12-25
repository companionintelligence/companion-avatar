#!/usr/bin/env bash
# productbuild installs as root. Restrictive build umasks must not become
# install permissions. Only change the app payload, never caches or secrets.
set -euo pipefail
app="${1:?expected a staged .app directory}"
[[ "$app" = *.app && -d "$app" && ! -L "$app" ]] || exit 2
# Physical traversal skips links. Preserve executable bits on code and
# leave regular data files non-executable.
find -P "$app" \( -type d -o -type f \) -exec chmod a+rX,go-w {} +
bad="$(find -P "$app" \( \( -type d ! -perm -0555 \) -o \( -type f ! -perm -0444 \) \) -print)"
[[ -z "$bad" ]] || { echo "Unreadable file in Mac app" >&2; exit 1; }
