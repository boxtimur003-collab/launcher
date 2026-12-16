/** «Управление группой» в духе Telegram: профиль группы, администраторы с правами, права участников. */
import { useState } from 'react';
import { ArrowLeft, ChevronRight, Crown, Lock, Plus, ShieldCheck } from 'lucide-react';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import { useGroups } from '../social/GroupsProvider';
import { makeCustomAvatar } from '../social/imageUpload';
import { socialError } from '../social/errors';
import {
  ADMIN_PERMS,
  ADMIN_PERM_LABEL,
  MAX_ADMIN_TITLE,
  can,
  plural,
  type AdminPerm,
  type Group,
} from '../social/model';
import { Avatar, GroupTile } from './Avatar';

type Screen =
  | { name: 'home' }
  | { name: 'admins' }
  | { name: 'pick' }
  | { name: 'admin'; uid: string }
  | { name: 'perms' };

const DEFAULT_PERMS: Record<AdminPerm, boolean> = {
  info: false,
  channels: true,
  delete: true,
  kick: true,
  invite: true,
};

function useRun(): [boolean, (fn: () => Promise<unknown>) => Promise<boolean>] {
  const L = useLauncher();
  const [busy, setBusy] = useState(false);
  return [
    busy,
    async (fn) => {
      setBusy(true);
      try {
        await fn();
        return true;
      } catch (e) {
        L.toast('error', socialError(e));
        return false;
      } finally {
        setBusy(false);
      }
    },
  ];
}

function Switch(props: {
  title: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}): JSX.Element {
  return (
    <label className={`tg-switch-row${props.disabled ? ' disabled' : ''}`}>
      <span className="tg-switch-text">
        <b>{props.title}</b>
        {props.hint && <small>{props.hint}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <i className="tg-switch" aria-hidden />
    </label>
  );
}

function Head(props: { title: string; onBack: () => void; right?: JSX.Element }): JSX.Element {
  return (
    <header className="tg-head">
      <button className="icon-btn" title="Назад" onClick={props.onBack}>
        <ArrowLeft size={18} />
      </button>
      <h3 className="grow">{props.title}</h3>
      {props.right}
    </header>
  );
}

function Row(props: {
  icon: JSX.Element;
  tone: 'amber' | 'green' | 'blue' | 'red';
  title: string;
  value?: string;
  onClick: () => void;
}): JSX.Element {
  return (
    <button className="tg-row" onClick={props.onClick}>
      <span className={`tg-ico ${props.tone}`}>{props.icon}</span>
      <span className="grow tg-row-title">{props.title}</span>
      {props.value && <small className="muted">{props.value}</small>}
      <ChevronRight size={16} className="muted" />
    </button>
  );
}

function Home(props: { group: Group; go: (s: Screen) => void; onBack: () => void }): JSX.Element {
  const { group, go } = props;
  const S = useSocial();
  const G = useGroups();
  const L = useLauncher();
  const [busy, run] = useRun();
  const [name, setName] = useState(group.name);
  const canInfo = can(group, S.uid, 'info');
  const isOwner = group.owner === S.uid;
  const adminCount = group.admins.length + 1;
  const dirty = name.trim() !== group.name && name.trim().length > 0;

  return (
    <>
      <Head title="Управление группой" onBack={props.onBack} />
      <div className="tg-body">
        <div className="tg-profile">
          <GroupTile id={group.id} icon={group.icon} size={96} />
          {canInfo && (
            <div className="row">
              <label className="btn">
                Сменить значок
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file)
                      void run(async () => G.setIcon(group.id, await makeCustomAvatar(file)));
                  }}
                />
              </label>
              {group.icon && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => void run(() => G.setIcon(group.id, null))}
                >
                  Убрать
                </button>
              )}
            </div>
          )}
          <input
            className="tg-name"
            value={name}
            maxLength={32}
            disabled={!canInfo}
            aria-label="Название группы"
            onChange={(e) => setName(e.target.value)}
          />
          {canInfo ? (
            <button
              className="btn primary"
              disabled={busy || !dirty}
              onClick={() =>
                void run(async () => {
                  await G.rename(group.id, name);
                  L.toast('success', 'Название сохранено.');
                })
              }
            >
              Сохранить название
            </button>
          ) : (
            <small className="muted">Менять название могут владелец и админы с таким правом.</small>
          )}
        </div>

        <div className="tg-section">
          <Row
            icon={<ShieldCheck size={18} />}
            tone="amber"
            title="Администраторы"
            value={String(adminCount)}
            onClick={() => go({ name: 'admins' })}
          />
          {isOwner && (
            <Row
              icon={<Lock size={18} />}
              tone="green"
              title="Права участников"
              onClick={() => go({ name: 'perms' })}
            />
          )}
        </div>
        <p className="tg-hint">
          Администраторы помогают вести группу: у каждого свой набор прав, как в Telegram.
        </p>
      </div>
    </>
  );
}

