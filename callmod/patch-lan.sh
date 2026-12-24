#!/bin/bash
set -euo pipefail
MC=$1
J=$2
case "$MC" in
  # The native LanScreen/mixin rely on modern widget APIs. Historical builds keep
  # the existing EXE confirmation dialog (selected friends only), not automatic/open LAN.
  1.17*|1.18*|1.19*|1.20*|1.21.1|1.21.4|1.21.8)
    rm -f "$J/LanScreen.java"
    python3 - "$J/Panel.java" <<'PY'
import sys
p=sys.argv[1]
s=open(p).read()
a=s.index('            // TIMOR_LAN_BEGIN')
b=s.index('            // TIMOR_LAN_END',a)+len('            // TIMOR_LAN_END')
s=s[:a]+'''            String[] tabs={in?"Звонок":"Друзья","Каналы","Настройки"};
            int tw=(W-16-2*SocialLook.GAP)/3;
            for(int i=0;i<3;i++)if(panelButton(g,tabs[i],x+8+i*(tw+SocialLook.GAP),y+33,tw,20,tab==i,false)){
                ask=null;tab=i;page=0;activateFocus=false;
            }'''+s[b:]
a=s.index('            // TIMOR_LAN_REQUEST_BEGIN')
b=s.index('            // TIMOR_LAN_REQUEST_END',a)+len('            // TIMOR_LAN_REQUEST_END')
s=s[:a]+'''            if (button(g, "Выбрать друзей", x + 10, y + 34, bw, GREEN)) {
                answeredWorld=i.id;
                send("world-accept", i.id);
            }'''+s[b:]
open(p,'w').write(s)
PY
    ;;
  1.21.*|26.1|26.1.*)
    sed -i 's/mc\.gui\.setScreen/mc.setScreen/g' "$J/LanScreen.java" "$J/Panel.java"
    ;;
esac
