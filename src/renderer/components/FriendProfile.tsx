import { useState } from 'react';
import { Globe, Users } from 'lucide-react';
import { Modal } from './ui';
import { Avatar } from './Avatar';
import { OwnerName } from './OwnerName';
import { useLauncher } from '../store';
import { useProfile } from '../social/profiles';
import { useWorldInvites } from '../social/TunnelProvider';
import { loaderIcon } from '../assets';
import { joinTarget, versionLabel } from '../../shared/activity';
import { canAskToOpen } from '../../shared/invite';
import type { Friendship } from '../social/model';
import type { useSocial } from '../social/SocialProvider';

type Presence = ReturnType<typeof useSocial>['presence'][string];

/** Где друг сейчас: одной строкой для карточки профиля. */
function whereLine(p: NonNullable<Presence>): string {
  switch (p.where) {
    case 'single':
      return p.world ? `Одиночный мир «${p.world}»` : 'Одиночный мир';
    case 'server':
      return p.server ?? 'Адрес сервера скрыт';
    case 'lan':
      return `Мир открыт для сети${p.world ? ` («${p.world}»)` : ''}`;
    case 'menu':
      return 'В главном меню игры';
    default:
      return 'Подробности скрыты';
  }
}

export function FriendProfile(props: {
  friend: Friendship;
  presence: Presence | undefined;
  onClose: () => void;
  onJoin: () => void;
}): JSX.Element {
  const L = useLauncher();
  const { friend, presence: p } = props;
  const { about } = useProfile(friend.otherUid);
  const { askToOpen, asked, desktopEligible, grantFor } = useWorldInvites();
  const [busy, setBusy] = useState(false);
  const playing = p?.state === 'playing';
  const target = p?.where==='lan' && !grantFor(friend.otherUid) ? null : joinTarget(p);
  const sent = asked.has(friend.otherUid);

  const ask = (): void => {
    setBusy(true);
    askToOpen(friend)
      .then(() => L.toast('success', `${friend.name} получил предложение открыть мир.`))
      .catch((e) => L.toast('error', (e as Error).message))
      .finally(() => setBusy(false));
  };

  return (
    <Modal
      title="Профиль"
      onClose={props.onClose}
      footer={
        <>
          {canAskToOpen(p) && desktopEligible.has(friend.otherUid) && (
            <button className="btn" disabled={busy || sent} onClick={ask}>
              <Globe size={15} /> {sent ? 'Предложение отправлено' : 'Предложить открыть мир'}
            </button>
          )}
          {target && (
            <button className="btn primary" onClick={props.onJoin}>
              <Users size={15} /> {p?.where === 'lan' ? 'Зайти в мир' : 'Зайти на сервер'}
            </button>
          )}
        </>
      }
    >
      <div className="join-head">
        <Avatar uid={friend.otherUid} name={friend.name} size={72} online={Boolean(p)} />
        <div className="grow">
          <OwnerName uid={friend.otherUid} name={friend.name} />
          <p className="muted">{about}</p>
        </div>
      </div>

      {!p && <p className="muted">Не в сети</p>}
      {p && !playing && <p>В сети</p>}
      {p && playing && (
        <ul className="join-list">
          <li>
            {p.loader && <img src={loaderIcon[p.loader]} alt="" width={34} height={34} />}
            <span className="grow">
              <b>{p.mc ? versionLabel(p) : (p.game ?? 'Minecraft')}</b>
              <small className="muted">{whereLine(p)}</small>
            </span>
          </li>
        </ul>
      )}

      {p?.where === 'single' && (
        <p className="muted small">
          Мир не открыт. Предложите другу открыть его для сети: у него появится уведомление, а когда
          он откроет мир, вы получите сообщение и сможете зайти.
        </p>
      )}
      {p?.where === 'server' && (
        <p className="muted small">
          Друг на сервере. Можно зайти туда своей сборкой или скачать такую же, как у него.
        </p>
      )}
    </Modal>
  );
}
