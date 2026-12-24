#!/bin/bash
set -euo pipefail
MC=$1
J=$2
R=$3
ROOT=$(cd "$(dirname "$0")/.." && pwd)
F="$J/CallForge.java"
bash "$ROOT/compat/patch-api.sh" "$MC" "$J"
case "$MC" in
  1.17.1|1.18.2)
    cp "$ROOT/compat/ForgeEarly.java" "$F"
    if [[ "$MC" == 1.17.1 ]]; then
      sed -i 's/net.minecraftforge.client.ClientRegistry/net.minecraftforge.fmlclient.registry.ClientRegistry/; s/net.minecraftforge.network.NetworkConstants/net.minecraftforge.fmllegacy.network.FMLNetworkConstants/; s/NetworkConstants.IGNORESERVERONLY/FMLNetworkConstants.IGNORESERVERONLY/' "$F"
    fi
    ;;
  1.19.4|1.20.1)
    cp "$ROOT/legacy/CallForge.java" "$F"
    if [[ "$MC" == 1.20.1 ]]; then sed -i 's/panel.draw(new Gfx(ps))/panel.draw(ps)/' "$F"; fi
    ;;
  1.20.6|1.21.1|1.21.4)
    cp "$ROOT/compat/ForgeGui.java" "$F"
    if [[ "$MC" == 1.20.6 ]]; then sed -i 's/ResourceLocation.fromNamespaceAndPath(/new ResourceLocation(/' "$F"; fi
    ;;
  1.21.8)
    cp "$ROOT/compat/ForgeBus.java" "$F"
    ;;
  *) exit 1;;
esac
if [[ "$MC" == 1.17.1 || "$MC" == 1.18.2 || "$MC" == 1.19.4 || "$MC" == 1.20.1 ]]; then
  case "$MC" in 1.17.1) FORGE=37;;1.18.2) FORGE=40;;1.19.4) FORGE=45;;1.20.1) FORGE=47;;esac
  cp "$ROOT/legacy/mods.toml" "$R/mods.toml"
  sed -i "s/\[43,)/[$FORGE,)/g; s/\[1.19.2\]/[$MC]/g" "$R/mods.toml"
else
  cp "$ROOT/forge/mods.toml" "$R/mods.toml"
fi
