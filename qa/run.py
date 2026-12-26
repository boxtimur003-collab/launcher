#!/usr/bin/env python3
"""Schema-only Xray check. No real credentials, network mode, TUN or host changes."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import resource
import signal
import shutil
import time
import stat
import struct
import subprocess
import tempfile
import urllib.parse
import urllib.request
import zipfile

VERSION = "26.12.22"
ASSET = "Xray-linux-64.zip"
ARCHIVE_SHA256 = "70d9c5eaee8950b117c1a00ee118ae1e65d3bfd4217c7447a4b37b0cb9d7d34e"
DIGEST_SHA256 = "72538496305a92885985bb4ab40cd46c4d5b85ebd073c41b854fdf28c2760c66"
RELEASE_BASE = "https://github.com/XTLS/Xray-core/releases/download/v" + VERSION + "/"
MODES = ("auto", "packet-up", "stream-up", "stream-one")
PROBES = ("socket socketpair connect bind listen accept accept4 sendto sendmsg sendmmsg "
          "recvfrom recvmsg recvmmsg shutdown getsockname getpeername setsockopt getsockopt "
          "io_uring_setup io_uring_enter io_uring_register pidfd_getfd ptrace process_vm_writev "
          "process_vm_readv bpf setns unshare open_by_handle_at mount umount2 x32").split()
ROOT = Path(__file__).resolve().parents[1]
MIB = 1024 * 1024
MAX_ARCHIVE = 24 * MIB
MAX_EXPANDED = 128 * MIB
MAX_BINARY = 64 * MIB

def need(ok, message):
    if not ok:
        raise RuntimeError(message)

class ReleaseRedirect(urllib.request.HTTPRedirectHandler):
    """Only official GitHub release CDN; never print signed redirect URLs."""
    max_redirections = 3
    max_repeats = 1

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        parsed = urllib.parse.urlsplit(newurl)
        need(parsed.scheme == "https" and parsed.hostname in (
            "release-assets.githubusercontent.com", "objects.githubusercontent.com")
            and parsed.port in (None, 443) and parsed.username is None
            and parsed.password is None and not parsed.fragment,
            "Unexpected release redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)

def download(name, expected, size_limit, target):
    need(name in (ASSET, ASSET + ".dgst"), "Invalid asset request")
    request = urllib.request.Request(RELEASE_BASE + name, headers={
        "User-Agent": "Timor-Xray-schema-QA/1.0", "Accept-Encoding": "identity"})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), ReleaseRedirect())
    h = hashlib.sha256()
    total = 0
    deadline=time.monotonic()+120
    try:
        with opener.open(request, timeout=30) as response:
            parsed = urllib.parse.urlsplit(response.geturl())
            need(response.status == 200 and parsed.scheme == "https" and
                 parsed.hostname in ("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"),
                 "Unexpected release response")
            encoding = response.headers.get("Content-Encoding", "").lower()
            need(encoding in ("", "identity"), "Unexpected content encoding")
            length = response.headers.get("Content-Length")
            if length is not None:
                need(re.fullmatch(r"[0-9]+", length) is not None and
                     0 < int(length) <= size_limit, "Release exceeds byte limit")
            with target.open("xb") as file:
                while True:
                    need(time.monotonic()<deadline,"Release total timeout")
                    data = response.read(64 * 1024)
                    if not data:
                        break
                    total += len(data)
                    need(total <= size_limit, "Release exceeds byte limit")
                    h.update(data)
                    file.write(data)
            need(total > 0 and (length is None or total == int(length)), "Partial release response")
    except Exception:
        # HTTP exceptions may contain a signed CDN URL. Do not copy it to logs.
        raise RuntimeError("Official release transfer failed or exceeded its approved bounds") from None
    need(h.hexdigest() == expected, "Pinned release SHA256 mismatch")
    return total

def verify_digest(path):
    text = path.read_text(encoding="ascii")
    matches = re.findall(r"(?im)^(?:SHA2-256|SHA256)\s*=\s*([0-9a-f]{64})\s*$", text)
    need(matches == [ARCHIVE_SHA256], "Official checksum record not unique or does not match pin")

def extract_verified_binary(airport, destination):
    # Check every central entry; only extract exact regular root entry xray.
    with zipfile.ZipFile(airport) as archive:
        entries=archive.infolist()
        need(0 < len(entries) <= 16, "Unexpected archive member count")
        names=set(); total=0; selected=None
        for item in entries:
            name=item.filename
            mode=item.external_attr >> 16
            need(item.orig_filename == name and name not in (".","..") and
                 re.fullmatch(r"[A-Za-z0-9._-]{1,128}", name) is not None and
                 name.casefold() not in names and not item.is_dir() and
                 stat.S_ISREG(mode) and not (item.flag_bits & 1) and
                 0 <= item.file_size <= MAX_BINARY and item.compress_size >= 0,
                 "Unsafe release archive layout")
            names.add(name.casefold())
            total += item.file_size
            need(total <= MAX_EXPANDED, "Release expansion exceeds cap")
            if name == "xray":
                need(selected is None and 4096 <= item.file_size <= MAX_BINARY,
                     "Invalid xray member")
                selected=item
        need(selected is not None, "Exact xray executable missing")
        h=hashlib.sha256(); copied=0
        with archive.open(selected) as source, destination.open("xb") as target:
            for data in iter(lambda:source.read(64*1024),b""):
                copied+=len(data)
                need(copied <= selected.file_size and copied <= MAX_BINARY,
                     "Member expansion mismatch")
                h.update(data);target.write(data)
        need(copied == selected.file_size, "Incomplete member")
    with destination.open("rb") as file:
        header=file.read(64)
    need(len(header)==64 and header[:7]==b"\x7fELF\x02\x01\x01" and
         struct.unpack_from("<H",header,16)[0] in (2,3) and
         struct.unpack_from("<H",header,18)[0]==62 and
         struct.unpack_from("<I",header,20)[0]==1 and
         struct.unpack_from("<H",header,52)[0]==64,
         "Expected ELF64 x86_64 executable")
    destination.chmod(0o500)
    return h.hexdigest(),copied

def invoke(args,cwd,timeout=12,pass_fds=()):
    # The gate independently verifies stdio, closes every fd >=3 and applies
    # network seccomp before exec. A new process group is used only for timeout
    # cleanup of our own QA child, not for modifying system networking.
    env={"PATH":"/usr/bin:/bin","LANG":"C","LC_ALL":"C","HOME":str(cwd)}
    with subprocess.Popen(args,cwd=cwd,env=env,stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,stderr=subprocess.PIPE,pass_fds=pass_fds,
            start_new_session=True) as process:
        try:
            stdout,stderr=process.communicate(timeout=timeout)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid,signal.SIGKILL)
            process.communicate()
            raise RuntimeError("Isolated process timed out") from None
        need(len(stdout)+len(stderr) <= 1024*1024, "Unexpected process output size")
        return process.returncode,stdout,stderr

def prove_gate(gate,exec_probe,dir):
    need(os.getuid()!=0 and os.geteuid()!=0 and os.uname().machine=="x86_64",
         "Unprivileged Linux x86_64 runner required")
    status,_,_=invoke([str(gate),"--probe-ready"],dir)
    need(status==0,"Network-denial gate setup unavailable")
    for probe in PROBES:
        rc,_,_=invoke([str(gate),"--probe",probe],dir)
        need(rc==-signal.SIGSYS,"Network-denial self-test failed: "+probe)
    reader,writer=os.pipe()
    try:
        rc,_,_=invoke([str(gate),"--probe-fd",str(reader)],dir,pass_fds=(reader,))
        need(rc==0,"Inherited descriptor closure self-test failed")
    finally:
        os.close(reader);os.close(writer)
    rc,_,_=invoke([str(gate),"--check",str(exec_probe),str(dir/"synthetic-probe.json")],dir)
    need(rc==-signal.SIGSYS,"Network-denial filter did not survive exec")
    print("NETWORK_DENIAL_PROBES_PASS",len(PROBES),"fd_closure=PASS","exec_inheritance=PASS",flush=True)

def validate_fixtures(dir):
    # Exact expected synthetic names; no arbitrary JSON supplied to the engine.
    names={f"{m}.json" for m in MODES}|{f"tls-{m}.json" for m in MODES}|{"negative.json","tls-negative.json"}
    need({p.name for p in dir.iterdir()}==names,"Unexpected synthetic fixture files")
    for name in sorted(names):
        p=dir/name;st=p.lstat()
        need(stat.S_ISREG(st.st_mode) and st.st_size<=8192,"Unsafe fixture file")
        config=json.loads(p.read_bytes())
        need(set(config)=={"log","inbounds","outbounds"} and config["inbounds"]==[]
             and config["log"]=={"loglevel":"none"} and len(config["outbounds"])==1,
             "Unexpected synthetic config envelope")
        out=config["outbounds"][0]
        need(set(out)=={"protocol","settings","streamSettings"} and out["protocol"]=="vless",
             "Unexpected synthetic outbound")
        settings=out["settings"]
        stream=out["streamSettings"]
        need(set(settings)=={"address","port","id","encryption"} and settings["address"]=="endpoint.example.com"
             and settings["port"]==443 and settings["encryption"]=="none"
             and stream["network"]=="xhttp","Unexpected synthetic endpoint")
        if name.startswith("tls-"):
            expected="auto" if name=="tls-negative.json" else name[4:-5]
            need(stream["security"]=="tls" and set(stream)=={"network","security","xhttpSettings","tlsSettings"}
                 and stream["xhttpSettings"]=={"host":"host.example.org","path":"/fixture/","mode":expected}
                 and stream["tlsSettings"]=={"serverName":"identity.example.net","allowInsecure":name=="tls-negative.json",
                                            "fingerprint":"chrome","alpn":["h2","http/1.1"]},
                 "Unexpected synthetic TLS profile")
        else:
            expected="not-a-mode" if name=="negative.json" else name[:-5]
            need(stream["security"]=="reality" and set(stream)=={"network","security","xhttpSettings","realitySettings"}
                 and stream["xhttpSettings"]=={"host":"host.example.org","path":"/fixture/","mode":expected}
                 and stream["realitySettings"]["serverName"]=="identity.example.net"
                 and stream["realitySettings"]["fingerprint"]=="chrome","Unexpected synthetic REALITY profile")

def schema_reason(stdout, stderr):
    # Fixed allowlist of upstream schema error categories; never emit the
    # actual message because Xray may quote input credentials/path values.
    data=(stdout+stderr).lower()
    categories=(
        (b"settings.vnext","REMOVED_LEGACY_VNEXT"),
        (b"failed to build xhttp config","XHTTP_CONFIG"),
        (b"unsupported mode:","XHTTP_MODE"),
        (b"failed to build reality config","REALITY_CONFIG"),
        (b"allowinsecure","TLS_INSECURE_REMOVED"),
        (b"failed to build tls config","TLS_CONFIG"),
        (b"failed to build outbound","OUTBOUND_CONFIG"),
        (b"invalid \"password\"","REALITY_PASSWORD_FORMAT"),
        (b"invalid \"shortid\"","REALITY_SHORTID_FORMAT"),
        (b"failed to load config","CONFIG_LOAD"),
    )
    for marker,reason in categories:
        if marker in data:return reason
    return "UNKNOWN_SCHEMA_REASON"

def run():
    parser=argparse.ArgumentParser()
    parser.add_argument("--gate",required=True,type=Path)
    parser.add_argument("--exec-probe",required=True,type=Path)
    parser.add_argument("--self-test",action="store_true",help="No official download or Xray execution")
    args=parser.parse_args()
    resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    gate=args.gate.resolve(strict=True)
    probe=args.exec_probe.resolve(strict=True)
    need(stat.S_ISREG(gate.lstat().st_mode) and stat.S_ISREG(probe.lstat().st_mode),
         "Gate or exec probe not a regular file")
    with tempfile.TemporaryDirectory(prefix="timor-xray-schema-") as raw:
        dir=Path(raw).resolve()
        prove_gate(gate,probe,dir)
        fixture_dir=dir/"fixtures";fixture_dir.mkdir(mode=0o700)
        node=shutil.which("node")
        need(node is not None,"Trusted runner Node not available")
        rc,_,_=invoke([str(Path(node).resolve()),str(ROOT/"qa/fixture.cjs"),str(fixture_dir)],dir)
        need(rc==0,"Synthetic fixture generation failed")
        validate_fixtures(fixture_dir)
        print("SYNTHETIC_FIXTURES_VALID",2*(len(MODES)+1),flush=True)
        if args.self_test:
            print("SELF_TEST_ONLY_NO_DOWNLOAD_NO_XRAY",flush=True);return
        checksum=dir/(ASSET+".dgst")
        archive=dir/ASSET
        download(ASSET+".dgst",DIGEST_SHA256,4096,checksum)
        verify_digest(checksum)
        archive_bytes=download(ASSET,ARCHIVE_SHA256,MAX_ARCHIVE,archive)
        binary=dir/"xray";binary_hash,binary_bytes=extract_verified_binary(archive,binary)
        print("XRAY_ARCHIVE_SHA256",ARCHIVE_SHA256,"bytes",archive_bytes,flush=True)
        print("XRAY_BINARY_SHA256",binary_hash,"bytes",binary_bytes,"ELF64/x64",flush=True)
        for name in (*MODES,"negative",*("tls-"+m for m in MODES),"tls-negative"):
            status,stdout,stderr=invoke([str(gate),"--check",str(binary),str(fixture_dir/(name+".json"))],dir)
            print("XRAY_SCHEMA_RESULT",name,"exit",status,
                  "reason",schema_reason(stdout,stderr) if status!=0 else "NONE",flush=True)
            # Never return stdout/stderr; even synthetic configuration values
            # are unnecessary in the report. Kill-on-syscall violations fail.
            if status==-signal.SIGSYS:
                raise RuntimeError("Core attempted a forbidden syscall during schema check")
            need(b"Xray "+VERSION.encode() in stdout,"Unexpected executable version")
            if name in ("negative","tls-negative"):
                need(status==23 and b"Configuration OK." not in stdout,"Invalid synthetic profile not rejected as expected: "+name)
            else:
                need(status==0 and b"Configuration OK." in stdout,"Official core schema check failed: "+name)
            print("XRAY_SCHEMA",name,"exit",status,flush=True)
        print("XRAY_SCHEMA_ONLY_PASS reality_modes=4 tls_modes=4 negative=2 network_syscalls_denied=32",flush=True)

if __name__=="__main__":
    try:
        run()
    except Exception as e:
        # Internal exceptions may include unneeded details; only controlled
        # RuntimeError messages are suitable for hosted logs.
        print("SCHEMA_QA_STOP:",str(e) if isinstance(e,RuntimeError) else type(e).__name__,flush=True)
        raise SystemExit(1)
