import { useRef, useState } from 'react';
import { ChevronLeft, ImagePlus, RotateCcw, Smile } from 'lucide-react';
import { useSocial } from '../renderer/social/SocialProvider';
import { useProfile } from '../renderer/social/profiles';
import { socialError } from '../renderer/social/errors';
import { makeCustomAvatar } from '../renderer/social/imageUpload';
import {
  AVATAR_CATEGORIES,
  PRESET_AVATARS_PER_CATEGORY,
  MAX_ABOUT,
  avatarId,
  avatarSrc,
  avatarViewSrc,
  cleanAbout,
  parseAvatarId,
  presetAvatarMatches,
} from '../renderer/social/avatars';

const range = Array.from({ length: PRESET_AVATARS_PER_CATEGORY }, (_, i) => i);

/** Редактирование профиля на телефоне: своё фото из галереи или готовый аватар, плюс «о себе». */
export function ProfileEdit({ onClose }: { onClose(): void }): JSX.Element {
  const S = useSocial();
  const current = useProfile(S.uid);
  const [avatar, setAvatar] = useState(current.avatar);
  const [about, setAbout] = useState(current.about);
  const [cat, setCat] = useState(() => parseAvatarId(current.avatar)?.cat ?? AVATAR_CATEGORIES[0]!.id);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const preview = avatarViewSrc(avatar, S.uid ?? S.name);
  const changed = avatar !== current.avatar || cleanAbout(about) !== current.about;

  const pick = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    try {
      setAvatar(await makeCustomAvatar(f));
      setNote('');
    } catch (e) {
      setNote((e as Error).message);
    }
  };

  const save = async (): Promise<void> => {
    setBusy(true);
    try {
      await S.saveProfile({ avatar, about });
      onClose();
    } catch (e) {
      setNote(socialError(e));
    }
    setBusy(false);
  };

  return (
    <div className="screen profile-edit" role="dialog" aria-label="Профиль">
      <header className="pe-top">
        <button className="icon" aria-label="Назад" onClick={onClose}>
          <ChevronLeft size={24} />
        </button>
        <h2>Профиль</h2>
        <button className="pe-save" disabled={busy || !changed} onClick={() => void save()}>
          Сохранить
        </button>
      </header>
      <div className="scroll">
        <div className="pe-hero">
          <span className="av" style={{ width: 112, height: 112 }}>
            <img src={preview} alt="" />
          </span>
          <b>{S.name}</b>
          <div className="pe-actions">
            <button onClick={() => file.current?.click()}>
              <ImagePlus size={18} /> Своё фото
            </button>
            <button onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
              <Smile size={18} /> {picking ? 'Скрыть аватары' : 'Выбрать другой аватар'}
            </button>
            <button onClick={() => setAvatar('')} disabled={avatar === ''}>
              <RotateCcw size={18} /> По умолчанию
            </button>
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          {note && <p className="pe-note">{note}</p>}
        </div>

        <label className="pe-about">
          О себе
          <input
            maxLength={MAX_ABOUT}
            placeholder="Например: строю замки и играю на выживании"
            value={about}
            onChange={(e) => setAbout(e.target.value)}
          />
        </label>

        {picking && (<>
          <h3 className="pe-h">Готовые аватары</h3>
          <div className="chips" role="tablist" aria-label="Категории аватаров">
            {AVATAR_CATEGORIES.map((c) => (
              <button key={c.id} role="tab" aria-selected={cat === c.id} className={cat === c.id ? 'on' : ''} onClick={() => setCat(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
          <div className="pe-grid">
            {range.map((n) => {
              const id = avatarId(cat, n);
                const selected = presetAvatarMatches(avatar, cat, n);
              return (
                <button key={id} className={selected ? 'on' : ''} aria-label={`Аватар ${n + 1}`} aria-pressed={selected} onClick={() => !selected && setAvatar(id)}>
                  <img src={avatarSrc(id)} alt="" draggable={false} />
                </button>
              );
            })}
          </div>
        </>)}
        <small className="sect-hint">Ник изменить нельзя. Фото и «о себе» видят друзья и участники ваших групп.</small>
      </div>
    </div>
  );
}
