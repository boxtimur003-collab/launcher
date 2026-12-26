#!/usr/bin/env python3
"""QA-only receipt for the unmodified official Fabric/Forge build scripts.

No network calls. Dynamic providers are observed, not frozen or substituted.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import zipfile

MC = (
    "1.17.1", "1.18.2", "1.19.2", "1.19.4", "1.20.1", "1.20.6",
    "1.21.1", "1.21.4", "1.21.8", "1.21.11", "26.1", "26.1.1",
    "26.1.2", "26.2", "26.3", "26.4", "26.4.1",
)
# Existing release verifier is authoritative for the version count.
# Keep this exact list in sync with .github/workflows/mod.yml and verify-callmods.py.
FLAVORS = ("fabric", "forge")
ROOT = Path.cwd()
WORKFLOW = ".github/workflows/mod-matrix-qa.yml"
HELPERS = {"scripts/verify-callmods.py", "scripts/mod-qa-proof.py"}
ROOT_ALLOWED = {".gitattributes", WORKFLOW, *HELPERS}
SAFE_HASH = re.compile(r"[0-9a-f]{64}")
SAFE_COMMIT = re.compile(r"[0-9a-f]{40}")
SAFE_VERSION = re.compile(r"[A-Za-z0-9][A-Za-z0-9._+\-]{0,80}")


def digest(file, algorithm="sha256"):
    assert file.is_file() and not file.is_symlink(), f"Not a regular input: {file}"
    with file.open("rb") as f:
        return hashlib.file_digest(f, algorithm).hexdigest()


def tracked_paths():
    raw = subprocess.check_output(["git", "ls-files", "-z"])
    names = [name.decode("utf-8", "strict") for name in raw.split(b"\0") if name]
    assert len(set(names)) == len(names)
    assert WORKFLOW in names and HELPERS <= set(names), "Missing QA-only paths"
    assert all(
        p in ROOT_ALLOWED or p.startswith("callmod/")
        for p in names
    ), "Unexpected tracked file outside the isolated mod source scope"
    assert not any(
        p.lower().endswith((".p12", ".pfx", ".jks", ".keystore", ".pem", ".key"))
        or "android-release" in p.lower()
        for p in names
    ), "Signing input path forbidden"
    for p in names:
        path = ROOT / p
        assert path.is_file() and not path.is_symlink(), f"Tracked input is not a regular file: {p}"
    return names


def source_digest():
    names = tracked_paths()
    # Digest the actual callmod source and unchanged production verifier, not generated
    # artifacts or the QA-only workflow. This can be independently compared to the
    # final ordinary release candidate before any production run.
    source = sorted(p for p in names if p.startswith("callmod/") or p == "scripts/verify-callmods.py")
    assert len(source) > 100, "Incomplete mod source tree"
    h = hashlib.sha256()
    for p in source:
        h.update(p.encode("utf-8") + b"\0" + digest(ROOT / p).encode("ascii") + b"\n")
    return h.hexdigest(), len(source)


def expected_jars(flavor, mc):
    assert flavor in FLAVORS and mc in MC
    if flavor == "fabric":
        return {f"timor-call-{mc}.jar", f"timor-fabric-api-{mc}.jar"}
    return {f"timor-call-forge-{mc}.jar"}


def jar_info(file):
    with zipfile.ZipFile(file) as jar:
        assert jar.testzip() is None, f"Corrupt JAR {file.name}"
    assert file.stat().st_size > 0
    return {"name": file.name, "bytes": file.stat().st_size,
            "sha256": digest(file), "sha512": digest(file, "sha512")}


def compile_cache_evidence(api, actual_sha512):
    """Observe raw Maven artifact(s) cached for the selected coordinate, if available.

    Cache evidence cannot identify the full resolved transitive/SNAPSHOT closure.
    """
    home = Path(os.environ.get("GRADLE_USER_HOME") or Path.home() / ".gradle")
    directory = home / "caches/modules-2/files-2.1/net.fabricmc.fabric-api/fabric-api" / api
    cache = sorted(directory.glob(f"*/fabric-api-{api}.jar")) if directory.is_dir() else []
    values = sorted({digest(file, "sha512") for file in cache})
    if values:
        assert actual_sha512 in values, "Downloaded Fabric API differs from cached raw compile-coordinate bytes"
    return {"raw_coordinate_cache_sha512": values,
            "observed_match": bool(values)}


def property_value(text, key):
    value = re.search(rf"^{re.escape(key)}\s*=\s*([^\r\n#]+)", text, re.M)
    return value.group(1).strip() if value else None


def fabric_selection(mc, jars, log):
    text = (ROOT / "callmod/work/build.gradle").read_text(encoding="utf-8")
    assert f"com.mojang:minecraft:{mc}" in text
    api = re.search(r"net\.fabricmc\.fabric-api:fabric-api:([A-Za-z0-9._+\-]+)'", text)
    loader = re.search(r"net\.fabricmc:fabric-loader:([A-Za-z0-9._+\-]+)'", text)
    plugin = re.search(r"id '([^']+)' version '([^']+)'", text)
    release = re.search(r"options\.release = (\d+)", text)
    assert api and loader and plugin and release, "Missing generated Fabric dependency coordinates"
    assert SAFE_VERSION.fullmatch(api.group(1)) and SAFE_VERSION.fullmatch(loader.group(1))
    api_jar = next(j for j in jars if j["name"] == f"timor-fabric-api-{mc}.jar")
    legacy = mc in ("1.17.1", "1.18.2")
    if legacy:
        # The existing build script validates SHA512 from the Modrinth API record
        # and verifies the nested key-binding module. A successful build plus
        # its explicit sha512sum receipt is required here; no second dynamic lookup.
        lines = log.read_text(encoding="utf-8", errors="replace").splitlines()
        assert f"dist/timor-fabric-api-{mc}.jar: OK" in lines, "Legacy Fabric API SHA512 check was not observed"
        evidence = {"source": "official Modrinth CDN selected by existing script",
                    "legacy_sha512_verified_in_build_log": True}
    else:
        evidence = {"source": "official Fabric Maven selected by existing script",
                    **compile_cache_evidence(api.group(1), api_jar["sha512"])}
    return {
        "minecraft": mc, "fabric_api": api.group(1), "fabric_loader": loader.group(1),
        "loom_plugin": plugin.group(1), "loom_version": plugin.group(2),
        "javac_release": int(release.group(1)),
        "generated_build_gradle_sha256": digest(ROOT / "callmod/work/build.gradle"),
        "generated_settings_gradle_sha256": digest(ROOT / "callmod/work/settings.gradle"),
        "fabric_api_evidence": evidence,
    }


def forge_selection(mc, log):
    root = ROOT / "callmod/work-forge"
    props = (root / "gradle.properties").read_text(encoding="utf-8")
    mc_prop = property_value(props, "minecraft_version")
    prop_forge = property_value(props, "forge_version")
    # The existing script's public promotion selection is directly observed by
    # shell trace; tolerate MDK format changes without guessing its version.
    trace = log.read_text(encoding="utf-8", errors="replace")
    matches = set(re.findall(r"^\+ V=([A-Za-z0-9._+\-]+)$", trace, re.M))
    assert len(matches) == 1, "Missing or ambiguous selected Forge promotion"
    forge = matches.pop()
    assert SAFE_VERSION.fullmatch(forge)
    url = f"https://maven.minecraftforge.net/net/minecraftforge/forge/{mc}-{forge}/forge-{mc}-{forge}-mdk.zip"
    assert url in trace, "Selected official Forge MDK URL not observed"
    assert mc_prop is None or mc_prop == mc, "Unexpected Forge MDK Minecraft version"
    assert prop_forge is None or prop_forge == forge, "Unexpected Forge MDK promotion version"
    mdk = root / "mdk.zip"
    with zipfile.ZipFile(mdk) as archive:
        assert archive.testzip() is None, "Corrupt Forge MDK"
    wrapper = root / "gradle/wrapper/gradle-wrapper.properties"
    distribution = property_value(wrapper.read_text(encoding="utf-8"), "distributionUrl")
    assert distribution, "Missing Gradle wrapper distribution URL"
    return {
        "minecraft": mc, "forge_version": forge, "official_mdk_url": url,
        "official_mdk_sha256": digest(mdk), "official_mdk_bytes": mdk.stat().st_size,
        "generated_build_gradle_sha256": digest(root / "build.gradle"),
        "generated_gradle_properties_sha256": digest(root / "gradle.properties"),
        "gradle_wrapper_distribution": distribution.replace("\\:", ":"),
        "gradle_wrapper_properties_sha256": digest(wrapper),
    }


def expected_java(flavor, mc):
    if flavor == "fabric":
        return 25
    if mc == "1.17.1":
        return 16
    if mc in ("1.18.2", "1.19.2", "1.19.4", "1.20.1"):
        return 17
    return 21 if mc.startswith("1.") else 25


def java_identity(flavor, mc):
    major = expected_java(flavor, mc)
    home = Path(os.environ.get(f"JAVA_HOME_{major}_X64") or os.environ["JAVA_HOME"])
    exe = home / "bin/java"
    out = subprocess.check_output([str(exe), "-version"], stderr=subprocess.STDOUT, text=True)
    match = re.search(r'\bversion\s+"([0-9]+)(?:[.\-"][^\r\n]*)?', out)
    assert match and int(match.group(1)) == major, f"Unexpected Java version for {flavor} {mc}"
    return {"major": major, "version_output": out.strip().splitlines()[:3]}


def make_receipt(flavor, mc, source, commit, log, dest):
    assert SAFE_HASH.fullmatch(source) and SAFE_COMMIT.fullmatch(commit)
    assert source_digest()[0] == source, "Tracked source changed after build"
    dist = ROOT / "callmod/dist"
    expected = expected_jars(flavor, mc)
    actual = {p.name for p in dist.iterdir()}
    assert actual == expected, f"Unexpected per-cell JAR set: {actual ^ expected}"
    jars = [jar_info(dist / name) for name in sorted(expected)]
    selection = fabric_selection(mc, jars, log) if flavor == "fabric" else forge_selection(mc, log)
    receipt = {"schema": 1, "commit": commit, "callmod_source_sha256": source,
               "flavor": flavor, "minecraft": mc, "java": java_identity(flavor, mc),
               "selected": selection, "jars": jars,
               "full_transitive_dependency_lock": False}
    dest.mkdir(exist_ok=False, parents=True)
    for name in expected:
        # only explicit JAR outputs, not the work tree/provider metadata/credentials
        (dest / name).write_bytes((dist / name).read_bytes())
    (dest / f"receipt-{flavor}-{mc}.json").write_text(json.dumps(receipt, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({"cell": f"{flavor}-{mc}", "selected": selection, "jars": jars}, indent=2))


def verify_aggregate(source, commit, merged, output):
    assert SAFE_HASH.fullmatch(source) and SAFE_COMMIT.fullmatch(commit)
    assert source_digest()[0] == source, "Aggregator source differs from preflight"
    receipts, expected_names = [], set()
    for mc in MC:
        for flavor in FLAVORS:
            name = f"receipt-{flavor}-{mc}.json"
            expected_names.add(name)
            receipt = json.loads((merged / name).read_text(encoding="utf-8"))
            assert receipt["schema"] == 1 and receipt["commit"] == commit
            assert receipt["callmod_source_sha256"] == source
            assert receipt["minecraft"] == mc and receipt["flavor"] == flavor
            assert receipt["java"]["major"] == expected_java(flavor, mc)
            assert receipt["full_transitive_dependency_lock"] is False
            jars = receipt["jars"]
            expected = expected_jars(flavor, mc)
            assert len(jars) == len(expected) and {j["name"] for j in jars} == expected
            for jar in jars:
                filename = jar["name"]
                assert filename not in expected_names, f"Duplicate artifact name {filename}"
                expected_names.add(filename)
                assert jar_info(merged / filename) == jar, f"Artifact mismatch {filename}"
            if flavor == "fabric":
                assert SAFE_VERSION.fullmatch(receipt["selected"]["fabric_api"])
                if mc in ("1.17.1", "1.18.2"):
                    assert receipt["selected"]["fabric_api_evidence"]["legacy_sha512_verified_in_build_log"] is True
            else:
                assert SAFE_VERSION.fullmatch(receipt["selected"]["forge_version"])
                assert SAFE_HASH.fullmatch(receipt["selected"]["official_mdk_sha256"])
            receipts.append(receipt)
    assert {p.name for p in merged.iterdir()} == expected_names, "Unexpected/missing output file"
    # Exact same production verifier: archive CRC, classes, metadata, mod set and mixins.
    subprocess.run([sys.executable, "scripts/verify-callmods.py", str(merged)], check=True)
    count = sum(len(r["jars"]) for r in receipts)
    assert count == len(MC) * 3 and len(receipts) == len(MC) * 2
    proof = {"schema": 1, "commit": commit, "callmod_source_sha256": source,
             "matrix_cells": len(receipts), "jars_verified": count,
             "full_transitive_dependency_lock": False,
             "gameplay_runtime_verified": False, "receipts": receipts}
    output.write_text(json.dumps(proof, indent=2) + "\n", encoding="utf-8")
    print(f"QA PASS: {len(receipts)} exact cells, {count} JARs, source {source}, no gameplay runtime proof.")


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("source")
    p = sub.add_parser("receipt")
    p.add_argument("--flavor", choices=FLAVORS, required=True)
    p.add_argument("--mc", choices=MC, required=True)
    p.add_argument("--source", required=True)
    p.add_argument("--commit", required=True)
    p.add_argument("--log", type=Path, required=True)
    p.add_argument("--dest", type=Path, required=True)
    p = sub.add_parser("aggregate")
    p.add_argument("--source", required=True)
    p.add_argument("--commit", required=True)
    p.add_argument("--merged", type=Path, required=True)
    p.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.action == "source":
        print(source_digest()[0])
    elif args.action == "receipt":
        make_receipt(args.flavor, args.mc, args.source, args.commit, args.log, args.dest)
    else:
        verify_aggregate(args.source, args.commit, args.merged, args.output)


if __name__ == "__main__":
    main()
