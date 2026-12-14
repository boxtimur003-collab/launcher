import { Phone, PhoneOff } from 'lucide-react';
import { useVoice } from '../social/VoiceProvider';

export function IncomingCall(): JSX.Element | null {
  const V = useVoice();
  const call = V.incoming[0];
  if (!call) return null;
  return (
    <div className="incoming card" role="alertdialog" aria-label="Входящий звонок">
      <span className="avatar">{call.name[0]?.toUpperCase()}</span>
      <div className="grow">
        <b>{call.name}</b>
        <small className="muted"> звонит вам</small>
      </div>
      <button className="btn primary" onClick={() => void V.accept(call)}>
        <Phone size={15} /> Ответить
      </button>
      <button className="icon-btn danger" title="Отклонить" onClick={() => void V.decline(call)}>
        <PhoneOff size={16} />
      </button>
    </div>
  );
}
