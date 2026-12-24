#!/bin/bash
# Сборка мода под одну версию: ./build.sh 26.4 (или 1.21.11, 1.19.2)
set -euo pipefail
MC=$1
cd "$(dirname "$0")"
source ./gradle-retry.sh
rm -rf work && mkdir work && cp -r src work/
bash patch-world.sh "$MC" work/src/main/java/timor/WorldBridge.java
bash patch-lan.sh "$MC" work/src/main/java/timor
J=work/src/main/java/timor/CallHud.java
P=work/src/main/java/timor/Panel.java
sed -i "s/@MC@/$MC/" work/src/main/resources/fabric.mod.json
API=$(curl -sfG https://api.modrinth.com/v2/project/fabric-api/version --data-urlencode "game_versions=[\"$MC\"]" | jq -r '[.[]|select(.loaders|index("fabric"))][0].version_number')
PLUGIN=net.fabricmc.fabric-loom; DEP=implementation; MAP=""; RELEASE=25
H=work/src/main/java/timor/CallHud.java
S=work/src/main/java/timor/PhoneScreen.java
case $MC in
  26.4*) ;;
  26.1|26.1.*) sed -i 's|/\*DELTA\*/|, delta|' $H
     sed -i 's/mc\.gui\.screen()/mc.screen/g; s/mc\.gui\.setScreen/mc.setScreen/g' $P $S ;;
  26.*) sed -i 's|/\*DELTA\*/|, delta|' $H ;;
  # 1.19.x: ещё нет GuiGraphics, рисуют через PoseStack. Свои CallHud, PhoneScreen и обёртка Gfx лежат в legacy/
  1.19*) cp legacy/Gfx.java legacy/PhoneScreen.java legacy/CallHud.java work/src/main/java/timor/
     bash legacy/patch-panel.sh $P
     PLUGIN=net.fabricmc.fabric-loom-remap; DEP=modImplementation; MAP='mappings loom.officialMojangMappings()'; RELEASE=17 ;;
  *) sed -i 's|/\*DELTA\*/|, delta|' $H
     sed -i 's/keymapping\.v1\.KeyMappingHelper/keybinding.v1.KeyBindingHelper/; s/KeyMappingHelper\.registerKeyMapping/KeyBindingHelper.registerKeyBinding/' $H
     sed -i 's/mc\.gui\.screen()/mc.screen/g; s/mc\.gui\.setScreen/mc.setScreen/g; s/GuiGraphicsExtractor/GuiGraphics/g; s/g\.text(/g.drawString(/g; s/extractRenderState(/render(/g; s/extractBackground(/renderBackground(/g' $P $S
     PLUGIN=net.fabricmc.fabric-loom-remap; DEP=modImplementation; MAP='mappings loom.officialMojangMappings()'; RELEASE=21 ;;
esac
# с 26.3 ввод идёт через SDL: isKeyDown без окна, а тип клавиши называется KEYBOARD
case $MC in 26.3*|26.4*) sed -i 's/org\.lwjgl\.glfw\.GLFW\.glfwGetMouseButton(mc\.getWindow().handle(), 0) == 1/(org.lwjgl.sdl.SDLMouse.SDL_GetMouseState((java.nio.FloatBuffer) null, null) \& 1) != 0/; s/Type\.KEYSYM/Type.KEYBOARD/g; s/isKeyDown(Minecraft\.getInstance()\.getWindow(), /isKeyDown(/' $P ;; esac
# в 26.4 координаты мыши и delta переехали внутрь GuiGraphicsExtractor
case $MC in 26.4*) sed -i 's/(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta)/(GuiGraphicsExtractor g)/; s/super\.extractRenderState(g, mouseX, mouseY, delta)/super.extractRenderState(g)/; s/super\.extractBackground(g, mouseX, mouseY, delta)/super.extractBackground(g)/' $S ;; esac
# в 26.4 у MouseHandler нет xpos/ypos: координаты берём из GuiGraphicsExtractor
case $MC in 26.4*) sed -i 's/mx = (int) (mc\.mouseHandler\.xpos().*;/mx = g.mouseX();/; s/my = (int) (mc\.mouseHandler\.ypos().*;/my = g.mouseY();/' $P ;; esac
cat > work/settings.gradle <<G
pluginManagement { repositories { maven { url = 'https://maven.fabricmc.net/' }; gradlePluginPortal() } }
rootProject.name = 'timor-call'
G
cat > work/build.gradle <<G
plugins { id '$PLUGIN' version '1.19-SNAPSHOT' }
dependencies {
  minecraft 'com.mojang:minecraft:$MC'
  $MAP
  $DEP 'net.fabricmc:fabric-loader:0.20.1'
  $DEP 'net.fabricmc.fabric-api:fabric-api:$API'
}
tasks.withType(JavaCompile).configureEach { options.release = $RELEASE; options.encoding = 'UTF-8' }
G
bash ./patch-appearance.sh "$MC" fabric work
bash ./patch-lan-entry.sh "$MC" fabric work
(cd work && gradle_retry gradle build --no-daemon "${GR_OPTS[@]}")
mkdir -p dist
cp "$(ls work/build/libs/*.jar | grep -v sources | head -1)" "dist/timor-call-$MC.jar"
curl -sfL -o "dist/timor-fabric-api-$MC.jar" "https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/$API/fabric-api-$API.jar"
