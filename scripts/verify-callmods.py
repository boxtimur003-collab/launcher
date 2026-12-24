#!/usr/bin/env python3
"""Fail packaging when an integration JAR is missing, corrupt, or lacks modern features."""
from pathlib import Path
import sys
import zipfile

ROOT = Path(sys.argv[1] if len(sys.argv) > 1 else 'resources/callmod')
VERSIONS = ('1.19.2', '1.21.11', '26.1', '26.2', '26.3', '26.4')
EXPECTED = set()
for version in VERSIONS:
    for flavor in ('', 'forge-'):
        name = f'timor-call-{flavor}{version}.jar'
        EXPECTED.add(name)
        with zipfile.ZipFile(ROOT / name) as jar:
            entries = set(jar.namelist())
            assert jar.testzip() is None, f'Corrupt archive: {name}'
            assert 'timor/WorldBridge.class' in entries, f'Missing world bridge in {name}'
            assert 'timor/Panel.class' in entries, f'Missing HUD in {name}'
            assert 'timor/CallAlertSound.class' in entries, f'Missing prior call alerts in {name}'
            assert ('META-INF/mods.toml' if flavor else 'fabric.mod.json') in entries, f'Missing loader metadata in {name}'
            if version != '1.19.2':
                assert {'timor/MenuLook.class', 'timor/AppearanceScreen.class', 'timor/mixin/ScreenLookMixin.class',
                        'timorcall.appearance.mixins.json', 'assets/timorcall/textures/gui/appearance/autumn.png'} <= entries, f'Incomplete appearance assets in {name}'
        print(f'Verified {name}')
    api = f'timor-fabric-api-{version}.jar'
    EXPECTED.add(api)
    with zipfile.ZipFile(ROOT / api) as jar:
        assert jar.testzip() is None and 'fabric.mod.json' in jar.namelist(), f'Corrupt Fabric API {api}'
assert set(p.name for p in ROOT.glob('*.jar')) == EXPECTED, 'Unexpected or missing mod assets'
print(f'All {len(EXPECTED)} bundled JARs verified for {len(VERSIONS)} Minecraft versions')
