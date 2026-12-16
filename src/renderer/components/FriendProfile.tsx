import { Modal } from './ui';
import { Avatar } from './Avatar';
import { useProfile } from '../social/profiles';
import { describePlaying, joinTarget } from '../../shared/activity';
import type { Friendship } from '../social/model';
import type { useSocial } from '../social/SocialProvider';

type Presence = ReturnType<typeof useSocial>['presence'][string];

export function FriendProfile(props: {
  friend: Friendship;
  presence: Presence | undefined;
  onClose: () => void;
  onJoin: () => void;
}): JSX.Element {
  const { friend, presence: p } = props;
  const { about } = useProfile(friend.otherUid);
  const status = !p ? 'Не в сети' : p.state === 'playing' ? describePlaying(p) : 'В сети';
  return (
    <Modal
      title="Профиль"
      onClose={props.onClose}
      footer={
        joinTarget(p) ? (
          <button className="btn primary" onClick={props.onJoin}>
            Зайти
          </button>
        ) : undefined
      }
    >
      <div className="join-head">
        <Avatar uid={friend.otherUid} name={friend.name} size={72} online={Boolean(p)} />
        <div className="grow">
          <b>{friend.name}</b>
          <p className="muted">{about}</p>
        </div>
      </div>
      <p>{status}</p>
      {p?.where === 'single' && (
        <p className="muted small">
          Это одиночный мир. Чтобы зайти, друг должен нажать Esc → «Открыть для сети».
        </p>
      )}
    </Modal>
  );
}
