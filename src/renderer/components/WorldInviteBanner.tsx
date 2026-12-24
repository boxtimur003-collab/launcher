import { Globe, X } from 'lucide-react';
import { Avatar } from './Avatar';
import type { WorldInvite } from '../../shared/invite';

/** Уведомление: друг просит открыть мир для сети или сообщает, что открыл свой. */
export function WorldInviteBanner(props: {
  invite: WorldInvite;
  /** Для «открыл»: адрес мира уже дошёл, можно заходить. */
  ready: boolean;
  onAccept: () => void;
  onDecline: () => void;
}): JSX.Element {
  const { invite: i } = props;
  const ask = i.kind === 'ask';
  return (
    <div className="incoming invite card" role="alertdialog" aria-label="Приглашение в мир">
      <span className="invite-icon">
        <Avatar uid={i.from} name={i.name} size={48} />
      </span>
      <div className="grow">
        <b>{i.name}</b>
        <br />
        <small className="muted">
          {ask ? 'предлагает открыть ваш мир для сети' : 'открыл мир для сети, можно заходить'}
        </small>
      </div>
      <button
        className="btn primary"
        disabled={!props.ready}
        title={props.ready ? undefined : 'Получаю адрес мира…'}
        onClick={props.onAccept}
      >
        <Globe size={15} /> {ask ? 'Открыть мир' : props.ready ? 'Зайти' : 'Ждём…'}
      </button>
      <button className="icon-btn danger" title="Не сейчас" onClick={props.onDecline}>
        <X size={16} />
      </button>
    </div>
  );
}
