from pathlib import Path
import hashlib, json, importlib.metadata
import playwright
manifest=Path(playwright.__file__).parent/'driver/package/browsers.json'
assert importlib.metadata.version('playwright')=='1.62.0'
assert hashlib.sha256(manifest.read_bytes()).hexdigest()=='f306eed529599b1eaf2f8a85db9de2b23e1a3fe36c2b66434b7c9434fb627a99'
browsers={b['name']:b for b in json.loads(manifest.read_text())['browsers']}
for name in ['chromium','chromium-headless-shell']:
    assert browsers[name]['revision']=='1234' and browsers[name]['browserVersion']=='151.0.7922.34'
print('Playwright 1.62.0: matching official Chromium manifest, revision 1234 / 151.0.7922.34')
