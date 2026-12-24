#!/bin/bash
# Сборка под Forge на основе официального MDK: ./forge/build.sh 26.4 (или 1.21.11, 1.19.2)
set -euo pipefail
MC=$1
cd "$(dirname "$0")/.."
ROOT=$PWD
source "$ROOT/gradle-retry.sh"
V=$(curl -sf https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json | jq -r --arg m "$MC" '.promos[$m+"-latest"] // empty')
[ -n "$V" ] || { echo "Forge для $MC ещё не выпущен"; exit 1; }
rm -rf work-forge && mkdir -p work-forge dist && cd work-forge
curl -sfL -o mdk.zip "https://maven.minecraftforge.net/net/minecraftforge/forge/$MC-$V/forge-$MC-$V-mdk.zip"
unzip -q mdk.zip
rm -rf src/main/java && mkdir -p src/main/java/timor src/main/resources/META-INF
COMPAT=false
case "$MC" in 1.17.1|1.18.2|1.19.4|1.20.1|1.20.6|1.21.1|1.21.4|1.21.8) COMPAT=true;; esac
if $COMPAT; then
  cp "$ROOT"/src/main/java/timor/{Panel,PhoneScreen,CallAlertSound,SocialLook}.java src/main/java/timor/
  bash "$ROOT/compat/patch-forge.sh" "$MC" src/main/java/timor src/main/resources/META-INF
elif [[ $MC == 1.19* ]]; then
  # 1.19.x: ещё нет GuiGraphics, свои CallForge, PhoneScreen, mods.toml и обёртка Gfx лежат в legacy/
  cp "$ROOT/legacy/CallForge.java" "$ROOT/legacy/Gfx.java" "$ROOT/legacy/PhoneScreen.java" "$ROOT/src/main/java/timor/Panel.java" src/main/java/timor/
  cp "$ROOT/src/main/java/timor/CallAlertSound.java" "$ROOT/src/main/java/timor/SocialLook.java" src/main/java/timor/
  bash "$ROOT/legacy/patch-panel.sh" src/main/java/timor/Panel.java
  cp "$ROOT/legacy/mods.toml" src/main/resources/META-INF/mods.toml
else
  cp "$ROOT/forge/CallForge.java" "$ROOT/src/main/java/timor/Panel.java" "$ROOT/src/main/java/timor/PhoneScreen.java" src/main/java/timor/
  cp "$ROOT/src/main/java/timor/CallAlertSound.java" "$ROOT/src/main/java/timor/SocialLook.java" src/main/java/timor/
  cp "$ROOT/forge/mods.toml" src/main/resources/META-INF/mods.toml
fi
cp "$ROOT/src/main/java/timor/WorldBridge.java" src/main/java/timor/
if [[ $MC != 1.19* ]]; then cp "$ROOT/src/main/java/timor/LanScreen.java" src/main/java/timor/; fi
bash "$ROOT/patch-lan.sh" "$MC" src/main/java/timor
bash "$ROOT/patch-world.sh" "$MC" src/main/java/timor/WorldBridge.java
cp -r "$ROOT/src/main/resources/assets" src/main/resources/
sed -i 's/^mod_id=.*/mod_id=timorcall/; s/^mod_group_id=.*/mod_group_id=timor/' gradle.properties
if $COMPAT; then
  case "$MC" in
    1.17.1) export JAVA_HOME=$JAVA_HOME_16_X64;;
    1.18.2|1.19.4|1.20.1) export JAVA_HOME=$JAVA_HOME_17_X64;;
    *) export JAVA_HOME=$JAVA_HOME_21_X64;;
  esac
elif [[ $MC == 1.19* ]]; then
  # ForgeGradle 5 из MDK для 1.19.2 работает только на Java 17
  export JAVA_HOME=$JAVA_HOME_17_X64
elif [[ $MC == 1.* ]]; then
  sed -i 's/mc\.gui\.screen()/mc.screen/g; s/mc\.gui\.setScreen/mc.setScreen/g; s/GuiGraphicsExtractor/GuiGraphics/g; s/g\.text(/g.drawString(/g; s/extractRenderState(/render(/g; s/extractBackground(/renderBackground(/g' src/main/java/timor/Panel.java src/main/java/timor/PhoneScreen.java
  export JAVA_HOME=$JAVA_HOME_21_X64
fi
# 26.1 ещё использует поле screen в Minecraft, а не GUI.
case $MC in 26.1|26.1.*) sed -i 's/mc\.gui\.screen()/mc.screen/g; s/mc\.gui\.setScreen/mc.setScreen/g' src/main/java/timor/Panel.java src/main/java/timor/PhoneScreen.java ;; esac
# с 26.3 isKeyDown принимает только код клавиши
case $MC in 26.3*|26.4*) sed -i 's/org\.lwjgl\.glfw\.GLFW\.glfwGetMouseButton(mc\.getWindow().handle(), 0) == 1/(org.lwjgl.sdl.SDLMouse.SDL_GetMouseState((java.nio.FloatBuffer) null, null) \& 1) != 0/; s/Type\.KEYSYM/Type.KEYBOARD/g; s/isKeyDown(Minecraft\.getInstance()\.getWindow(), /isKeyDown(/' src/main/java/timor/Panel.java ;; esac
# в 26.4 координаты мыши и delta переехали внутрь GuiGraphicsExtractor
case $MC in 26.4*) sed -i 's/(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta)/(GuiGraphicsExtractor g)/; s/super\.extractRenderState(g, mouseX, mouseY, delta)/super.extractRenderState(g)/; s/super\.extractBackground(g, mouseX, mouseY, delta)/super.extractBackground(g)/' src/main/java/timor/PhoneScreen.java ;; esac
# в 26.4 у MouseHandler нет xpos/ypos: координаты берём из GuiGraphicsExtractor
case $MC in 26.4*) sed -i 's/mx = (int) (mc\.mouseHandler\.xpos().*;/mx = g.mouseX();/; s/my = (int) (mc\.mouseHandler\.ypos().*;/my = g.mouseY();/' src/main/java/timor/Panel.java ;; esac
bash "$ROOT/patch-appearance.sh" "$MC" forge "$PWD"
bash "$ROOT/patch-lan-entry.sh" "$MC" forge "$PWD"
chmod +x gradlew && gradle_retry ./gradlew build --no-daemon "${GR_OPTS[@]}"
cp "$(ls build/libs/*.jar | grep -v sources | head -1)" "$ROOT/dist/timor-call-forge-$MC.jar"
