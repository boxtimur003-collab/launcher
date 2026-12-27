from pathlib import Path
import hashlib,json,re
root=Path(__file__).resolve().parent.parent;dist=root/'visual-qa/dist';assert (dist/'index.html').is_file()
files={}
for p in dist.rglob('*'):
    if not p.is_file():continue
    data=p.read_bytes()
    if p.suffix in {'.js','.html','.css'}:
        t=data.decode('utf-8')
        for needle in ['firebaseapp.com','firebaseio.com','identitytoolkit.googleapis.com','signInWithCredential','GoogleAuthProvider','accounts.google.com']:
            assert needle not in t,(p.name,needle)
    files[str(p.relative_to(dist))]=hashlib.sha256(data).hexdigest()
assert len(files)>10
out=root/'qa-results';out.mkdir(exist_ok=True)
paths=['src/renderer/pages/Settings.tsx','src/renderer/pages/Settings.baseline.qa.tsx','src/renderer/styles/settings-page.css','src/renderer/styles/overlay-surfaces.css','src/renderer/components/Fold.tsx','src/renderer/components/DecorationSettings.tsx','src/renderer/components/ThemedSelect.tsx','src/renderer/components/SettingSwitch.tsx']
(out/'source-hashes.json').write_text(json.dumps({p:hashlib.sha256((root/p).read_bytes()).hexdigest() for p in paths},indent=2)+'\n')
(out/'fixture-hashes.json').write_text(json.dumps(files,indent=2)+'\n');print(f'QA fixture {len(files)} local files; no Firebase/Auth markers')

from pathlib import Path
source=(root/'web/assets/chat-tc2.js').read_text()
extract=(root/'visual-qa/web-settings-candidate.mjs').read_text()
for a,b in [('const tcH = te.createElement;','function tcApply()'),('function tcApply() {','/* ---------- устройства ---------- */'),('const TC_SETTING_GLYPHS=','function TcPin()'),('function TcUiIcon({name})','function tcBubbleProps'),('function TcSettings({','function TcSettingsHost()')]:
    i=source.index(a);j=source.index(b,i);assert source[i:j] in extract,(a,b)
print('Exact web settings and appearance helper slices verified; no full web app initialization')
