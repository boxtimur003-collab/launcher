import { useEffect, useState } from 'react';
import { Download, Send } from 'lucide-react';
import { Modal } from './ui';
import { BuildCard } from './BuildCard';
import { useLauncher } from '../store';
import { useSocial } from '../social/SocialProvider';
import type { BuildManifest } from '../../shared/buildManifest';
import {usePeerBuild} from '../social/PeerBuildProvider';
import {localKey,type LocalBuildPreview} from '../../shared/localBuildTransfer';
import type { Instance } from '../../shared/types';

export function BuildShareDialog({ inst, close, recipientId }: { inst?: Instance; close(): void; recipientId?: string }): JSX.Element {
  const L = useLauncher();
  const S = useSocial();
  const peer=usePeerBuild();
  const [preview,setPreview]=useState<LocalBuildPreview|null>(null);
  const [approved,setApproved]=useState<string[]>([]);
  const [manifest, setManifest] = useState<BuildManifest | null>(null);
  const [friendId, setFriendId] = useState(recipientId ?? '');
  const [picked,setPicked]=useState(inst?.id??L.selected?.id??L.instances[0]?.id??'');
  const selected=L.instances.find(i=>i.id===picked);
  const [includeOptions, setIncludeOptions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const friends = S.friends.filter(f => f.state === 'friend');
  useEffect(()=>{setPreview(null);setApproved([]);},[picked,friendId,includeOptions]);
  const peerFriend=friends.find(f=>f.id===friendId);
  const run = async (fn: () => Promise<void>): Promise<void> => {
    setBusy(true); setError('');
    try { await fn(); } catch(e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  return <Modal title="Поделиться сборкой" onClose={() => { if (!busy) close(); }}>
    {!inst&&<label className="field">Сборка<select value={picked} disabled={busy} onChange={e=>{setPicked(e.target.value);setManifest(null)}}><option value="">Выберите сборку</option>{L.instances.map(i=><option key={i.id} value={i.id}>{i.name} · {i.mcVersion}</option>)}</select></label>}
    {!selected?<p className="muted">Сначала создайте сборку.</p>:<>
    <p>{selected.name} · Minecraft {selected.mcVersion}</p>
    <section>
      <h3>Сохранить файл</h3>
      <p className="muted small">Локальный .mrpack для ручного импорта, в том числе файлы вне Modrinth. Без миров, серверов и частных конфигов.</p>
      <button className="btn" disabled={busy} onClick={() => void run(async () => {
        if (await window.timor.instance.share(selected.id)) L.toast('success', 'Файл сборки готов.');
      })}><Download size={16}/> Скачать .mrpack</button>
    </section>
    <section>
      <h3>Отправить другу в чат</h3>
      <p className="muted small">Только перечень точных версий и контрольных сумм. Файлы друг скачает с Modrinth; миры, пароли и серверы не отправляются.</p>
      {!manifest ? <button className="btn" disabled={busy || friends.length === 0} onClick={() => void run(async () => {
        setManifest(await window.timor.instance.describeShare(selected.id));
      })}>{busy ? 'Проверяем файлы…' : 'Подготовить карточку'}</button>
      : <>
        <BuildCard build={manifest} />
        {manifest.unavailable.length > 0 && <p className="muted small">Карточку можно посмотреть, но точный импорт невозможен. Для этих файлов отправьте .mrpack вручную.</p>}
        <label className="field">Друг<select value={friendId} onChange={e => setFriendId(e.target.value)}>
          <option value="">Выберите друга</option>
          {friends.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select></label>
        <label className="row"><input type="checkbox" checked={includeOptions} onChange={e => setIncludeOptions(e.target.checked)} /> Добавить клавиши, графику и громкость</label>
        <button className="btn primary" disabled={busy || !friendId} onClick={() => void run(async () => {
          const friend = friends.find(f => f.id === friendId);
          if (!friend) throw new Error('Друг недоступен.');
          await S.sendBuild(friend, { ...manifest, options: includeOptions ? manifest.options : {} });
          L.toast('success', 'Карточка сборки отправлена.');
          L.openDetails(null); S.setActiveChat(friend.id); L.setPage('friends'); close();
        })}><Send size={15} /> Отправить</button>
        {manifest.unavailable.length>0&&peer.enabled&&peerFriend&&peer.available(peerFriend.otherUid)&&<section className="peer-build-section">
          <h3>Приватная передача недостающих файлов</h3>
          <p className="muted small">Только недостающие архивы. Через HostVDS TURN с подтверждением обоих участников, без хранения на сервере. Остальные файлы друг скачает с Modrinth.</p>
          {!preview?<button className="btn" disabled={busy} onClick={()=>void run(async()=>setPreview(await peer.preview(selected.id,includeOptions)))}>Проверить локальные файлы</button>:<>
            <p className="muted small">Отметьте каждый файл, который вам разрешено распространять этому другу.</p>
            <div className="peer-build-files">{preview.files.map(f=>{const k=localKey(f.folder,f.filename);return <label className="row" key={k}><input type="checkbox" checked={approved.includes(k)} onChange={e=>setApproved(old=>e.target.checked?[...old,k]:old.filter(x=>x!==k))}/>{f.folder}/{f.filename} · {(f.size/1048576).toFixed(1)} МБ</label>;})}</div>
            <button className="btn primary" disabled={busy||!preview.files.length||approved.length!==preview.files.length} onClick={()=>void run(async()=>{await peer.start(selected.id,peerFriend.otherUid,preview,approved,includeOptions);close();})}>Предложить приватный обмен</button>
          </>}
        </section>}
      </>}
      {!friends.length && <p className="muted small">Для отправки в чат добавьте друга.</p>}
    </section>
    </>}
    {error && <p role="alert">{error}</p>}
  </Modal>;
}

export function ImportBuildDialog({ build, close }: { build: BuildManifest; close(): void }): JSX.Element {
  const L = useLauncher();
  const [settings, setSettings] = useState('own');
  const [pin, setPin] = useState(true);
  const [fromId, setFromId] = useState(L.selected?.mcVersion === build.mcVersion ? L.selected.id : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Modal title="Скачать сборку друга" onClose={() => { if (!busy) close(); }}>
    <BuildCard build={build}/>
    <p>Будет создана новая сборка. Существующие миры и файлы не изменятся.</p>
    {!!build.managed.length && <p className="muted small">Встроенные моды установятся при запуске, если в настройках включена автоустановка модов Timor.</p>}
    <label className="field">Настройки игры
      <select value={settings} disabled={busy} onChange={e => setSettings(e.target.value)}>
        <option value="own">Мои настройки</option>
        <option value="default">Стандартные</option>
        {!!Object.keys(build.options).length && <option value="friend">Настройки друга</option>}
      </select>
    </label>
    {settings === 'own' && <label className="field">Из моей сборки<select value={fromId} disabled={busy} onChange={e => setFromId(e.target.value)}>
      <option value="">Использовать стандартные</option>
      {L.instances.filter(i => i.mcVersion === build.mcVersion).map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
    </select></label>}
    <label className="row"><input type="checkbox" checked={pin} onChange={e => setPin(e.target.checked)} /> Закрепить для быстрого запуска</label>
    {error && <p role="alert">{error}</p>}
    <button className="btn primary" disabled={busy || build.unavailable.length > 0} onClick={() => {
      setBusy(true); setError('');
      window.timor.instance.importShare(build, { friendOptions: settings === 'friend', fromId: settings === 'own' ? fromId || undefined : undefined })
        .then(async inst => { await L.refresh(); if (pin) await L.updateSettings({ pinnedInstanceIds: [...new Set([...(L.settings?.pinnedInstanceIds ?? []), inst.id])] }); L.select(inst.id); L.setPage('library'); L.toast('success', 'Сборка добавлена в библиотеку и выбрана для быстрого запуска.'); close(); })
        .catch(e => setError((e as Error).message)).finally(() => setBusy(false));
    }}><Download size={15} />{busy ? 'Загрузка…' : 'Скачать и выбрать'}</button>
  </Modal>;
}
