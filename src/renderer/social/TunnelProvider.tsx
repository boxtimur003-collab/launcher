/** Держит туннель: раздаёт свой открытый мир друзьям и подключает к миру друга. */
import { createContext, useCallback, useContext, useEffect, useRef } from 'react';
import { useLauncher } from '../store';
import { useSocial } from './SocialProvider';
import { useTurn } from './TurnProvider';
import { buildIceServers } from './ice';
import { hostWorld, joinWorld, type Link } from './tunnel';
import type { JoinTarget } from '../../shared/activity';

type Join = (hostUid: string) => Promise<JoinTarget>;
const Ctx = createContext<Join | null>(null);

export function useJoinWorld(): Join {
  const v = useContext(Ctx);
  if (!v) throw new Error('useJoinWorld вне TunnelProvider');
  return v;
}

export function TunnelProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const T = useTurn();
  const uid = S.status === 'ready' ? S.uid : null;
  const servers = useRef(T.servers);
  servers.current = T.servers;
  const guest = useRef<Link | null>(null);

  const lanPort = L.instances
    .filter((i) => L.running.has(i.id))
    .map((i) => L.activity[i.id])
    .find((a) => a?.where === 'lan')?.lanPort;
  const friendIds = S.friends
    .filter((f) => f.state === 'friend')
    .map((f) => f.otherUid)
    .sort()
    .join(',');

  useEffect(() => {
    if (!uid || !lanPort || L.settings?.shareActivity === false) return;
    const link = hostWorld(uid, lanPort, friendIds.split(','), buildIceServers(servers.current));
    return () => link.close();
  }, [uid, lanPort, friendIds, L.settings?.shareActivity]);

  const join = useCallback<Join>(
    async (hostUid) => {
      if (!uid) throw new Error('Войдите в аккаунт.');
      guest.current?.close();
      const link = await joinWorld(hostUid, uid, buildIceServers(servers.current));
      guest.current = link;
      return { host: '127.0.0.1', port: link.port };
    },
    [uid],
  );

  return <Ctx.Provider value={join}>{children}</Ctx.Provider>;
}
