#!/usr/bin/env bash
# Run only as dedicated staging user on approved VPS, never root.
set -euo pipefail
umask 077
[[ "$(id -un)" == timor-help-stage && "$(id -u)" -ne 0 ]] || { echo 'Wrong staging account.' >&2; exit 1; }
home=/var/lib/timor-help-stage
[[ "${HOME:-}" == "$home" && "$(realpath -e -- "$home")" == "$home" && -O "$home" && ! -L "$home" ]] || { echo 'Unexpected staging home.' >&2; exit 1; }
for t in /usr/bin/node curl python3 sha256sum timeout; do command -v "$t" >/dev/null || { echo "Missing tool: $t" >&2; exit 1; }; done
/usr/bin/node -e "if(process.versions.node!=='22.22.1') process.exit(1)" || { echo 'Unexpected Node version.' >&2; exit 1; }
ram="$(awk '/^MemAvailable:/{print $2}' /proc/meminfo)"
[[ "$ram" =~ ^[0-9]+$ && "$ram" -ge 409600 ]] || { echo 'Insufficient available memory; stop.' >&2; exit 1; }
free="$(df -Pk -- "$home" | awk 'NR==2 {print $4}')"
[[ "$free" =~ ^[0-9]+$ && "$free" -ge 131072 ]] || { echo 'Insufficient disk; stop.' >&2; exit 1; }
for d in "$home/bin" "$home/.local" "$home/.local/lib"; do
  if [[ ! -e "$d" && ! -L "$d" ]]; then mkdir -m 700 -- "$d"; fi
  [[ -d "$d" && ! -L "$d" && -O "$d" ]] || { echo 'Unsafe private directory.' >&2; exit 1; }
done
install="$home/.local/lib/npm-11.21.3"
link="$home/bin/npm"
[[ ! -e "$install" && ! -L "$install" && ! -e "$link" && ! -L "$link" ]] || { echo 'Private npm path already exists; stop.' >&2; exit 1; }
tmp="$(mktemp -d "$home/.npm-bootstrap.XXXXXXXX")"
trap 'rm -rf -- "$tmp"' EXIT
curl --fail --location --proto '=https' --tlsv1.2 --max-time 60 --max-filesize 3023371 --output "$tmp/npm.tgz" 'https://registry.npmjs.org/npm/-/npm-11.21.3.tgz'
printf '%s  %s\n' 'ee5fc68e724c4bdba38db9d96d9c661d4e736e4be7001ae44d2fbbaa52159514' "$tmp/npm.tgz" | sha256sum -c
python3 - "$tmp/npm.tgz" "$tmp/unpacked" "$install" "$link" <<'PY'
import os,sys,pathlib,tarfile,hashlib,base64,json
archive,out,install,link=map(pathlib.Path,sys.argv[1:])
raw=archive.read_bytes()
assert len(raw)==3023371
assert base64.b64encode(hashlib.sha512(raw).digest()).decode()=='5Cf+jE+XctbhH/zjOOqXC+ity7eec/Tkk4Ql38tf6w+1htp2wYPHmE4c1R1Es3DY227Ac14+SLrlYJwkBicbTg=='
out.mkdir(mode=0o700,exist_ok=False)
with tarfile.open(archive,'r:gz') as f:
    members=f.getmembers()
    assert len(members)==1944 and sum(m.size for m in members)==12305084
    seen=set()
    for m in members:
        p=pathlib.PurePosixPath(m.name)
        assert m.isfile() and not p.is_absolute() and p.parts[0]=='package' and len(p.parts)>1
        assert '..' not in p.parts and '\\' not in m.name and m.name not in seen
        seen.add(m.name)
        dest=out.joinpath(*p.parts[1:])
        dest.parent.mkdir(parents=True,exist_ok=True)
        data=f.extractfile(m).read()
        assert len(data)==m.size
        with dest.open('xb') as fd: fd.write(data)
        dest.chmod(0o755 if m.mode&0o111 else 0o644)
    assert 'package/bin/npm-cli.js' in seen
assert json.loads((out/'package.json').read_text())['version']=='11.21.3'
assert not install.exists() and not install.is_symlink() and not link.exists() and not link.is_symlink()
os.rename(out,install)
link.symlink_to(install/'bin/npm-cli.js')
print('Exact verified npm package installed in private staging home.')
PY
env -i HOME="$home" PATH="$home/bin:/usr/bin:/bin" "$home/bin/npm" --version | grep -Fx 11.21.3
echo 'Use PATH=/var/lib/timor-help-stage/bin:/usr/bin:/bin for the existing stage-only script; no global installation.'
