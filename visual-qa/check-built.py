from pathlib import Path
import hashlib,json
r=Path(__file__).resolve().parent.parent;out=r/'qa-results';out.mkdir(exist_ok=True)
src=['src/renderer/components/TurnRelayCheck.tsx','src/mobile/SettingsTab.tsx','web/assets/chat-tc2.js','web/assets/turn-selftest.mjs','web/assets/turn-selftest.d.mts','web/assets/turn-relay-layout.css']
dist=r/'visual-qa/dist';assert (dist/'turn.html').is_file()
for p in dist.rglob('*'):
 if p.suffix in ('.js','.css','.html'):
    s=p.read_text();assert not any(n in s for n in ('firebaseapp.com','firebaseio.com','identitytoolkit.googleapis.com','GoogleAuthProvider','signInWithCredential')),p.name
(out/'source-sha256.json').write_text(json.dumps({x:hashlib.sha256((r/x).read_bytes()).hexdigest() for x in src},indent=2)+'\n')
print('Source receipt: exact turn entry/core hashes, no Firebase/Auth SDK markers')