function Admins(props: { group: Group; go: (s: Screen) => void; onBack: () => void }): JSX.Element {
  const { group, go } = props;
  const S = useSocial();
  const G = useGroups();
  const [busy, run] = useRun();
  const isOwner = group.owner === S.uid;
  const nameOf = (uid: string): string => group.members.find((m) => m.uid === uid)?.name ?? '?';
  const iAmAdmin = group.admins.some((a) => a.uid === S.uid);

  return (
    <>
      <Head title="Администраторы" onBack={props.onBack} />
      <div className="tg-body">
        <div className="tg-section">
          <div className="tg-person">
            <Avatar uid={group.owner} name={nameOf(group.owner)} size={42} />
            <span className="grow tg-person-text">
              <b>{nameOf(group.owner)}</b>
              <small className="muted">Владелец группы</small>
            </span>
            <Crown size={16} className="tg-crown" />
          </div>
          {group.admins.map((a) => {
            const enabled = ADMIN_PERMS.filter((p) => a.perms[p]).length;
            return (
              <button
                key={a.uid}
                className="tg-person clickable"
                disabled={!isOwner}
                onClick={() => go({ name: 'admin', uid: a.uid })}
              >
                <Avatar uid={a.uid} name={nameOf(a.uid)} size={42} />
                <span className="grow tg-person-text">
                  <b>{nameOf(a.uid)}</b>
                  <small className="muted">
                    {a.title || 'Администратор'} · {enabled} из {ADMIN_PERMS.length}
                  </small>
                </span>
                {isOwner && <ChevronRight size={16} className="muted" />}
              </button>
            );
          })}
          {group.admins.length === 0 && (
            <p className="tg-empty muted">Кроме владельца, администраторов пока нет.</p>
          )}
        </div>
        {isOwner && (
          <button className="tg-add" onClick={() => go({ name: 'pick' })}>
            <span className="tg-ico blue">
              <Plus size={18} />
            </span>
            Добавить администратора
          </button>
        )}
        {iAmAdmin && !isOwner && (
          <button
            className="g-act danger"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await G.removeAdmin(group.id, S.uid ?? '');
                props.onBack();
              })
            }
          >
            Отказаться от прав администратора
          </button>
        )}
        {!isOwner && (
          <p className="tg-hint">Назначать и снимать администраторов может только владелец.</p>
        )}
      </div>
    </>
  );
}

