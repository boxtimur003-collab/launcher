#!/bin/bash
# Match native Minecraft graphics/key APIs. Keep exact versions rather than silently reusing mismatched JARs.
set -euo pipefail
MC=$1
J=$2
ROOT=$(cd "$(dirname "$0")/.." && pwd)
P="$J/Panel.java"; S="$J/PhoneScreen.java"
case "$MC" in
  1.17.1|1.18.2)
    cp "$ROOT"/legacy/{Gfx,PhoneScreen}.java "$J/"
    bash "$ROOT/legacy/patch-panel.sh" "$P"
    sed -i 's/Component.literal(/new net.minecraft.network.chat.TextComponent(/' "$S"
    ;;
  1.19.4)
    cp "$ROOT"/legacy/{Gfx,PhoneScreen}.java "$J/"
    bash "$ROOT/legacy/patch-panel.sh" "$P"
    ;;
  1.20.1|1.20.6|1.21.1|1.21.4|1.21.8)
    sed -i 's/mc\.gui\.screen()/mc.screen/g; s/mc\.gui\.setScreen/mc.setScreen/g; s/GuiGraphicsExtractor/GuiGraphics/g; s/g\.text(/g.drawString(/g; s/extractRenderState(/render(/g; s/extractBackground(/renderBackground(/g' "$P" "$S"
    sed -i 's/KeyMapping.Category GROUP = .*/String GROUP = "key.category.timorcall.main";/; /^import net.minecraft.resources.Identifier;/d; s/mc.getWindow().handle()/mc.getWindow().getWindow()/g; s/isKeyDown(Minecraft.getInstance().getWindow(), /isKeyDown(Minecraft.getInstance().getWindow().getWindow(), /g' "$P"
    case "$MC" in
      1.21.8) ;;
      *) sed -i 's/\.pose().pushMatrix()/\.pose().pushPose()/g; s/\.pose().popMatrix()/\.pose().popPose()/g; s/\.pose().scale(\([^,]*\),\([^)]*\))/\.pose().scale(\1,\2,1f)/g' "$P" ;;
    esac
    if [[ "$MC" == 1.20.1 ]]; then
      sed -i 's/renderBackground(GuiGraphics g, int mouseX, int mouseY, float delta)/renderBackground(GuiGraphics g)/; s/super.renderBackground(g, mouseX, mouseY, delta)/super.renderBackground(g)/' "$S"
    fi
    ;;
  *) echo "Unsupported compatibility API: $MC" >&2; exit 1;;
esac
