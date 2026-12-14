import { Mic, MicOff, PhoneOff, Volume2, VolumeX } from 'lucide-react';
import { useVoice } from '../social/VoiceProvider';
import { useSocial } from '../social/SocialProvider';
import { Avatar, GroupTile } from './Avatar';

/** Панель текущего звонка или голосового канала внизу окна. Видна на любой странице. */
export function VoiceDock(): JSX.Element | null {
  const V = useVoice();
  const S = useSocial();
  if (!V.room) return null;
  const muted = V.state?.muted ?? false;
  const deaf = V.state?.deafened ?? false;
  const micOff = muted || deaf;
  const peers = V.state?.peers ?? [];
  const connected = peers.filter((p) => p.state === 'connected').length;
  const failed = peers.find((p) => p.state === 'failed');
  const status = failed
    ? 'Нет связи'
    : V.calling
      ? `Звоним: ${V.calling.name}…`
      : V.joining
        ? 'Подключение…'
        : connected > 0
          ? `Подключено: ${connected + 1}`
          : 'В канале';
  const faces = [
    { uid: S.uid ?? '', name: S.name, speaking: V.state?.selfSpeaking ?? false },
    ...peers.map((p) => ({ uid: p.uid, name: p.name, speaking: p.speaking })),
  ];
  return (
    <div className="voice-dock" role="region" aria-label="Голосовой звонок">
      <GroupTile id={`${V.room.gid}/${V.room.cid}`} size={46} />
      <div className="voice-dock-info">
        <small className="muted">{V.room.gid === 'dm' ? 'Звонок' : 'Голосовой канал'}</small>
        <b>{V.room.label}</b>
        <small className={failed ? 'bad-text' : 'muted'} title={failed?.note}>
          {status}
        </small>
      </div>
      <div className="vd-faces">
        {faces.slice(0, 5).map((f) => (
          <Avatar key={f.uid} uid={f.uid} name={f.name} size={34} speaking={f.speaking} />
        ))}
        {faces.length > 5 && <span className="g-more">+{faces.length - 5}</span>}
      </div>
      <div className="vd-btns">
        <button
          className={`vd-btn${micOff ? ' off' : ' live'}`}
          title={muted ? 'Включить микрофон' : 'Выключить микрофон'}
          onClick={V.toggleMute}
        >
          {micOff ? <MicOff size={22} /> : <Mic size={22} />}
        </button>
        <button
          className={`vd-btn${deaf ? ' off' : ''}`}
          title={deaf ? 'Включить звук' : 'Выключить звук'}
          onClick={V.toggleDeafen}
        >
          {deaf ? <VolumeX size={22} /> : <Volume2 size={22} />}
        </button>
        <button className="vd-btn hang" title="Выйти из звонка" onClick={() => void V.leave()}>
          <PhoneOff size={22} />
        </button>
      </div>
      <div className="vd-state">
        <span className={micOff ? 'bad' : 'good'}>
          <Mic size={14} />
          <small>Микрофон</small>
          <b>{micOff ? 'выключен' : 'включён'}</b>
        </span>
        <span className={deaf ? 'bad' : 'good'}>
          <Volume2 size={14} />
          <small>Звук</small>
          <b>{deaf ? 'выключен' : 'включён'}</b>
        </span>
      </div>
    </div>
  );
}
