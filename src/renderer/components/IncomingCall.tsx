import { Phone, PhoneOff } from 'lucide-react';
import { useVoice } from '../social/VoiceProvider';
import { Avatar } from './Avatar';

export function IncomingCall(): JSX.Element | null {
  const V = useVoice();
  const call = V.incoming[0];
  if (!call) return null;
  return (
    <div className="incoming card" role="alertdialog" aria-label="Входящий звонок">
      <span className="ring">
        <Avatar uid={call.from} name={call.name} size={52} />
      </span>
      <div className="grow">
        <b>{call.name}</b>
        <br />
        <small className="muted">звонит вам…</small>
      </div>
      <button className="call-btn accept" title="Ответить" onClick={() => void V.accept(call)}>
        <Phone size={18} />
      </button>
      <button className="call-btn decline" title="Отклонить" onClick={() => void V.decline(call)}>
        <PhoneOff size={18} />
      </button>
    </div>
  );
}
