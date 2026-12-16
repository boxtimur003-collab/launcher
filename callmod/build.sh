#!/bin/bash
# Сборка мода под одну версию: ./build.sh 26.4
set -euo pipefail
MC=$1
cd "$(dirname "$0")"
rm -rf work && mkdir work && cp -r src work/
J=work/src/main/java/timor/CallHud.java
P=work/src/main/java/timor/Panel.java
sed -i "s/@MC@/$MC/" work/src/main/resources/fabric.mod.json
API=$(curl -sfG https://api.modrinth.com/v2/project/fabric-api/version --data-urlencode "game_versions=[\"$MC\"]" | jq -r '[.[]|select(.loaders|index("fabric"))][0].version_number')
PLUGIN=net.fabricmc.fabric-loom; DEP=implementation; MAP=""; RELEASE=25
case $MC in
  26.4*) ;;
  26.*) sed -i 's|/\*DELTA\*/|, delta|' $J ;;
  *) sed -i 's|/\*DELTA\*/|, delta|' $J
     sed -i 's/mc\.gui\.screen()/mc.screen/g; s/mc\.gui\.setScreen/mc.setScreen/g; s/GuiGraphicsExtractor/GuiGraphics/g; s/g\.text(/g.drawString(/g' $P
     PLUGIN=net.fabricmc.fabric-loom-remap; DEP=modImplementation; MAP='mappings loom.officialMojangMappings()'; RELEASE=21 ;;
esac
# с 26.3 isKeyDown принимает только код клавиши
case $MC in 26.3*|26.4*) sed -i 's/isKeyDown(mc\.getWindow(), /isKeyDown(/' $P ;; esac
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
(cd work && gradle build --no-daemon)
mkdir -p dist
cp "$(ls work/build/libs/*.jar | grep -v sources | head -1)" "dist/timor-call-$MC.jar"
curl -sfL -o "dist/timor-fabric-api-$MC.jar" "https://maven.fabricmc.net/net/fabricmc/fabric-api/fabric-api/$API/fabric-api-$API.jar"
