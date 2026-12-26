import { OwnGuidanceRequestButton } from './OwnGuidance';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Clock3, Earth, Gamepad2, Globe, Mountain, Users, X } from 'lucide-react';
import { Avatar } from './Avatar';
import { OwnerName } from './OwnerName';
import { useLauncher } from '../store';
import { activityLabel, activityOnline, useActivityClock } from '../social/activityClock';
import { useSocial } from '../social/SocialProvider';
import { useProfile } from '../social/profiles';
import { useWorldInvites } from '../social/TunnelProvider';
import { assets, loaderIcon } from '../assets';
import { joinTarget, publicServer } from '../../shared/activity';
import { LOADER_LABEL } from '../../shared/types';
import { elapsedSessionSeconds, formatSessionTime } from '../../shared/presenceTiming';
import { presenceNow } from '../social/presenceClock';
import { canAskToOpen } from '../../shared/invite';
import type { Friendship, Presence } from '../social/model';

function whereLine(p: Presence): string {
  switch (p.where) {
    case 'single': return p.world ? `Одиночный мир «${p.world}»` : 'Одиночный мир';
    case 'server': return p.server && publicServer(p.server) ? `Сервер · ${p.server}` : 'Сервер · адрес скрыт';
    case 'lan': return `Мир открыт для сети${p.world ? ` («${p.world}»)` : ''}`;
    case 'menu': return 'Главное меню Minecraft';
    case 'servers': return 'Выбирает сервер';
    default: return 'Подробности скрыты';
  }
}

/** Only this mounted, visible component ticks once a second. No network writes. */
export function SessionClock({ startedAt, where }: { startedAt: number; where?: Presence['where'] }): JSX.Element | null {
  const [now, setNow] = useState(presenceNow);
  useEffect(() => {
    let timer = 0;
    const update = (): void => {
      window.clearInterval(timer);
      if (document.hidden) return;
      setNow(presenceNow());
      timer = window.setInterval(() => setNow(presenceNow()), 1000);
    };
    update();
    document.addEventListener('visibilitychange', update);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', update); };
  }, [startedAt]);
  const elapsed = elapsedSessionSeconds(startedAt, now);
  if (elapsed === null) return null;
  const label = where === 'server' ? 'На сервере' : where === 'single' || where === 'lan' ? 'В этом мире' : where === 'servers' ? 'В списке серверов' : 'В меню игры';
  return <div className="friend-session-clock"><Clock3 size={15}/><span>{label}</span><b>{formatSessionTime(elapsed)}</b></div>;
}

