import base64, hashlib, json, os, subprocess, tempfile, time, unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

class NativeTest(unittest.TestCase):
    def test_native_transport(self):
        with tempfile.TemporaryDirectory() as tmp:
            env = dict(os.environ, HOME=tmp, OMARCHY_YTM_NATIVE_ONLY="1", XDG_RUNTIME_DIR=tmp, XDG_CACHE_HOME=tmp)
            subprocess.run(['bash', 'setup-chrome.sh'], cwd=ROOT, env=env, check=True, stdout=subprocess.DEVNULL)
            manifest = json.loads((ROOT/'chrome/manifest.json').read_text())
            digest = hashlib.sha256(base64.b64decode(manifest['key'])).hexdigest()[:32]
            origin = 'chrome-extension://' + ''.join(chr(97+int(c,16)) for c in digest) + '/'
            host = json.loads(next(Path(tmp).rglob('org.omarchy.youtube_music.json')).read_text())
            self.assertEqual(host['allowed_origins'],[origin])
            service = subprocess.Popen(['/usr/bin/python','bridge/bridge.py'],cwd=ROOT,env=env)
            self.addCleanup(service.wait, 5)
            self.addCleanup(service.terminate)
            for _ in range(100):
                if (Path(tmp)/'omarchy-youtube-music.sock').exists(): break
                time.sleep(.02)
            with subprocess.Popen([host['path'],origin],env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE) as relay:
                try:
                    for _ in range(2):
                        size = int.from_bytes(relay.stdout.read(4),'little')
                        req = json.loads(relay.stdout.read(size))
                        result = [42] if req.get('list') else dict(available=True,playing=True,title='Mock video',source='youtube')
                        data = json.dumps(dict(seq=req['seq'],result=result)).encode()
                        relay.stdin.write(len(data).to_bytes(4,'little')+data)
                        relay.stdin.flush()
                    for _ in range(100):
                        f = Path(tmp)/'omarchy/youtube-music.json'
                        if f.exists() and json.loads(f.read_text()).get('sessionId') == 'chrome:42': break
                        time.sleep(.02)
                    self.assertEqual(json.loads(f.read_text())['title'],'Mock video')
                finally:
                    relay.terminate()
                    service.terminate()
                    service.wait(5)
