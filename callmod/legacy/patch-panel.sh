#!/bin/bash
# Переделывает Panel.java (написан под 26.x) под Minecraft 1.19.x: ./patch-panel.sh path/to/Panel.java
set -euo pipefail
sed -i \
  -e '/^import net\.minecraft\.client\.gui\.GuiGraphicsExtractor;$/d' \
  -e 's/GuiGraphicsExtractor/Gfx/g' \
  -e '/^import net\.minecraft\.resources\.Identifier;$/d' \
  -e 's|private static final KeyMapping\.Category GROUP = .*|private static final String GROUP = "key.category.timorcall.main";|' \
  -e 's/mc\.gui\.screen()/mc.screen/g' \
  -e 's/mc\.gui\.setScreen/mc.setScreen/g' \
  -e 's/isKeyDown(Minecraft\.getInstance()\.getWindow(), /isKeyDown(Minecraft.getInstance().getWindow().getWindow(), /' \
  -e 's/mc\.getWindow()\.handle()/mc.getWindow().getWindow()/g' \
  "$1"
# если что-то из замен не сработало, лучше упасть здесь, чем получить непонятную ошибку компиляции
! grep -nE 'GuiGraphicsExtractor|Identifier|KeyMapping\.Category|gui\.screen\(\)|gui\.setScreen|\.handle\(\)' "$1" || { echo "patch-panel: остались неизменённые места" >&2; exit 1; }