function Pick(props: { group: Group; go: (s: Screen) => void; onBack: () => void }): JSX.Element {
  const { group } = props;
  const candidates = group.members.filter(
    (m) => m.uid !== group.owner && !group.admins.some((a) => a.uid === m.uid),
  );
  return (
    <>
      <Head title="Новый администратор" onBack={props.onBack} />
      <div className="tg-body">
        {candidates.length === 0 ? (
          <p className="tg-empty muted">
            Некого назначать: администратором может стать только участник группы.
          </p>
        ) : (
          <div className="tg-section">
            {candidates.map((m) => (
              <button
                key={m.uid}
                className="tg-person clickable"
                onClick={() => props.go({ name: 'admin', uid: m.uid })}
              >
                <Avatar uid={m.uid} name={m.name} size={42} />
                <span className="grow tg-person-text">
                  <b>{m.name}</b>
                </span>
                <ChevronRight size={16} className="muted" />
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function AdminEdit(props: { group: Group; uid: string; onBack: () => void }): JSX.Element {
  const { group, uid } = props;
  const G = useGroups();
  const L = useLauncher();
  const [busy, run] = useRun();
  const existing = group.admins.find((a) => a.uid === uid);
  const [perms, setPerms] = useState<Record<AdminPerm, boolean>>(existing?.perms ?? DEFAULT_PERMS);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [confirm, setConfirm] = useState(false);
  const name = group.members.find((m) => m.uid === uid)?.name ?? '?';
  const none = !ADMIN_PERMS.some((p) => perms[p]);

  return (
    <>
      <Head
        title={existing ? 'Права администратора' : 'Новый администратор'}
        onBack={props.onBack}
      />
      <div className="tg-body">
        <div className="tg-profile compact">
          <Avatar uid={uid} name={name} size={72} />
          <b className="tg-name-static">{name}</b>
        </div>

        <h4 className="tg-section-title">Что может делать администратор</h4>
        <div className="tg-section">
          {ADMIN_PERMS.map((p) => (
            <Switch
              key={p}
              title={ADMIN_PERM_LABEL[p].title}
              hint={ADMIN_PERM_LABEL[p].hint}
              checked={perms[p]}
              onChange={(v) => setPerms((cur) => ({ ...cur, [p]: v }))}
            />
          ))}
        </div>

        <h4 className="tg-section-title">Должность</h4>
        <div className="tg-section">
          <input
            className="tg-field"
            placeholder="Администратор"
            maxLength={MAX_ADMIN_TITLE}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>
        <p className="tg-hint">
          Подпись рядом с именем в списке участников. До {MAX_ADMIN_TITLE} символов.
        </p>

        {none && (
          <p className="tg-hint warn">
            Все права выключены: такой администратор ничего не сможет. Включите хотя бы одно.
          </p>
        )}
        <button
          className="btn primary tg-save"
          disabled={busy || none}
          onClick={() =>
            void run(async () => {
              await G.setAdmin(group.id, uid, perms, title);
              L.toast('success', existing ? 'Права сохранены.' : `${name} теперь администратор.`);
              props.onBack();
            })
          }
        >
          {existing ? 'Сохранить' : 'Назначить администратором'}
        </button>

        {existing &&
          (confirm ? (
            <button
              className="btn danger tg-save"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await G.removeAdmin(group.id, uid);
                  L.toast('info', `${name} больше не администратор.`);
                  props.onBack();
                })
              }
            >
              Точно снять?
            </button>
          ) : (
            <button className="g-act danger" onClick={() => setConfirm(true)}>
              Снять с должности
            </button>
          ))}
      </div>
    </>
  );
}

function Perms(props: { group: Group; onBack: () => void }): JSX.Element {
  const { group } = props;
  const G = useGroups();
  const [busy, run] = useRun();
  const s = group.settings;
  return (
    <>
      <Head title="Права участников" onBack={props.onBack} />
      <div className="tg-body">
        <h4 className="tg-section-title">Что разрешено всем участникам</h4>
        <div className="tg-section">
          <Switch
            title="Писать сообщения"
            hint="Если выключить, писать смогут только владелец и администраторы"
            checked={s.membersSend}
            disabled={busy}
            onChange={(v) => void run(() => G.setSettings(group.id, { membersSend: v }))}
          />
          <Switch
            title="Приглашать друзей"
            hint="Если выключить, приглашать смогут только владелец и администраторы с таким правом"
            checked={s.membersInvite}
            disabled={busy}
            onChange={(v) => void run(() => G.setSettings(group.id, { membersInvite: v }))}
          />
        </div>
        <p className="tg-hint">
          Сейчас в группе {group.members.length}{' '}
          {plural(group.members.length, ['участник', 'участника', 'участников'])}. Изменения
          действуют сразу.
        </p>
      </div>
    </>
  );
}

export function GroupManage({ group, onBack }: { group: Group; onBack: () => void }): JSX.Element {
  const [stack, setStack] = useState<Screen[]>([{ name: 'home' }]);
  const screen = stack[stack.length - 1]!;
  const go = (s: Screen): void => setStack((st) => [...st, s]);
  const back = (): void => (stack.length > 1 ? setStack((st) => st.slice(0, -1)) : onBack());
  // после назначения возвращаемся к списку администраторов, а не к выбору участника
  const backFromAdmin = (): void =>
    setStack((st) =>
      st.some((x) => x.name === 'pick') ? st.slice(0, st.length - 2) : st.slice(0, -1),
    );

  let body: JSX.Element;
  switch (screen.name) {
    case 'admins':
      body = <Admins group={group} go={go} onBack={back} />;
      break;
    case 'pick':
      body = <Pick group={group} go={go} onBack={back} />;
      break;
    case 'admin':
      body = <AdminEdit group={group} uid={screen.uid} onBack={backFromAdmin} />;
      break;
    case 'perms':
      body = <Perms group={group} onBack={back} />;
      break;
    default:
      body = <Home group={group} go={go} onBack={back} />;
  }
  return <section className="tg-panel card">{body}</section>;
}
