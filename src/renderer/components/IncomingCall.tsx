import { Phone, PhoneOff } from 'lucide-react';
import { useVoice } from '../social/VoiceProvider';
import { Avatar } from './Avatar';

/** Входящий звонок: карточка с пульсирующим аватаром и двумя крупными кнопками. */
export function IncomingCall(): JSX.Element | null {
  const V = useVoice();
  const call = V.incoming[0];
  if (!call) return null;
  return (
    <div className="incoming in-call card" role="alertdialog" aria-label="Входящий звонок">
      <div className="in-who">
        <span className="ring">
          <Avatar uid={call.from} name={call.name} size={72} />
        </span>
        <b>{call.name}</b>
        <small>Входящий звонок…</small>
      </div>
      <div className="in-btns">
        <button className="in-btn decline" onClick={() => void V.decline(call)}>
          <PhoneOff size={20} /> Отклонить
        </button>
        <button className="in-btn accept" onClick={() => void V.accept(call)}>
          <Phone size={20} /> Ответить
        </button>
      </div>
    </div>
  );
}
