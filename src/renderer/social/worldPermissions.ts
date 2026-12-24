/** Ephemeral Windows-EXE capability and recipient-scoped private world grants. */
import { useEffect, useMemo, useState } from 'react';
import { onDisconnect, onValue, ref, remove, serverTimestamp, set } from 'firebase/database';
import { rtdb } from './firebase';

export interface WorldGrant { session: string }
export function parseWorldGrant(raw: unknown): WorldGrant | null {
  const x = raw as { session?: unknown } | null;
  return x && typeof x.session === 'string' && /^[a-f0-9-]{36}$/.test(x.session)
    ? { session: x.session } : null;
}
export function desktopAvailable(raw: unknown, now = Date.now()): boolean {
  const x = raw as { kind?: unknown; at?: unknown } | null;
  return x?.kind === 'windows-exe' && typeof x.at === 'number' && x.at >= now - 60_000 && x.at <= now + 15_000;
}
export function useWorldPermissions(uid: string | null, friendKey: string, hidden: boolean) {
  const [desktop, setDesktop] = useState(false);
  const [desktops, setDesktops] = useState<Record<string, unknown>>({});
  const [grants, setGrants] = useState<Record<string, WorldGrant>>({});
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    setDesktop(false);
    if (!uid || hidden) return;
    void window.timor.system.windowsDesktop?.().then((value) => {
      if (active) setDesktop(value === true);
    }).catch(() => undefined);
    return () => {active = false;};
  }, [uid, hidden]);
  useEffect(() => {
    if (!uid || !desktop || hidden) return;
    const node = ref(rtdb, `desktopPresence/${uid}`);
    let connected = false, disposed = false;
    const publish = () => {
      if (connected && !disposed) void set(node, { kind:'windows-exe', at:serverTimestamp() }).catch(() => undefined);
    };
    const off = onValue(ref(rtdb, '.info/connected'), (snap) => {
      connected = snap.val() === true;
      if (connected) void onDisconnect(node).remove().then(publish).catch(() => undefined);
    });
    const timer = window.setInterval(publish, 20_000);
    return () => {disposed=true;window.clearInterval(timer);off();void remove(node).catch(() => undefined);};
  }, [uid, desktop, hidden]);
  useEffect(() => {
    setDesktops({}); setGrants({});
    if (!uid || !friendKey) return;
    const offs = friendKey.split(',').flatMap((peer) => [
      onValue(ref(rtdb,`desktopPresence/${peer}`),(snap)=>setDesktops(cur=>({...cur,[peer]:snap.val()})),()=>setDesktops(cur=>({...cur,[peer]:null}))),
      onValue(ref(rtdb,`worldAccess/${peer}/${uid}`),(snap)=>{
        const value=parseWorldGrant(snap.val());
        setGrants(cur=>{const next={...cur};if(value)next[peer]=value;else delete next[peer];return next;});
      },()=>setGrants(cur=>{const next={...cur};delete next[peer];return next;})),
    ]);
    return () => offs.forEach(off=>off());
  },[uid,friendKey]);
  const eligible = useMemo(() => new Set(Object.keys(desktops).filter(peer=>desktopAvailable(desktops[peer],now))),[desktops,now]);
  return {desktop,eligible,grants};
}
