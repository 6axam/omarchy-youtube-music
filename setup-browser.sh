#!/usr/bin/env bash
# Opt-in browser launcher. This does not change the default browser or restart it.
set -euo pipefail
target="${XDG_DATA_HOME:-$HOME/.local/share}/omarchy-youtube-music/bin/omarchy-youtube-music-browser"
fail() { printf 'setup-browser: %s\n' "$*" >&2; exit 1; }
case ${YTM_BROWSER:-opera} in
  chrome) browser=${CHROME_COMMAND:-$(command -v google-chrome-stable || command -v google-chrome || true)} ;;
  opera) browser=${OPERA_GX_COMMAND:-$(command -v opera-gx || true)} ;;
  *) fail 'YTM_BROWSER must be chrome or opera.' ;;
esac
[[ $browser = /* && -x $browser && -f $browser ]] || fail 'Cannot find selected browser.'
[[ $(readlink -f -- "$browser") != "$(readlink -m -- "$target")" ]] || fail 'The browser command resolves to the generated launcher itself.'
if [[ -e $target || -L $target ]]; then
  [[ -f $target && ! -L $target ]] && grep -qx '# Managed by omarchy-youtube-music installer' "$target" || fail "Refusing to overwrite existing file: $target"
fi
mkdir -p "$(dirname "$target")"
tmp=$(mktemp "${target}.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
{
  printf '%s\n' '#!/usr/bin/env bash' '# Managed by omarchy-youtube-music installer'
  if [[ ${YTM_BROWSER:-opera} == chrome ]]; then
    profile="${XDG_DATA_HOME:-$HOME/.local/share}/omarchy-youtube-music/chrome-profile"
    printf 'exec %q --user-data-dir=%q --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 https://music.youtube.com/ "$@"\n' "$browser" "$profile"
  else
    printf 'exec %q --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 "$@"\n' "$browser"
  fi
} >"$tmp"
chmod 755 "$tmp"
mv -f -- "$tmp" "$target"
trap - EXIT
if ! /usr/bin/python - <<'PY'
import socket
s = socket.socket()
try:
    s.bind(('127.0.0.1', 9222))
except OSError:
    raise SystemExit(1)
finally:
    s.close()
PY
then
  printf '%s\n' 'Warning: 127.0.0.1:9222 is already in use. Identify the listener before using this launcher; it was not stopped.' >&2
fi
printf '\nЗапускатель: %s\n' "$target"
if [[ ${YTM_BROWSER:-opera} == chrome ]]; then
  echo 'Запусти его и войди в YouTube Music в отдельном профиле Chrome.'
else
  echo 'Полностью закрой Opera GX и открой её через этот запускатель.'
fi
echo 'Локальные программы смогут управлять этим браузером через порт 9222.'
