#!/bin/bash
# Smoke test resources and version-specific preparation without launching a game.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
javac -encoding UTF-8 -d "$TMP/classes" "$ROOT/appearance/java/timor/LookOptions.java" "$ROOT/appearance/tests/LookOptionsTest.java"
java -cp "$TMP/classes" timor.LookOptionsTest
javac -encoding UTF-8 -d "$TMP/classes" "$ROOT/appearance/java/timor/TitleParticles.java" "$ROOT/appearance/tests/TitleParticlesTest.java"
java -cp "$TMP/classes" timor.TitleParticlesTest
# Retain the prior released ringtone state/lease checks in the same CI entrypoint.
javac -encoding UTF-8 -d "$TMP/classes" "$ROOT/src/main/java/timor/CallAlertSound.java" "$ROOT/tests/AlertSoundTest.java"
java -cp "$TMP/classes" timor.AlertSoundTest
for mc in 1.19.2 1.21.11 26.1 26.2 26.3 26.4; do
  for loader in fabric forge; do
    work="$TMP/$mc-$loader"
    mkdir -p "$work/src/main/java/timor" "$work/src/main/resources"
    cp -r "$ROOT/src/main/resources/." "$work/src/main/resources/"
    touch "$work/build.gradle"
    bash "$ROOT/patch-appearance.sh" "$mc" "$loader" "$work"
    j="$work/src/main/java/timor"
    r="$work/src/main/resources"
    if [[ "$mc" == 1.19.2 ]]; then
      test ! -f "$j/MenuLook.java"
      test ! -f "$r/timorcall.appearance.mixins.json"
      continue
    fi
    test -f "$j/mixin/ScreenLookMixin.java"
    test -f "$j/MenuLook.java"
    test -f "$j/mixin/TitleFpsMixin.java"
    grep -q 'MenuLook.drawTitle(g)' "$j/mixin/ScreenLookMixin.java"
    grep -q 'MenuLook.drawStatic(g)' "$j/AppearanceScreen.java"
    grep -q 'if (MenuLook.base.*MenuLook.drawStatic(g)' "$j/mixin/ScreenLookMixin.java"
    ! grep -q 'MenuLook.drawTitle(g)' "$j/AppearanceScreen.java"
    jq -e '.client[0] == "ScreenLookMixin" and .package == "timor.mixin"' "$r/timorcall.appearance.mixins.json" >/dev/null
    for lang in en_us ru_ru uk_ua; do
      jq -e 'has("timorcall.appearance") and has("key.timorcall.menu")' "$r/assets/timorcall/lang/$lang.json" >/dev/null
    done
    if [[ "$loader" == fabric ]]; then
      jq -e '.mixins | index("timorcall.appearance.mixins.json")' "$r/fabric.mod.json" >/dev/null
    else
      grep -q 'MixinConfigs' "$work/build.gradle"
    fi
    case "$mc" in
      1.21.11)
        grep -q 'void timor\$background(GuiGraphics g, int mouseX, int mouseY, float delta, CallbackInfo ci)' "$j/mixin/ScreenLookMixin.java"
        grep -q 'void renderBackground(GuiGraphics g, int mouseX, int mouseY, float delta)' "$j/AppearanceScreen.java"
        ;;
      26.4)
        grep -q 'void timor\$background(GuiGraphicsExtractor g, CallbackInfo ci)' "$j/mixin/ScreenLookMixin.java"
        grep -q 'void extractRenderState(GuiGraphicsExtractor g)' "$j/AppearanceScreen.java"
        ;;
      *)
        grep -q 'void timor\$background(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta, CallbackInfo ci)' "$j/mixin/ScreenLookMixin.java"
        ;;
    esac
    echo "$mc/$loader prepared"
  done
done
python3 - "$ROOT/appearance/resources/assets/timorcall/textures/gui/appearance" <<'PY'
from pathlib import Path
import struct
import sys
root = Path(sys.argv[1])
sizes = {"autumn": (3840, 2160), "maple": (72, 72), "gold": (72, 72), "sakura": (72, 72)}
for asset, size in sizes.items():
    header = (root / f"{asset}.png").read_bytes()[:26]
    assert header[:8] == b"\x89PNG\r\n\x1a\n" and header[12:16] == b"IHDR"
    assert struct.unpack(">II", header[16:24]) == size, asset
    if asset != "autumn":
        assert header[25] == 6, f"{asset}: RGBA expected"
for name in ("sakura_valley", "winter", "underwater", "night"):
    h=(root/f"{name}.png").read_bytes()[:26]
    assert struct.unpack(">II",h[16:24])==(1920,1080),name
for p in (root/"icons").glob("*.png"):
    h=p.read_bytes()[:26]
    assert struct.unpack(">II",h[16:24])==(112,112) and h[25]==6,p
assert len(list((root/"icons").glob("*.png"))) >= 25
frames=root.parent/"sprites"/"appearance"/"frames"
for theme in ("autumn","sakura_valley","winter","underwater","night"):
    inv=(root/"frames"/theme/"inventory.png").read_bytes()[:26]
    assert struct.unpack(">II",inv[16:24])==(256,256) and inv[25]==6,theme
    for file,size in {"hud/hotbar":(182,22),"hud/hotbar_selection":(24,23),"container/slot":(18,18)}.items():
        h=(frames/theme/f"{file}.png").read_bytes()[:26]
        assert struct.unpack(">II",h[16:24])==size and h[25]==6,(theme,file)
print("All backgrounds, icons, particle transparency and native sprite dimensions passed")
PY
