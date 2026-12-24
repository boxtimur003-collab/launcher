/** Друг играет на сервере или открыл мир по сети: выбрать свою сборку или скачать такую же. */
import { useEffect, useRef, useState } from 'react';
import { Copy, Download, Play, TriangleAlert } from 'lucide-react';
import { Modal } from './ui';
import { get, ref } from 'firebase/database';
import { rtdb } from '../social/firebase';
import { friendWorldBuild } from '../social/worldBuilds';
import { sameWorldBuild, worldKey } from '../../shared/worldBuild';
import type { BuildManifest } from '../../shared/buildManifest';
import { Avatar } from './Avatar';
import { useLauncher } from '../store';
import { loaderIcon } from '../assets';
import { useJoinWorld } from '../social/TunnelProvider';
import { LOADER_LABEL, type Instance } from '../../shared/types';
import { describePlaying, joinTarget, versionLabel, type JoinTarget } from '../../shared/activity';
import type { Friendship, Presence } from '../social/model';

export function matchesFriend(inst: Instance, p: Presence): 'same-pack' | 'same-version' | null {
  if (
    p.mc &&
    inst.mcVersion === p.mc &&
    inst.loader === (p.loader ?? 'vanilla') &&
    (p.lv === undefined || inst.loaderVersion === p.lv)
  ) {
    return p.pack && inst.packProject === p.pack ? 'same-pack' : 'same-version';
  }
  return null;
}

