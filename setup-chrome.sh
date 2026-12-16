#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "$0")" && pwd -P)
host="$HOME/.config/google-chrome/NativeMessagingHosts/org.omarchy.youtube_music.json"
[[ -x "$root/bridge/native.py" && -f "$root/chrome/manifest.json" ]]
/usr/bin/python - "$root" "$host" <<'PY'
import json, sys, tempfile, os
from pathlib import Path
root, host = map(Path,sys.argv[1:])
manifest = dict(name='org.omarchy.youtube_music',description='Omarchy YouTube Player',
                path=str(root/'bridge/native.py'),type='stdio',
                allowed_origins=['chrome-extension://baadekfcmgbidmhodphdleidbkmpdekp/'])
host.parent.mkdir(parents=True,exist_ok=True)
if host.is_symlink() or (host.exists() and json.loads(host.read_text()) != manifest):
    sys.exit(f'Посторонний файл оставлен без изменений: {host}')
with tempfile.NamedTemporaryFile('w',dir=host.parent,delete=False) as f:
    json.dump(manifest,f)
os.replace(f.name,host)
PY
printf 'В Chrome открой chrome://extensions → Режим разработчика → Загрузить распакованное расширение.\nНажми Ctrl+L и вставь путь к папке:\n%s/chrome\n' "$root"
