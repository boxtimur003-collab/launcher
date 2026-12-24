import { get, onDisconnect, onValue, ref, remove, set } from 'firebase/database';
import { useEffect } from 'react';
import { buildStatus, joinTarget, type PlayInfo } from '../../shared/activity';
import { encodeWorldBuild, readWorldBuild } from '../../shared/worldBuild';
import { useLauncher } from '../store';
import { rtdb } from './firebase';

export async function friendWorldBuild(uid: string, p: PlayInfo) {
  const snapshot = await get(ref(rtdb, `worldBuilds/${uid}`));
  return readWorldBuild(snapshot.val(), p);
}

/** Only an active, advertised, joinable world has a metadata snapshot.
 * This is not a file upload: exact artifact IDs and hashes only.
 */
export function useWorldBuildPublisher(uid: string | null): void {
  const L = useLauncher();
  const playing = L.instances.find((i) => L.running.has(i.id));
  const gameActivity = playing ? L.activity[playing.id] : undefined;
  const share = L.settings?.shareActivity !== false && L.settings?.ownerHidden !== true;
  const status = buildStatus(playing ?? null, gameActivity ?? null, share);
  const json = JSON.stringify(status);
  const id = playing?.id;
  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    const mine = ref(rtdb, `worldBuilds/${uid}`);
    const p = JSON.parse(json) as PlayInfo;
    // Remove old data before publishing a different game's manifest.
    void remove(mine).catch(() => undefined);
    if (!id || !share || !joinTarget(p)) return;
    let manifest: string | null = null;
    const publish = () => {
      if (!cancelled && manifest) void set(mine, manifest).catch(() => undefined);
    };
    void window.timor.instance
      .describeShare(id)
      .then((m) => {
        if (cancelled) return;
        manifest = encodeWorldBuild(m, p);
        publish();
      })
      .catch(() => undefined);
    const off = onValue(ref(rtdb, '.info/connected'), (snapshot) => {
      if (!snapshot.val() || cancelled) return;
      void onDisconnect(mine)
        .remove()
        .then(publish)
        .catch(() => undefined);
    });
    return () => {
      cancelled = true;
      off();
      void remove(mine).catch(() => undefined);
    };
  }, [uid, id, share, json]);
}
