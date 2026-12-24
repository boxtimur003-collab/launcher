#!/bin/bash
# Keep the original mod entrypoints intact. All appearance hooks are optional & packaged on 1.21.11+.
set -euo pipefail
MC=$1
LOADER=$2
WORK=$3
ROOT=$(cd "$(dirname "$0")" && pwd)
[[ "$MC" == 1.21.11* || "$MC" == 26.* ]] || exit 0

J="$WORK/src/main/java/timor"
R="$WORK/src/main/resources"
cp "$ROOT"/appearance/java/timor/*.java "$J/"
mkdir -p "$J/mixin"
cp "$ROOT"/appearance/java/timor/mixin/*.java "$J/mixin/"
cp -r "$ROOT"/appearance/resources/. "$R/"
for lang in en_us ru_ru uk_ua; do
  f="$R/assets/timorcall/lang/$lang.json"
  jq -s --arg lang "$lang" '.[0] + .[1][$lang]' "$f" "$ROOT/appearance/lang.json" > "$f.tmp"
  mv "$f.tmp" "$f"
done

A="$J/AppearanceScreen.java"
M="$J/MenuLook.java"
X="$J/mixin/ScreenLookMixin.java"
C="$R/timorcall.appearance.mixins.json"
case "$MC" in
  1.21.11*)
    sed -i 's/GuiGraphicsExtractor/GuiGraphics/g; s/\.gui\.setScreen(/.setScreen(/g; s/g\.text(/g.drawString(/g; s/extractRenderState/render/g; s/extractBackground/renderBackground/g; s/extractPanorama/renderPanorama/g; s/extractMenuBackground/renderMenuBackground/g' "$A" "$M" "$X"
    ;;
  26.1|26.1.*)
    sed -i 's/\.gui\.setScreen(/.setScreen(/g' "$A" "$M"
    ;;
  26.4*)
    sed -i 's/(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta)/(GuiGraphicsExtractor g)/; s/(g, mouseX, mouseY, delta)/(g)/g' "$A"
    sed -i 's/GuiGraphicsExtractor g, float delta, CallbackInfo ci/GuiGraphicsExtractor g, CallbackInfo ci/; s/GuiGraphicsExtractor g, int mouseX, int mouseY, float delta, CallbackInfo ci/GuiGraphicsExtractor g, CallbackInfo ci/' "$X"
    ;;
esac
if [[ "$MC" == 26.* && "$LOADER" == fabric ]]; then
  sed -i 's/JAVA_21/JAVA_25/' "$C"
fi
# Absent/official runtime mappings in Forge and non-obfuscated 26.x; Loom remaps only 1.21.11.
if [[ "$LOADER" == forge || "$MC" == 26.* ]]; then
  sed -i 's/@Mixin(Screen.class)/@Mixin(value = Screen.class, remap = false)/' "$X"
fi

case "$LOADER" in
  fabric)
    f="$R/fabric.mod.json"
    jq '.mixins = ((.mixins // []) + ["timorcall.appearance.mixins.json"] | unique)' "$f" > "$f.tmp"
    mv "$f.tmp" "$f"
    ;;
  forge)
    cat >> "$WORK/build.gradle" <<'G'
tasks.named('jar', Jar) {
    manifest { attributes['MixinConfigs'] = 'timorcall.appearance.mixins.json' }
}
G
    ;;
  *) echo "Unsupported loader: $LOADER" >&2; exit 1 ;;
esac
