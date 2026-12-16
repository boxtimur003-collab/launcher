import { avatarSrc, defaultAvatar } from '../social/avatars';
import { useProfile } from '../social/profiles';

/** Круглый аватар человека. Пока профиль не загрузился или аватар не выбран, берётся «свой по умолчанию». */
export function Avatar(props: {
  uid: string | null | undefined;
  name: string;
  size?: number;
  speaking?: boolean;
  /** Зелёная точка «в сети» или серая «не в сети»; без значения точки нет. */
  online?: boolean;
  className?: string;
}): JSX.Element {
  const size = props.size ?? 40;
  const p = useProfile(props.uid);
  const src = avatarSrc(p.avatar) || avatarSrc(defaultAvatar(props.uid ?? props.name));
  return (
    <span
      className={`av${props.speaking ? ' speaking' : ''}${props.className ? ` ${props.className}` : ''}`}
      style={{ width: size, height: size }}
    >
      <img src={src} alt="" draggable={false} />
      {props.online !== undefined && (
        <i
          className={`av-dot${props.online ? ' on' : ''}`}
          style={{ width: size / 3.6, height: size / 3.6 }}
        />
      )}
    </span>
  );
}

/** Значок группы: скруглённый квадрат, картинка зависит от названия группы. */
export function GroupTile(props: { id: string; size?: number; icon?: string }): JSX.Element {
  const size = props.size ?? 44;
  return (
    <span className="av tile-sq" style={{ width: size, height: size }}>
      <img
        src={props.icon || avatarSrc(defaultAvatar(`group:${props.id}`))}
        alt=""
        draggable={false}
      />
    </span>
  );
}
