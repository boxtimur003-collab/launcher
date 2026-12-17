#!/bin/bash
# Сборка под Forge на основе официального MDK: ./forge/build.sh 26.4
set -euo pipefail
MC=$1
cd "$(dirname "$0")/.."
ROOT=$PWD
V=$(curl -sf https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json | jq -r --arg m "$MC" '.promos[$m+"-latest"] // empty')
[ -n "$V" ] || { echo "Forge для $MC ещё не выпущен"; exit 1; }
rm -rf work-forge && mkdir -p work-forge dist && cd work-forge
curl -sfL -o mdk.zip "https://maven.minecraftforge.net/net/minecraftforge/forge/$MC-$V/forge-$MC-$V-mdk.zip"
unzip -q mdk.zip
rm -rf src/main/java && mkdir -p src/main/java/timor src/main/resources/META-INF
cp "$ROOT/forge/CallForge.java" "$ROOT/src/main/java/timor/Panel.java" "$ROOT/src/main/java/timor/PhoneScreen.java" src/main/java/timor/
cp "$ROOT/forge/mods.toml" src/main/resources/META-INF/mods.toml
cp -r "$ROOT/src/main/resources/assets" src/main/resources/
sed -i 's/^mod_id=.*/mod_id=timorcall/; s/^mod_group_id=.*/mod_group_id=timor/' gradle.properties
if [[ $MC == 1.* ]]; then
  sed -i 's/mc\.gui\.screen()/mc.screen/g; s/mc\.gui\.setScreen/mc.setScreen/g; s/GuiGraphicsExtractor/GuiGraphics/g; s/g\.text(/g.drawString(/g; s/extractRenderState(/render(/g; s/extractBackground(/renderBackground(/g' src/main/java/timor/Panel.java src/main/java/timor/PhoneScreen.java
  export JAVA_HOME=$JAVA_HOME_21_X64
fi
# с 26.3 isKeyDown принимает только код клавиши
case $MC in 26.3*|26.4*) sed -i 's/org\.lwjgl\.glfw\.GLFW\.glfwGetMouseButton(mc\.getWindow().handle(), 0) == 1/(org.lwjgl.sdl.SDLMouse.SDL_GetMouseState((java.nio.FloatBuffer) null, null) \& 1) != 0/; s/Type\.KEYSYM/Type.KEYBOARD/g; s/isKeyDown(Minecraft\.getInstance()\.getWindow(), /isKeyDown(/' src/main/java/timor/Panel.java ;; esac
# в 26.4 координаты мыши и delta переехали внутрь GuiGraphicsExtractor
case $MC in 26.4*) sed -i 's/(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta)/(GuiGraphicsExtractor g)/; s/super\.extractRenderState(g, mouseX, mouseY, delta)/super.extractRenderState(g)/; s/super\.extractBackground(g, mouseX, mouseY, delta)/super.extractBackground(g)/' src/main/java/timor/PhoneScreen.java ;; esac
# в 26.4 у MouseHandler нет xpos/ypos: координаты берём из GuiGraphicsExtractor
case $MC in 26.4*) sed -i 's/mx = (int) (mc\.mouseHandler\.xpos().*;/mx = g.mouseX();/; s/my = (int) (mc\.mouseHandler\.ypos().*;/my = g.mouseY();/' src/main/java/timor/Panel.java ;; esac
chmod +x gradlew && ./gradlew build --no-daemon
cp "$(ls build/libs/*.jar | grep -v sources | head -1)" "$ROOT/dist/timor-call-forge-$MC.jar"
