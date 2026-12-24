#!/bin/bash
set -euo pipefail
MC=$1
LOADER=$2
WORK=$3
ROOT=$(cd "$(dirname "$0")" && pwd)
[[ "$MC" == 1.21.11* || "$MC" == 26.* ]] || exit 0
J="$WORK/src/main/java/timor/mixin"
R="$WORK/src/main/resources"
mkdir -p "$J"
cp "$ROOT/lan/LanPauseMixin.java" "$J/"
if [[ "$LOADER" == forge || "$MC" == 26.* ]]; then
  sed -i 's/@Mixin(Screen.class)/@Mixin(value = Screen.class, remap = false)/' "$J/LanPauseMixin.java"
fi
# The existing appearance hook already registers this mixin config with Fabric and Forge.
C="$R/timorcall.appearance.mixins.json"
jq '.client = ((.client // []) + ["LanPauseMixin"] | unique)' "$C" > "$C.tmp"
mv "$C.tmp" "$C"
