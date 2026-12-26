from pathlib import Path
import hashlib,json,re
root=Path(__file__).resolve().parent.parent
dist=root/'visual-qa/dist'
assert all((dist/name).is_file() for name in ['desktop.html','mobile.html','web.html','index.html'])
files={}
for p in dist.rglob('*'):
    if not p.is_file():continue
    data=p.read_bytes()
    if p.suffix in {'.js','.html','.css'}:
        text=data.decode('utf-8')
        for needle in ['firebaseapp.com','firebaseio.com','identitytoolkit.googleapis.com','signInWithCredential','GoogleAuthProvider','accounts.google.com']:
            assert needle not in text,(p.name,needle)
    if p.suffix=='.html':
        assert 'Content-Security-Policy' in text and "connect-src 'self'" in text
        for match in re.finditer(r'(?:src|href)=[\"\']([^\'\"]+)',text):
            assert not match.group(1).startswith(('http://','https://','//')),(p.name,match.group(1))
    files[str(p.relative_to(dist))]=hashlib.sha256(data).hexdigest()
(root/'qa-results').mkdir(exist_ok=True)
(root/'qa-results'/'fixture-hashes.json').write_text(json.dumps(files,indent=2)+'\n')
print('QA fixture: '+str(len(files))+' checked local files; no Firebase/Auth markers or external entry URLs')
