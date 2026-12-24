/**
 * Настройки → «Имя в чатах»: цвет и анимация ника для любого игрока. Не зависит от почты создателя
 * и от его правил: каждый пишет только свой узел `nickStyles/<uid>`.
 */
import { useState } from 'react';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useOwner } from '../social/OwnerProvider';
import { NICK_ANIMS, NICK_ANIM_LABEL, type NickAnim } from '../../shared/owner';

export function NickStyleSection(): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const O = useOwner();
  const cur = O.styleOf(S.uid ?? '');
  const [color, setColor] = useState(cur?.color ?? '#ffc94d');
  const [anim, setAnim] = useState<NickAnim>(cur?.anim ?? 'none');
  const [busy, setBusy] = useState(false);

  const apply = async (style: { color: string; anim: NickAnim } | null): Promise<void> => {
    setBusy(true);
    const r = await O.setMyStyle(style);
    setBusy(false);
    if (!S.uid) {
      L.toast('info', 'Стиль имени изменён у вас. Войдите в аккаунт, чтобы его видели друзья.');
    } else if (r === 'saved') {
      L.toast('success', style ? 'Стиль имени обновлён: его увидят друзья.' : 'Стиль имени сброшен.');
    } else {
      L.toast(
        'info',
        'Стиль имени изменён у вас. Друзья увидят его, когда в Firebase будут опубликованы правила (файл firebase/database.rules.json).',
      );
    }
  };

  const preview: React.CSSProperties = { color, ['--nick' as string]: color };
  return (
    <div className="stack">
      <p className="muted small">
        Цвет и анимация имени аккаунта в чатах лаунчера. Игровой ник Minecraft не меняется.
      </p>
      <div className="chat-name-style-controls">
        <input
          type="color"
          value={color}
          aria-label="Цвет имени в чатах"
          onChange={(e) => setColor(e.target.value)}
        />
        <select aria-label="Анимация имени в чатах" value={anim} onChange={(e) => setAnim(e.target.value as NickAnim)}>
          {NICK_ANIMS.map((a) => (
            <option key={a} value={a}>
              {NICK_ANIM_LABEL[a]}
            </option>
          ))}
        </select>
        <div className="chat-name-style-preview"><small className="muted">Предпросмотр</small>
        <b className={anim !== 'none' ? `owner-nick anim-${anim}` : undefined} style={preview}>{S.name || 'Имя в чатах'}</b></div>
      </div>
      <div className="row wrap">
        <button className="btn primary" disabled={busy} onClick={() => void apply({ color, anim })}>
          Применить
        </button>
        <button className="btn" disabled={busy || !cur} onClick={() => void apply(null)}>
          Сбросить
        </button>
      </div>
    </div>
  );
}
