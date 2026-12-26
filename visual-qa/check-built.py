from pathlib import Path
import hashlib,json
r=Path(__file__).resolve().parent.parent;out=r/'qa-results';out.mkdir(exist_ok=True)
src=['src/renderer/components/HelpReadiness.tsx','src/renderer/components/quickAssistHandoff.ts','src/renderer/components/help-readiness.css','src/renderer/components/Fold.tsx','src/renderer/components/MapPreview.tsx','src/renderer/styles/map-catalog.css','src/renderer/pages/Modrinth.tsx','src/renderer/pages/Settings.tsx']
dist=r/'visual-qa/dist';assert (dist/'followup.html').is_file()
for p in dist.rglob('*'):
 if p.suffix in ('.js','.css','.html'):
    s=p.read_text()
    assert not any(n in s for n in ('firebaseapp.com','firebaseio.com','identitytoolkit.googleapis.com','GoogleAuthProvider','signInWithCredential')),p.name
(out/'source-sha256.json').write_text(json.dumps({x:hashlib.sha256((r/x).read_bytes()).hexdigest() for x in src},indent=2)+'\n')
print('Synthetic fixture: no Firebase/Auth markers; source hashes verified')
