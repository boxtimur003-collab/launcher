import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  OwnGuidanceSurface,
  OwnGuidanceRequestSurface,
  type GuidanceContext,
} from './OwnGuidanceSurface';
import { GuidanceClient, type GuidanceView } from '../social/helpGuidance';
import {
  connectOwnGuidance,
  ENABLE_OWN_LAUNCHER_GUIDANCE,
  stopOwnGuidanceBeforeAuthChange,
} from '../social/helpGuidanceBoundary';
import { useSocial } from '../social/SocialProvider';
const Ctx = createContext<GuidanceContext>(null);
export function OwnGuidanceProvider({ children }: { children: ReactNode }): JSX.Element {
  const S = useSocial(),
    [client, setClient] = useState<GuidanceClient | null>(null),
    [view, setView] = useState<GuidanceView | null>(null);
  useEffect(() => {
    if (!ENABLE_OWN_LAUNCHER_GUIDANCE || S.status !== 'ready' || !S.uid) return;
    let cancelled = false,
      off: (() => void) | null = null,
      owned: GuidanceClient | null = null;
    const uid = S.uid;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      void connectOwnGuidance(uid).then((c) => {
        if (cancelled) {
          c?.close();
          return;
        }
        if (!c) return;
        owned = c;
        setClient(c);
        off = c.subscribe(setView);
        c.start();
      });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      owned?.close();
      off?.();
      stopOwnGuidanceBeforeAuthChange();
      setClient(null);
      setView(null);
    };
  }, [S.status, S.uid]);
  return (
    <Ctx.Provider
      value={
        client && view?.identity.verified && view.identity.uid === S.uid ? { client, view } : null
      }
    >
      {children}
      <OwnGuidanceOverlay />
    </Ctx.Provider>
  );
}
export function OwnGuidanceRequestButton(props: {
  profileUid: string;
  acceptedFriend: boolean;
}): JSX.Element | null {
  const ctx = useContext(Ctx);
  return <OwnGuidanceRequestSurface ctx={ctx} {...props} />;
}
function OwnGuidanceOverlay() {
  return <OwnGuidanceSurface ctx={useContext(Ctx)} />;
}
