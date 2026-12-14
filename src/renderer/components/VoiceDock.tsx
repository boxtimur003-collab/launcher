import { Headphones, HeadphoneOff, Mic, MicOff, PhoneOff } from 'lucide-react';
import { useVoice } from '../social/VoiceProvider';

/** Управление текущим голосовым каналом или звонком. Видно на любой странице. */
export function VoiceDock(): JSX.Element | null {
  const V = useVoice();
  if (!V.room) return null;
  const muted = V.state?.muted ?? false;
  const deaf = V.state?.deafened ?? false;
  const connected = V.state?.peers.filter((p) => p.state === 'connected').length ?? 0;
  const status = V.calling
    ? `Звоним: ${V.calling.name}…`
    : V.joining
      ? 'Подключение…'
      : connected > 0
        ? `Подключено: ${connected + 1}`
        : 'В канале';
  return (
    <div className="voice-dock">
      <div className="voice-dock-info">
        <b>{V.room.label}</b>
        <small className="muted">{status}</small>
      </div>
      <div className="voice-dock-btns">
        <button
          className={`icon-btn${muted || deaf ? ' off' : ''}`}
          title={muted ? 'Включить микрофон' : 'Выключить микрофон'}
          onClick={V.toggleMute}
        >
          {muted || deaf ? <MicOff size={17} /> : <Mic size={17} />}
        </button>
        <button
          className={`icon-btn${deaf ? ' off' : ''}`}
          title={deaf ? 'Включить звук' : 'Выключить звук'}
          onClick={V.toggleDeafen}
        >
          {deaf ? <HeadphoneOff size={17} /> : <Headphones size={17} />}
        </button>
        <button className="icon-btn danger" title="Выйти из канала" onClick={() => void V.leave()}>
          <PhoneOff size={17} />
        </button>
      </div>
    </div>
  );
}
