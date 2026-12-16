#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
export XDG_DATA_HOME="$tmp/data dir"
export CHROME_COMMAND="$tmp/mock chrome" OPERA_GX_COMMAND="$tmp/mock opera"
printf '%s\n' '#!/bin/bash' 'printf "%s\\n" "$0" "$@"' >"$CHROME_COMMAND"
cp "$CHROME_COMMAND" "$OPERA_GX_COMMAND"
chmod +x "$CHROME_COMMAND" "$OPERA_GX_COMMAND"
launcher="$XDG_DATA_HOME/omarchy-youtube-music/bin/omarchy-youtube-music-browser"
for browser in chrome opera; do
  YTM_BROWSER=$browser bash setup-browser.sh >/dev/null
  "$launcher" >"$tmp/args"
  grep -Fxq -- '--remote-debugging-address=127.0.0.1' "$tmp/args"
  if [[ $browser == chrome ]]; then
    grep -Fxq "$CHROME_COMMAND" "$tmp/args"
    grep -Fxq -- "--user-data-dir=$XDG_DATA_HOME/omarchy-youtube-music/chrome-profile" "$tmp/args"
    grep -Fxq 'https://music.youtube.com/' "$tmp/args"
  else
    grep -Fxq "$OPERA_GX_COMMAND" "$tmp/args"
    if grep -q user-data-dir "$tmp/args"; then exit 1; fi
  fi
done
