#!/bin/bash
# LAN API signature changed between 26.1, 26.2 and 26.3.
set -euo pipefail
MC=$1
FILE=$2
case "$MC" in
  26.2*) sed -i 's/publishServer(null, false, port)/publishServer(net.minecraft.server.MinecraftServer.MultiplayerScope.LAN, null, false, port)/' "$FILE" ;;
  26.3*|26.4*) sed -i 's/publishServer(null, false, port)/publishServer(net.minecraft.server.MinecraftServer.MultiplayerScope.LAN, false, port)/' "$FILE" ;;
esac
