import { avatarViewSrc, defaultUserAvatarSrc, defaultGroupAvatarSrc, groupIconSrc } from '../social/avatars';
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
  const seed = props.uid ?? props.name;
  const fallback = defaultUserAvatarSrc(seed);
  const src = avatarViewSrc(p.avatar, seed);
  return (
    <span
      className={`av${props.speaking ? ' speaking' : ''}${props.className ? ` ${props.className}` : ''}`}
      style={{ width: size, height: size }}
    >
      <img src={src} alt="" draggable={false} onError={e => { if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }} />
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
        src={groupIconSrc(props.id, props.icon)}
        alt=""
        draggable={false}
        onError={e => { const fallback = defaultGroupAvatarSrc(props.id); if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback; }}
      />
    </span>
  );
}
