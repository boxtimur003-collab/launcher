/**
 * Настройки → «Мой ник»: цвет и анимация ника для любого игрока. Не зависит от почты создателя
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
      L.toast('info', 'Ник изменён у вас. Войдите в аккаунт, чтобы его видели друзья.');
    } else if (r === 'saved') {
      L.toast('success', style ? 'Ник обновлён: его увидят все.' : 'Стиль ника сброшен.');
    } else {
      L.toast(
        'info',
        'Ник изменён у вас. Друзья увидят его, когда в Firebase будут опубликованы правила (файл firebase/database.rules.json).',
      );
    }
  };

  const preview: React.CSSProperties = { color, ['--nick' as string]: color };
  return (
    <div className="stack">
      <p className="muted small">
        Цвет и анимацию вашего ника видят все, у кого открыт лаунчер. Работает у каждого игрока.
      </p>
      <div className="row wrap">
        <input
          type="color"
          value={color}
          aria-label="Цвет ника"
          onChange={(e) => setColor(e.target.value)}
        />
        <select value={anim} onChange={(e) => setAnim(e.target.value as NickAnim)}>
          {NICK_ANIMS.map((a) => (
            <option key={a} value={a}>
              {NICK_ANIM_LABEL[a]}
            </option>
          ))}
        </select>
        <b className={anim !== 'none' ? `owner-nick anim-${anim}` : undefined} style={preview}>
          {L.settings?.nickname ?? 'Ник'}
        </b>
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