export function JoinModal(props: {
  friend: Friendship;
  presence: Presence;
  onClose: () => void;
}): JSX.Element {
  const L = useLauncher();
  const { friend, presence: p } = props;
  const target = joinTarget(p);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('Проверяю сборку друга…');
  const [manifest, setManifest] = useState<BuildManifest | null>(null);
  const action = useRef(false);
  const details = useRef({ L, p, friend, onClose: props.onClose });
  details.current = { L, p, friend, onClose: props.onClose };
  /** Адрес туннеля для ручного ввода в игре (только для мира по сети). */
  const [addr, setAddr] = useState('');
  const isLan = p.where === 'lan';
  const joinWorld = useJoinWorld();

  /** Automatically join from the original click when the exact snapshot is available. */
  const key = worldKey(p);
  useEffect(() => {
    let active = true;
    if (!target || !p.mc) {
      setPhase('');
      return;
    }
    const start = async () => {
      try {
        let m: BuildManifest | null = null;
        for (let i = 0; i < 6 && active && !m; i++) {
          m = await friendWorldBuild(friend.otherUid, p);
          if (!m) await new Promise((resolve) => window.setTimeout(resolve, 750));
        }
        if (!active || action.current) return;
        setManifest(m);
        if (!m || m.unavailable.length) {
          setPhase('');
          return;
        }
        action.current = true;
        setBusy(true);
        const { L } = details.current;
        let instance: Instance | undefined;
        for (const candidate of L.instances) {
          if (!matchesFriend(candidate, p) || L.running.has(candidate.id)) continue;
          try {
            const local = await window.timor.instance.describeShare(candidate.id);
            if (sameWorldBuild(m, local)) {
              instance = candidate;
              break;
            }
          } catch {
            /* a candidate could have been removed */
          }
        }
        if (!instance) {
          setPhase('Скачиваю точные версии модов и ресурсов друга…');
          instance = await window.timor.instance.importShare(m);
          await L.refresh();
        }
        const current = (
          await get(ref(rtdb, `status/${friend.otherUid}`))
        ).val() as Presence | null;
        if (!current || worldKey(current) !== key || !joinTarget(current)) {
          throw new Error(
            'Друг сменил мир или закрыл его. Сборка сохранена, нажмите «Присоединиться» снова.',
          );
        }
        setPhase('Соединяюсь с миром друга…');
        await window.timor.instances.launch(
          instance.id,
          isLan ? await joinWorld(friend.otherUid) : joinTarget(current)!,
        );
        L.toast('success', 'Minecraft запускается, вход в мир настроен.');
        details.current.onClose();
      } catch (e) {
        if (active) {
          details.current.L.toast('error', (e as Error).message);
          setPhase('');
        }
      } finally {
        action.current = false;
        if (active) setBusy(false);
      }
    };
    void start();
    return () => {
      active = false;
    };
    // Only the exact world/session key changes an in-flight lookup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [friend.otherUid, key]);

  if (!target) {
    return (
      <Modal title="Присоединиться" onClose={props.onClose}>
        <p className="muted">Сейчас присоединиться не к чему.</p>
      </Modal>
    );
  }

  const matching = L.instances
    .map((i) => ({ i, kind: matchesFriend(i, p) }))
    .filter((x): x is { i: Instance; kind: 'same-pack' | 'same-version' } => x.kind !== null)
    .sort((a, b) => Number(b.kind === 'same-pack') - Number(a.kind === 'same-pack'));

  /** Мир друга открывается через туннель: игра подключается к локальному порту. */
  const enter = async (id: string, join: JoinTarget): Promise<void> => {
    if (isLan) L.toast('info', 'Соединяюсь с миром друга…');
    const current = (await get(ref(rtdb, `status/${friend.otherUid}`))).val() as Presence | null;
    if (!current || worldKey(current) !== key || !joinTarget(current))
      throw new Error('Друг сменил или закрыл мир.');
    await window.timor.instances.launch(id, isLan ? await joinWorld(friend.otherUid) : join);
  };

  const go = (id: string, join: JoinTarget): void => {
    action.current = true;
    props.onClose();
    void enter(id, join).catch((e) => L.toast('error', (e as Error).message));
  };

  /** Открывает туннель и показывает адрес: зайти можно любой своей сборкой через «Прямое подключение». */
  const getAddress = async (): Promise<void> => {
    setBusy(true);
    try {
      const t = await joinWorld(friend.otherUid);
      setAddr(`${t.host}:${t.port}`);
    } catch (e) {
      L.toast('error', (e as Error).message);
    }
    setBusy(false);
  };

  const copy = (): void => {
    void navigator.clipboard
      .writeText(addr)
      .then(() => L.toast('success', 'Адрес скопирован.'))
      .catch(() =>
        L.toast('error', 'Не удалось скопировать. Выделите адрес и скопируйте вручную.'),
      );
  };

  /** Скачать сборку друга: модпак с Modrinth, а если он не оттуда — пустой инстанс той же версии. */
  const download = async (join: JoinTarget): Promise<void> => {
    action.current = true;
    setBusy(true);
    props.onClose();
    try {
      let inst: Instance;
      if (manifest && !manifest.unavailable.length) {
        inst = await window.timor.instance.importShare(manifest);
      } else if (p.pack) {
        L.toast('info', 'Скачиваю сборку друга. Игра запустится сама, когда всё установится.');
        inst = await window.timor.modrinth.installModpack(p.pack);
        if (!matchesFriend(inst, p)) {
          await L.refresh();
          throw new Error(
            'Последняя версия модпака отличается от игры друга. Сборка сохранена, автоматический вход отменён.',
          );
        }
      } else {
        if (!p.mc) throw new Error('Друг не показывает версию игры, скачать такую же нельзя.');
        const loader = p.loader ?? 'vanilla';
        let loaderVersion: string | null = null;
        if (loader !== 'vanilla') {
          loaderVersion = p.lv ?? (await window.timor.versions.loader(loader, p.mc))[0] ?? null;
          if (!loaderVersion)
            throw new Error(`Не нашёл версию ${LOADER_LABEL[loader]} для ${p.mc}.`);
        }
        L.toast('info', `Создаю сборку ${versionLabel(p)}. Игра запустится сама.`);
        inst = await window.timor.instances.create({
          name: `${friend.name}: ${versionLabel(p)}`,
          mcVersion: p.mc,
          loader,
          loaderVersion,
        });
      }
      await L.refresh();
      await enter(inst.id, join);
    } catch (e) {
      L.toast('error', (e as Error).message);
    }
    setBusy(false);
  };

  return (
    <Modal
      title="Присоединиться"
      onClose={busy ? () => undefined : props.onClose}
      footer={
        <button className="btn" disabled={busy} onClick={props.onClose}>
          Отмена
        </button>
      }
    >
      <div className="join-head">
        <Avatar uid={friend.otherUid} name={friend.name} size={48} online />
        <div className="grow">
          <b>{friend.name}</b>
          <br />
          <small className="muted">{describePlaying(p)}</small>
        </div>
      </div>

      {phase && (
        <p className="join-note" aria-live="polite">
          {phase}
        </p>
      )}
      {manifest && manifest.unavailable.length > 0 && (
        <p className="join-note">
          <TriangleAlert size={15} /> {manifest.unavailable.length} файлов друга недоступно по
          проверенным источникам. Точную копию автоматически не соберу. Выберите свою сборку.
        </p>
      )}
      {!manifest && !phase && (
        <p className="muted small">
          Точный список модов не доступен. Совпадение версии Minecraft не гарантирует совпадение
          модов.
        </p>
      )}
      {isLan && (
        <p className="join-note">
          <TriangleAlert size={15} />
          Подключение идёт через защищённый ретранслятор лаунчера, одна сеть не нужна. Друг не
          должен закрывать свой лаунчер.
        </p>
      )}

      {isLan && p.loader === 'vanilla' && (
        <p className="join-note">
          <TriangleAlert size={15} />
          Друг играет на чистой Vanilla: его мир может не пускать игроков без лицензии. Если вход не
          получится, пусть откроет мир из сборки Fabric, Forge, Quilt или NeoForge.
        </p>
      )}
      {L.settings?.nickname.toLowerCase() === 'player' && (
        <p className="join-note">
          <TriangleAlert size={15} />У вас стандартный ник «Player»: у друга может быть такой же, и
          игра не пустит двоих с одним ником. Смените ник в меню вверху. Скин тоже привязан к нику.
        </p>
      )}

      <h4 className="join-sub">Выберите свою сборку</h4>
      {matching.length === 0 ? (
        <p className="muted small">
          Подходящей сборки ({versionLabel(p)}) у вас нет. Её можно скачать ниже.
        </p>
      ) : (
        <ul className="join-list">
          {matching.map(({ i, kind }) => (
            <li key={i.id}>
              <img src={i.icon ?? loaderIcon[i.loader]} alt="" width={34} height={34} />
              <span className="grow">
                <b>{i.name}</b>
                <small className="muted">
                  {LOADER_LABEL[i.loader]} {i.mcVersion}
                  {kind === 'same-pack' ? ' · проект совпадает, моды могут отличаться' : ''}
                </small>
              </span>
              <button
                className="btn primary"
                disabled={busy || L.running.has(i.id)}
                title={L.running.has(i.id) ? 'Эта сборка уже запущена' : undefined}
                onClick={() => go(i.id, target)}
              >
                <Play size={15} /> Играть
              </button>
            </li>
          ))}
        </ul>
      )}

      {isLan && (
        <>
          <h4 className="join-sub">Или зайти вручную по адресу</h4>
          {addr ? (
            <>
              <div className="row">
                <input value={addr} readOnly onFocus={(e) => e.target.select()} />
                <button className="btn" onClick={copy}>
                  <Copy size={15} /> Копировать
                </button>
              </div>
              <p className="muted small">
                В игре: Сетевая игра → Прямое подключение → вставьте адрес. Адрес работает, пока
                открыт лаунчер, и пока вы не закроете игру. Если игру не запустить, он закроется
                через 15 минут.
              </p>
            </>
          ) : (
            <button className="btn" disabled={busy} onClick={() => void getAddress()}>
              <Copy size={15} /> Получить адрес для подключения
            </button>
          )}
        </>
      )}

      <h4 className="join-sub">Или скачать такую же, как у друга</h4>
      <button className="btn" disabled={busy || !p.mc} onClick={() => void download(target)}>
        <Download size={15} />{' '}
        {manifest && !manifest.unavailable.length
          ? 'Скачать точную сборку и зайти'
          : p.pack
            ? 'Скачать текущий модпак с Modrinth'
            : `Создать чистую сборку ${versionLabel(p)} и зайти`}
      </button>
      {!p.pack && (
        <p className="muted small">
          Сборка друга поставлена не с Modrinth, поэтому создам чистую сборку той же версии и
          загрузчика. Если на сервере нужны моды, поставьте их сами.
        </p>
      )}
    </Modal>
  );
}