export function FriendProfile({ friend, presence, anchor, onClose, onJoin }: {
  friend: Friendship;
  presence: Presence | undefined;
  anchor?: RefObject<HTMLButtonElement>;
  onClose(): void;
  onJoin(): void;
}): JSX.Element | null {
  const L = useLauncher();
  const { about } = useProfile(friend.state === 'friend' ? friend.otherUid : null);
  const { askToOpen, asked, desktopEligible, grantFor } = useWorldInvites();
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const p = friend.state === 'friend' ? presence : undefined;
  const S=useSocial(),activeClock=useActivityClock(),activeAt=S.lastActive[friend.otherUid];
  const playing = p?.state === 'playing';
  const target = p?.where==='lan' && !grantFor(friend.otherUid) ? null : joinTarget(p);
  const sent = asked.has(friend.otherUid);
  useLayoutEffect(() => {
    if (friend.state !== 'friend') { closeRef.current(); return; }
    const position = (): void => {
      const node = panel.current; if (!node) return;
      const rect = anchor?.current?.getBoundingClientRect();
      const width = Math.min(370, window.innerWidth - 24);
      node.style.width = `${width}px`;
      const height = Math.min(node.offsetHeight, window.innerHeight - 24);
      const left = rect ? Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)) : Math.max(12, (window.innerWidth - width) / 2);
      const below = rect ? rect.bottom + 9 : (window.innerHeight - height) / 2;
      const above = rect ? rect.top - height - 9 : below;
      node.style.left = `${left}px`;
      node.style.top = `${Math.max(12, Math.min(below + height > window.innerHeight - 12 && above >= 12 ? above : below, window.innerHeight - height - 12))}px`;
    };
    position();
    const observer = new ResizeObserver(position);
    if (panel.current) observer.observe(panel.current);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);
    return () => { observer.disconnect(); window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true); };
  }, [anchor, friend.state]);
  useEffect(() => {
    const outside = (e: PointerEvent): void => {
      const node = e.target as Node;
      if (!panel.current?.contains(node) && !anchor?.current?.contains(node)) closeRef.current();
    };
    const escape = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopPropagation();
      closeRef.current(); anchor?.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', escape, true);
    closeButton.current?.focus({ preventScroll: true });
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', escape, true); };
  }, [anchor]);

  if (friend.state !== 'friend') return null;
  const ask = (): void => {
    setBusy(true);
    askToOpen(friend)
      .then(() => L.toast('success', `${friend.name} получил предложение открыть мир.`))
      .catch(e => L.toast('error', (e as Error).message))
      .finally(() => setBusy(false));
  };
  return createPortal(
    <div className="friend-profile-popover" role="dialog" aria-label={`Профиль ${friend.name}`} ref={panel}>
      <OwnGuidanceRequestButton profileUid={friend.otherUid} acceptedFriend={friend.state==='friend'}/>
      <div className="friend-profile-top">
        <Avatar uid={friend.otherUid} name={friend.name} size={66} online={activityOnline(activeAt,activeClock,Boolean(p),S.diagnosticsEnabled)}/>
        <div className="friend-profile-name">
          <OwnerName uid={friend.otherUid} name={friend.name}/>
          <small className={activityOnline(activeAt,activeClock,Boolean(p),S.diagnosticsEnabled) ? 'friend-profile-online' : 'muted'}>{playing ? 'Играет в Minecraft' : activityLabel(activeAt,activeClock,Boolean(p),S.diagnosticsEnabled)}</small>
        </div>
        <button ref={closeButton} className="icon-btn friend-profile-close" aria-label="Закрыть профиль" onClick={()=>{onClose();anchor?.current?.focus()}}><X size={18}/></button>
      </div>
      {about && <p className="friend-profile-about"><small>О себе</small><span>{about}</span></p>}
      {p && playing && <section className="friend-profile-game" aria-label="Текущая игра">
        <div className="friend-profile-game-head">
          <span className="friend-profile-game-icon">{p.loader ? <img src={loaderIcon[p.loader] ?? assets.iconPlay} alt=""/> : <Gamepad2 size={26}/>}</span>
          <div className="grow">
            <b>{p.game && p.mc ? p.game : 'Minecraft'}</b>
            <small>{p.mc ? `Minecraft ${p.mc}${p.loader && p.loader !== 'vanilla' ? ` · ${LOADER_LABEL[p.loader]}${p.lv ? ` ${p.lv}` : ''}` : ''}` : 'Подробности скрыты'}</small>
          </div>
        </div>
        {p.where && <div className="friend-profile-where">{(p.where==='server'||p.where==='servers')?<Earth size={16}/>:p.where==='menu'?<Gamepad2 size={16}/>:<Mountain size={16}/>}<span>{whereLine(p)}</span></div>}
        {p.sessionStartedAt !== undefined && p.where && <SessionClock key={p.sessionStartedAt} startedAt={p.sessionStartedAt} where={p.where}/>}
        {p.where === 'single' && <p className="muted small">Мир не открыт для сети. Можно предложить другу открыть его.</p>}
        {p.where === 'server' && target && <p className="muted small">Можно зайти своей сборкой или скачать такую же.</p>}
      </section>}
      {((canAskToOpen(p) && desktopEligible.has(friend.otherUid)) || target) && <div className="friend-profile-actions">
        {canAskToOpen(p) && desktopEligible.has(friend.otherUid) && <button className="btn" disabled={busy||sent} onClick={ask}><Globe size={16}/> {sent?'Предложение отправлено':'Предложить открыть мир'}</button>}
        {target && <button className="btn primary" onClick={onJoin}><Users size={16}/> {p?.where==='lan'?'Зайти в мир':'Зайти на сервер'}</button>}
      </div>}
    </div>, document.body);
}
