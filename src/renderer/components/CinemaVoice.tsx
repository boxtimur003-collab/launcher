import { useEffect, useRef, useState, type CSSProperties } from 'react';
import * as D from 'firebase/database';
import { doc, getDoc } from 'firebase/firestore';
import { joinVoice, type VoiceHandle } from '../../../web/assets/voice.js';
import { db, rtdb } from '../social/firebase';
import { buildIceServers, resolveTurn } from '../social/ice';

export function CinemaVoice(props: {
  room: string;
  me: string;
  name: string;
  button: CSSProperties;
}): JSX.Element {
  const { room, me, name, button } = props;
  const [list, setList] = useState<string[]>([]);
  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [note, setNote] = useState('');
  const handle = useRef<VoiceHandle | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);

  useEffect(
    () =>
      D.onValue(
        D.ref(rtdb, `watch/${room}/voice`),
        (s) =>
          setList(
            Object.values((s.val() ?? {}) as Record<string, { name: string }>).map((v) => v.name),
          ),
        () => setList([]),
      ),
    [room],
  );
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      handle.current?.leave();
      handle.current = null;
    };
  }, [room]);

  const toggle = async (): Promise<void> => {
    if (handle.current) {
      handle.current.leave();
      handle.current = null;
      setJoined(false);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    try {
      const turn = await getDoc(doc(db, 'config', 'turn')).then(
        (s) => s.data(),
        () => undefined,
      );
      const ice = buildIceServers(resolveTurn(turn).servers);
      const h = await joinVoice({ D, db: rtdb, room, me, name, ice });
      if (!alive.current) return h.leave();
      handle.current = h;
      setMuted(false);
      setJoined(true);
      setNote('');
    } catch {
      setNote('Не удалось войти: проверьте доступ к микрофону и правила.');
    } finally {
      busy.current = false;
    }
  };

  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
      <button style={button} onClick={() => void toggle()}>
        {joined ? 'Выйти из голоса' : '🎙 Войти в голос'}
      </button>
      {joined && (
        <button
          style={button}
          onClick={() => {
            handle.current?.mute(!muted);
            setMuted(!muted);
          }}
        >
          {muted ? '🔇 Микрофон выкл' : '🎤 Микрофон вкл'}
        </button>
      )}
      <small>{list.length ? `В голосе: ${list.join(', ')}` : 'В голосе никого'}</small>
      {note && <small>{note}</small>}
    </div>
  );
}
