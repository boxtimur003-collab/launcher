#!/usr/bin/env python3
"""Verify the Windows updater manifest matches the actual installer, before release."""
import base64
import hashlib
from pathlib import Path
import re
import sys

root = Path(sys.argv[1])
version = sys.argv[2]
installer = root / f'TimorLauncher-Setup-{version}.exe'
portable = root / f'TimorLauncher-{version}-portable.exe'
blockmap = root / (installer.name + '.blockmap')
metadata = root / 'latest.yml'
for file in (installer, portable, blockmap, metadata):
    assert file.is_file() and file.stat().st_size > 0, f'Missing {file}'
text = metadata.read_text(encoding='utf-8')
assert f'version: {version}' in text.splitlines(), 'Updater version mismatch'
assert f'path: {installer.name}' in text.splitlines(), 'Updater path mismatch'
dig = re.search(r'^sha512:\s*(\S+)$', text, re.M)
assert dig, 'Missing SHA512 in updater manifest'
with installer.open('rb') as f:
    actual = base64.b64encode(hashlib.file_digest(f, 'sha512').digest()).decode()
assert actual == dig[1], 'Installer does not match latest.yml SHA512'
entry = re.search(r'^\s*- url:\s*'+re.escape(installer.name)+r'\s*\n\s*sha512:\s*(\S+)\s*\n\s*size:\s*(\d+)', text, re.M)
assert entry and entry[1] == actual and int(entry[2]) == installer.stat().st_size, 'Updater file entry mismatch'
print(f'Verified Windows package version {version}: SHA512 and byte count')
