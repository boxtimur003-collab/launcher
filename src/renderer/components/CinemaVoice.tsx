import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Mic, MicOff, Volume2, LogOut } from 'lucide-react';
import * as D from 'firebase/database';
import { doc, getDoc } from 'firebase/firestore';
import { joinVoice, loadVoiceVolume, saveVoiceVolume, normalizeVoiceRoster, type VoiceHandle, type VoiceMember } from '../../../web/assets/voice.js';
import { db, rtdb } from '../social/firebase';
import { buildIceServers, resolveTurn } from '../social/ice';

export function CinemaVoice(props: {
  room: string;
  me: string;
  name: string;
  button: CSSProperties;
}): JSX.Element {
  const { room, me, name, button } = props;
  const [list, setList] = useState<[string, VoiceMember][]>([]);
  const [joined, setJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume,setVolume]=useState(loadVoiceVolume);
  const [note, setNote] = useState('');
  const [joining, setJoining] = useState(false);
  const handle = useRef<VoiceHandle | null>(null);
  const alive = useRef(true);
  const busy = useRef(false);

  useEffect(
    () =>
      D.onValue(
        D.ref(rtdb, `watch/${room}/voice`),
        (s) =>
          setList(
            Object.entries(normalizeVoiceRoster(s.val())),
          ),
        () => { setList([]); handle.current?.leave(); handle.current=null; setJoined(false); },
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
    setJoining(true);
    try {
      const turn = await getDoc(doc(db, 'config', 'turn')).then(
        (s) => s.data(),
        () => undefined,
      );
      if (!alive.current) return;
      const ice = buildIceServers(resolveTurn(turn).servers);
      const h = await joinVoice({ D, db: rtdb, room, me, name, ice, onClose: () => {
        handle.current=null; if(alive.current) { setJoined(false); setNote('Голосовой канал отключён.'); }
      } });
      if (!alive.current) return h.leave();
      handle.current = h;
      setMuted(false);
      setJoined(true);
      setNote('');
    } catch {
      if(alive.current) setNote('Не удалось войти: проверьте доступ к микрофону и правила.');
    } finally {
      busy.current = false;
      if(alive.current)setJoining(false);
    }
  };

  return (
    <div className="cinema-voice">
      <div className="cinema-voice-actions">
      <button style={button} disabled={joining} onClick={() => void toggle()}>
        {joined ? <LogOut size={17}/> : <Mic size={17}/>} {joined ? 'Выйти из голоса' : joining ? 'Подключение…' : 'Войти в голос'}
      </button>
      {joined && (
        <button
          style={button}
          aria-label={muted?'Включить микрофон':'Выключить микрофон'}
          onClick={() => {
            handle.current?.mute(!muted);
            setMuted(!muted);
          }}
        >
          {muted ? <MicOff size={19}/> : <Mic size={19}/>}
        </button>
      )}
      {joined && <button style={button} aria-label="Включить звук" onClick={() => handle.current?.resume()}><Volume2 size={19}/></button>}
      </div>
      <label className="cinema-volume"><Volume2 size={17}/><span>Громкость голосов</span><input aria-label="Громкость собеседников" type="range" min={0} max={100} value={volume} onChange={e=>{const v=saveVoiceVolume(Number(e.target.value));setVolume(v);handle.current?.setVolume(v)}}/><small>{volume}%</small></label>
      <div className="cinema-roster">
        {list.map(([uid,v])=><div key={uid} className={'cinema-voice-chip'+(v.speaking&&!v.muted?' speaking':'')}>
          <span className="cinema-voice-avatar">{(v.name||'?').slice(0,1).toUpperCase()}</span>
          <span>{v.name||'Участник'}{uid===me?' (вы)':''}</span>
          <span className="cinema-mic-state" title={v.muted?'Микрофон выключен':v.speaking?'Говорит':'Микрофон включён'}>{v.muted?<MicOff size={17}/>:v.speaking?<Volume2 size={17}/>:<Mic size={17}/>}</span>
        </div>)}
      </div>
      {!list.length&&<small>В голосе никого</small>}
      {note && <small>{note}</small>}
    </div>
  );
}
