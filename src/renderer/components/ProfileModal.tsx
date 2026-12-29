import { useEffect, useRef, useState } from 'react';
import { Ghost, ImagePlus, RotateCcw, Smile } from 'lucide-react';
import { Modal } from './ui';
import { Avatar } from './Avatar';
import { OwnerName } from './OwnerName';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useProfile } from '../social/profiles';
import { useProfileDraft } from '../social/profileDraft';
import { socialError } from '../social/errors';
import { makeCustomAvatar } from '../social/imageUpload';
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
} from '../social/avatars';

const range = Array.from({ length: PRESET_AVATARS_PER_CATEGORY }, (_, i) => i);

/** Настройка карточки профиля: аватар из готового набора или своё фото и короткое «о себе». */
export function ProfileModal({ onClose }: { onClose: () => void }): JSX.Element {
  const { uid } = useSocial();
  return <ProfileModalContent key={uid ?? 'signed-out'} onClose={onClose}/>;
}

function ProfileModalContent({ onClose }: { onClose: () => void }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const current = useProfile(S.uid);
  const { avatar, about, patch, changed, setAvatar, setAbout } = useProfileDraft(current);
  const [chosenCategory, setCat] = useState<string | null>(null);
  const cat = chosenCategory ?? parseAvatarId(avatar)?.cat ?? AVATAR_CATEGORIES[0]!.id;
  const saving = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [busy, setBusy] = useState(false);
  const [asFriend, setAsFriend] = useState(false);
  const [picking, setPicking] = useState(false);
  const hidden = L.settings?.ownerHidden === true;
  const file = useRef<HTMLInputElement>(null);

  const preview = avatarViewSrc(avatar, S.uid ?? S.name);

  const upload = async (f: File | undefined): Promise<void> => {
    if (!f) return;
    try {
      setAvatar(await makeCustomAvatar(f));
    } catch (e) {
      L.toast('error', (e as Error).message);
    }
  };

  const save = async (): Promise<void> => {
    if (!S.uid || saving.current || !changed) return;
    saving.current = true;
    setBusy(true);
    try {
      await S.saveProfile(patch);
      if (!mounted.current) return;
      L.toast('success', 'Профиль сохранён.');
      onClose();
    } catch (e) {
      if (mounted.current) L.toast('error', socialError(e));
    } finally {
      saving.current = false;
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <Modal
      title="Профиль"
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            Отмена
          </button>
          <button className="btn primary" disabled={busy || !S.uid || !changed} onClick={() => void save()}>
            Сохранить
          </button>
        </>
      }
    >
      <div className="profile-edit">
        <div className="profile-preview">
          <span className="av" style={{ width: 96, height: 96 }}>
            <img src={preview} alt="" />
          </span>
          <div className="stack grow">
            <b className="profile-name">
              <OwnerName uid={S.uid ?? ''} name={S.name} />
            </b>
            <label className="field">
              О себе
              <input
                maxLength={MAX_ABOUT}
                placeholder="Например: строю замки и играю на выживании"
                value={about}
                onChange={(e) => setAbout(e.target.value)}
              />
            </label>
            <small className="muted">
              Ник изменить нельзя. Аватар и «о себе» видят ваши друзья и участники ваших групп.
            </small>
          </div>
        </div>

        {hidden && (
          <div className="profile-ghost">
            <div className="row">
              <Ghost size={16} />
              <span className="grow">Скрытый режим: друзья видят вас не в сети.</span>
              <button className="btn small" onClick={() => setAsFriend((v) => !v)}>
                {asFriend ? 'Скрыть предпросмотр' : 'Как видят друзья'}
              </button>
            </div>
            {asFriend && (
              <div className="profile-card">
                {preview ? (
                  <span className="av" style={{ width: 48, height: 48 }}>
                    <img src={preview} alt="" />
                  </span>
                ) : (
                  <Avatar uid={S.uid} name={S.name} size={48} online={false} />
                )}
                <span className="profile-card-text">
                  <OwnerName uid={S.uid ?? ''} name={S.name} />
                  <small className="muted">{cleanAbout(about) || 'не в сети'}</small>
                </span>
              </div>
            )}
          </div>
        )}

        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => file.current?.click()}>
            <ImagePlus size={16} /> Своё фото
          </button>
          <button className="btn" onClick={() => setPicking((v) => !v)} aria-expanded={picking}>
            <Smile size={16} /> {picking ? 'Скрыть аватары' : 'Выбрать другой аватар'}
          </button>
          <button className="btn" onClick={() => setAvatar('')} disabled={avatar === ''}>
            <RotateCcw size={16} /> По умолчанию
          </button>
          <input
            ref={file}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            hidden
            onChange={(e) => {
              void upload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        {picking && (
          <>
            <div className="avatar-tabs" role="tablist" aria-label="Категории аватаров">
              {AVATAR_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  role="tab"
                  aria-selected={cat === c.id}
                  className={cat === c.id ? 'on' : ''}
                  onClick={() => setCat(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>
            <div className="avatar-grid">
              {range.map((n) => {
                const id = avatarId(cat, n);
                const selected = presetAvatarMatches(avatar, cat, n);
                return (
                  <button
                    key={id}
                    className={selected ? 'on' : ''}
                    onClick={() => !selected && setAvatar(id)}
                    aria-label={`Аватар ${n + 1}`}
                    aria-pressed={selected}
                  >
                    <img src={avatarSrc(id)} alt="" draggable={false} />
                  </button>
                );
              })}
            </div>

          </>
        )}
      </div>
    </Modal>
  );
}
