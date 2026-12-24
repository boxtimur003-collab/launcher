# Historical compatibility

The separate **Verify extended Minecraft compatibility** workflow (manual dispatch or push to the dedicated `launcher-compat-dec24` branch) produces candidate artifacts; it does not change the required release matrix. Promote an exact version/flavor to the release matrix and packaging verifier only after its full loader build and basic runtime smoke check pass.

Local `javac --release` against official Minecraft remapped classes and the corresponding real loader APIs compiled the social/voice HUD, call alert, world bridge and loader entrypoint on every candidate:

| Minecraft | Java | Fabric API | Forge API |
| --- | ---: | --- | --- |
| 1.17.1 | 16 | 0.46.1+1.17 | 37.1.1 |
| 1.18.2 | 17 | 0.77.0+1.18.2 | 40.3.12 |
| 1.19.4 | 17 | 0.87.2+1.19.4 | 45.4.5 |
| 1.20.1 | 17 | 0.92.13+1.20.1 | 47.4.32 |
| 1.20.6 | 21 | 0.100.8+1.20.6 | 50.2.17 |
| 1.21.1 | 21 | 0.116.19+1.21.1 | 52.1.22 |
| 1.21.4 | 21 | 0.119.4+1.21.4 | 54.1.22 |
| 1.21.8 | 21 | 0.136.1+1.21.8 | 58.1.26 |
| 26.1.1 | 25 | 0.155.5+26.1.2 (declares 26.1 compatibility) | 63.0.2 |
| 26.1.2 | 25 | 0.155.5+26.1.2 | 64.1.8 |
| 26.4.1 | 25 | 0.170.1+26.4.1 | 68.0.2 |

The existing 1.19.2, 1.21.11, 26.1, 26.2, 26.3, 26.4 builds remain required. No claim is made for omitted individual patch releases, snapshot builds, NeoForge or Vanilla. Quilt may use a Fabric artifact only when its loader explicitly reports compatibility.

The extended historical branches support the native social/voice panel, call toast and existing world-state bridge, not the modern appearance mixin; the latter remains restricted to 1.21.11 and 26.x. Native interface sound controls exist from 1.21.11 in the tested versions; earlier versions respect the master sound slider. Historical versions use the current private invitation chooser in the Windows EXE via the legacy bridge: no automatic public LAN access. The native modern LAN screen and appearance mixins are compiled only on 1.21.11 and 26.x.

Integration recheck against the current desktop/released-mod source (5bca7a1): actual
Fabric and Forge source-preparation scripts were run for all 34 combinations (12 existing,
22 candidates). All 12 existing generated Java/resource trees were byte-identical to
the baseline; all 22 new prepared trees compiled with the actual Mojang/API binaries.
The three additional 26.x versions also compiled the modern appearance and native LAN
screens/mixins. The eight historical versions deliberately omit those modern mixins
and retain the privacy-checked desktop invitation flow. Official Forge MDK metadata
was checked for each candidate. This is a compilation/preparation check, not a full
Gradle artifact/reobfuscation or in-game runtime test.
