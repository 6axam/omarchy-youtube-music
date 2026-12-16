#!/usr/bin/env bash
# --full also prepares the optional browser launcher and audio spectrum.
set -euo pipefail
id=6axam.youtube-music
repo=https://github.com/6axam/omarchy-youtube-music.git
plugin="$HOME/.config/omarchy/plugins/$id"
unit="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/omarchy-youtube-music.service"
fail() { printf 'install: %s\n' "$*" >&2; exit 1; }

for cmd in omarchy omarchy-shell git systemctl; do
  command -v "$cmd" >/dev/null || fail "Required command not found: $cmd (Omarchy with Quickshell is required)."
done
[[ -x /usr/bin/python ]] || fail '/usr/bin/python is required.'
case "${1:-}" in
  --full)
    if [[ -z ${YTM_BROWSER:-} && -z ${OPERA_GX_COMMAND:-} ]] && ! command -v opera-gx >/dev/null; then
      export YTM_BROWSER=chrome
    fi
    case ${YTM_BROWSER:-opera} in
      chrome) browser=${CHROME_COMMAND:-$(command -v google-chrome-stable || command -v google-chrome || true)} ;;
      opera) browser=${OPERA_GX_COMMAND:-$(command -v opera-gx || true)} ;;
      *) fail 'YTM_BROWSER must be chrome or opera.' ;;
    esac
    [[ $browser = /* && -x $browser && -f $browser ]] || fail 'Установи выбранный браузер или задай CHROME_COMMAND либо OPERA_GX_COMMAND.'
    ;;
  "") ;;
  *) fail 'Usage: install.sh [--full]' ;;
esac
deps=()
/usr/bin/python -c 'import aiohttp' 2>/dev/null || deps+=(python-aiohttp)
if [[ ${1:-} == --full ]] && ! command -v cava >/dev/null; then
  deps+=(cava)
fi
if (( ${#deps[@]} )); then
  if [[ ! -t 0 && -r /dev/tty ]]; then
    omarchy pkg add "${deps[@]}" </dev/tty
  else
    omarchy pkg add "${deps[@]}"
  fi
  /usr/bin/python -c 'import aiohttp' || fail 'python-aiohttp is unavailable.'
  if [[ ${1:-} == --full ]]; then
    command -v cava >/dev/null || fail 'Cava is unavailable.'
  fi
fi
if [[ -e $plugin || -L $plugin ]]; then
  [[ -d $plugin/.git && ! -L $plugin ]] || fail "Existing plugin path is not this project's git checkout: $plugin"
  origin=$(git -C "$plugin" remote get-url origin 2>/dev/null || true)
  case "$origin" in
    "$repo"|https://github.com/6axam/omarchy-youtube-music|git@github.com:6axam/omarchy-youtube-music.git|git@github.com:6axam/omarchy-youtube-music) ;;
    *) fail "Existing plugin has a different origin ($origin); leaving it untouched: $plugin" ;;
  esac
  if [[ ${YTM_BROWSER:-} == chrome ]]; then
    omarchy plugin update "$id" --yes
    [[ -f "$plugin/setup-chrome.sh" ]] || fail 'Update the plugin before configuring Chrome.'
  fi
  omarchy plugin enable "$id" || fail "Could not enable $id."
else
  omarchy plugin add "$repo" --enable --yes || fail 'Plugin installation failed.'
fi
[[ -f $plugin/bridge/bridge.py ]] || fail "Bridge missing in checkout: $plugin/bridge/bridge.py"
if [[ -e $unit || -L $unit ]]; then
  [[ -f $unit && ! -L $unit ]] && grep -qx '# Managed by omarchy-youtube-music installer' "$unit" || fail "Refusing to overwrite existing unit: $unit"
fi
mkdir -p "$(dirname "$unit")"
# systemd command quoting: double backslashes/quotes and literal % specifiers.
/usr/bin/python - "$plugin/bridge/bridge.py" "$unit" "${YTM_BROWSER:-opera}" <<'PY'
import os, sys, tempfile
script, unit, browser = sys.argv[1:]
def quote(s):
    return '"' + s.replace('\\', '\\\\').replace('"', '\\"').replace('%', '%%') + '"'
content = f'''# Managed by omarchy-youtube-music installer
[Unit]
Description=Omarchy YouTube Music bridge
After=graphical-session.target
PartOf=graphical-session.target

[Service]
Type=simple
Environment=OMARCHY_YTM_NATIVE_ONLY={int(browser == "chrome")}
ExecStart=/usr/bin/python {quote(script)}
Restart=on-failure
RestartSec=3

[Install]
WantedBy=graphical-session.target
'''
fd, path = tempfile.mkstemp(prefix='.omarchy-youtube-music.', dir=os.path.dirname(unit), text=True)
try:
    with os.fdopen(fd, 'w') as f:
        f.write(content)
    os.replace(path, unit)
except BaseException:
    try: os.unlink(path)
    except FileNotFoundError: pass
    raise
PY
systemctl --user daemon-reload || fail 'Could not reload user systemd.'
systemctl --user enable --now omarchy-youtube-music.service || fail 'Could not enable/start bridge; inspect: systemctl --user status omarchy-youtube-music.service'
# Reinstalling should load the current bridge and unit as well.
systemctl --user restart omarchy-youtube-music.service || fail 'Bridge restart failed; inspect: systemctl --user status omarchy-youtube-music.service'
if [[ ${1:-} == --full ]]; then
  if [[ ${YTM_BROWSER:-opera} == chrome ]]; then
    exec bash "$plugin/setup-chrome.sh"
  fi
  exec bash "$plugin/setup-browser.sh"
fi
printf '\n%s\n' 'Installed. Browser access requires an explicit setup step:' \
  "  bash \"$plugin/setup-browser.sh\"" \
  'The setup prints how to launch the selected browser with debugging enabled.'
