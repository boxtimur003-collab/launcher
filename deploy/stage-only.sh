#!/usr/bin/env bash
# Staging only, run as dedicated UNPRIVILEGED account after verifying ZIP SHA.
# No sudo/systemctl/caddy/ssh, no credential read, no production process.
set -euo pipefail
umask 077
if [[ "$(id -u)" -eq 0 ]]; then
  echo 'Run as an unprivileged staging account, not root.' >&2; exit 1
fi
for tool in node npm python3 df awk timeout nice; do command -v "$tool" >/dev/null || { echo "Missing required local tool: $tool" >&2; exit 1; }; done
[[ "$(node -p 'process.versions.node.split(".")[0]')" == 22 ]] || { echo 'Node.js 22 required.' >&2; exit 1; }
source_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
if [[ ! -f "$source_root/manifest.json" || -L "$source_root/manifest.json" ]]; then echo 'Missing regular manifest.' >&2; exit 1; fi
# Stop rather than consume scarce capacity or interrupt existing VPS services.
available_kib="$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)"
[[ "$available_kib" =~ ^[0-9]+$ && "$available_kib" -ge 409600 ]] || { echo 'Need at least 400 MiB available RAM; no services stopped.' >&2; exit 1; }
staging_parent="$HOME/.local/share/timor-help-stage"
mkdir -p -m 700 -- "$staging_parent"
[[ ! -L "$staging_parent" && -d "$staging_parent" ]] || { echo 'Staging parent must be regular.' >&2; exit 1; }
free_kib="$(df -Pk -- "$staging_parent" | awk 'NR==2 {print $4}')"
[[ "$free_kib" =~ ^[0-9]+$ && "$free_kib" -ge 524288 ]] || { echo 'Need at least 512 MiB available disk.' >&2; exit 1; }
stage="$(mktemp -d "$staging_parent/release.XXXXXXXX")"
# Verify every source byte against manifest. Copy only allowlisted entries,
# never copy .env, credential files, user data or node_modules.
python3 - "$source_root" "$stage" <<'PY'
import hashlib,json,pathlib,shutil,sys
source,target=map(pathlib.Path,sys.argv[1:])
manifest=json.loads((source/'manifest.json').read_text(encoding='utf-8'))
entries=manifest['entries']; names={e['path'] for e in entries}
assert len(names)==len(entries) and 'package-lock.json' in names and 'http-service-draft.cjs' in names
for e in entries:
    path=pathlib.PurePosixPath(e['path'])
    assert not path.is_absolute() and '..' not in path.parts and not any(x.startswith('.') for x in path.parts)
    assert path.suffix.lower() not in {'.key','.pem','.jks','.p12','.pfx','.keystore'}
    src=source/path; dest=target/path
    assert src.is_file() and not src.is_symlink() and source.resolve() in src.resolve().parents
    raw=src.read_bytes()
    assert len(raw)==e['size'] and hashlib.sha256(raw).hexdigest()==e['sha256']
    dest.parent.mkdir(parents=True,exist_ok=True)
    with dest.open('xb') as f:f.write(raw)
shutil.copyfile(source/'manifest.json',target/'manifest.json')
print(f'Verified and copied {len(entries)} allowlisted source files.')
PY
cd -- "$stage"
mkdir -m 700 .npm-cache .stage-home
# Clean environment: no VPS ADC/key/token, no inherited npm credentials.
# Standard official npm registry with exact package-lock, no scripts/audit/fund.
env -i PATH="$PATH" HOME="$stage/.stage-home"   NODE_OPTIONS=--max-old-space-size=256   npm_config_cache="$stage/.npm-cache" npm_config_registry=https://registry.npmjs.org   timeout 300s nice -n 10 npm ci --omit=dev --ignore-scripts --no-audit --no-fund --maxsockets=2
env -i PATH="$PATH" HOME="$stage/.stage-home" NODE_OPTIONS=--max-old-space-size=192   timeout 60s nice -n 10 npm test
env -i PATH="$PATH" HOME="$stage/.stage-home" node <<'JS'
const assert=require('node:assert/strict');
assert.equal(require('./owner-enrollment-draft.cjs').OWNER_ENROLLMENT_READY,false);
assert.equal(require('./enrolled-help-boundary-draft.cjs').ENROLLED_HELP_BOUNDARY_READY,false);
assert.equal(require('./scoped-firebase-adapter.cjs').PRODUCTION_ADAPTER_READY,false);
assert.equal(require('./http-service-draft.cjs').HOSTVDS_GUIDANCE_READY,false);
assert.equal(require('./node_modules/firebase-admin/package.json').version,'14.7.0');
console.log('All production gates disabled. No service startup.');
JS
printf 'STAGING ONLY verified at %s\nNo service, proxy, TURN, credentials or /opt changes.\n' "$stage"
