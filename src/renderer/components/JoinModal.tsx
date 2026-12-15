/** Друг играет на сервере или открыл мир по сети: выбрать свою сборку или скачать такую же. */
import { useEffect, useState } from 'react';
import { Download, Play, TriangleAlert } from 'lucide-react';
import { Modal } from './ui';
import { Avatar } from './Avatar';
import { useLauncher } from '../store';
import { loaderIcon } from '../assets';
import { LOADER_LABEL, type Instance } from '../../shared/types';
import {
  describePlaying,
  joinTarget,
  sameLan,
  versionLabel,
  type JoinTarget,
} from '../../shared/activity';
import type { Friendship, Presence } from '../social/model';

export function matchesFriend(inst: Instance, p: Presence): 'same-pack' | 'same-version' | null {
  if (p.pack && inst.packProject === p.pack) return 'same-pack';
  if (p.mc && inst.mcVersion === p.mc && inst.loader === (p.loader ?? 'vanilla')) {
    return 'same-version';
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
  const [myIps, setMyIps] = useState<string[] | null>(null);
  const isLan = p.where === 'lan';

  useEffect(() => {
    if (!isLan) return;
    void window.timor.system
      .localIps()
      .then(setMyIps)
      .catch(() => setMyIps([]));
  }, [isLan]);

  if (!target) {
    return (
      <Modal title="Присоединиться" onClose={props.onClose}>
        <p className="muted">Сейчас присоединиться не к чему.</p>
      </Modal>
    );
  }

  const friendIp = isLan ? (p.lan ?? '').split(':')[0]! : '';
  const otherNetwork = isLan && myIps !== null && !myIps.some((ip) => sameLan(ip, friendIp));
  const matching = L.instances
    .map((i) => ({ i, kind: matchesFriend(i, p) }))
    .filter((x): x is { i: Instance; kind: 'same-pack' | 'same-version' } => x.kind !== null)
    .sort((a, b) => Number(b.kind === 'same-pack') - Number(a.kind === 'same-pack'));

  const go = (id: string, join: JoinTarget): void => {
    props.onClose();
    void L.play(id, join);
  };

  /** Скачать сборку друга: модпак с Modrinth, а если он не оттуда — пустой инстанс той же версии. */
  const download = async (join: JoinTarget): Promise<void> => {
    setBusy(true);
    props.onClose();
    try {
      let inst: Instance;
      if (p.pack) {
        L.toast('info', 'Скачиваю сборку друга. Игра запустится сама, когда всё установится.');
        inst = await window.timor.modrinth.installModpack(p.pack);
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
      await L.play(inst.id, join);
    } catch (e) {
      L.toast('error', (e as Error).message);
    }
    setBusy(false);
  };

  return (
    <Modal
      title="Присоединиться"
      onClose={props.onClose}
      footer={
        <button className="btn" onClick={props.onClose}>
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

      {isLan && (
        <p className={`join-note${otherNetwork ? ' warn' : ''}`}>
          <TriangleAlert size={15} />
          {otherNetwork
            ? `Мир открыт для сети ${p.lan}. Он виден только компьютерам в той же сети (Wi-Fi или роутер), и похоже, вы в другой. Зайти может не получиться.`
            : `Мир открыт для сети (${p.lan}). Работает, пока вы с другом в одной сети.`}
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
                  {kind === 'same-pack' ? ' · такая же сборка, как у друга' : ''}
                </small>
              </span>
              <button
                className="btn primary"
                disabled={L.running.has(i.id)}
                title={L.running.has(i.id) ? 'Эта сборка уже запущена' : undefined}
                onClick={() => go(i.id, target)}
              >
                <Play size={15} /> Играть
              </button>
            </li>
          ))}
        </ul>
      )}

      <h4 className="join-sub">Или скачать такую же, как у друга</h4>
      <button className="btn" disabled={busy || !p.mc} onClick={() => void download(target)}>
        <Download size={15} />{' '}
        {p.pack ? 'Скачать модпак с Modrinth и зайти' : `Создать сборку ${versionLabel(p)} и зайти`}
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
