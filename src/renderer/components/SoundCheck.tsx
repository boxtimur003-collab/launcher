import { useState } from 'react';
import { loadAudioPrefs } from '../social/audioDevices';
import { useVoice } from '../social/VoiceProvider';

export function SoundCheck({ className }: { className?: string }): JSX.Element {
  const V = useVoice();
  const [level, setLevel] = useState(0);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const testMic = async (): Promise<void> => {
    setBusy(true);
    setText('Говорите…');
    let stream: MediaStream | undefined;
    const ctx = new AudioContext();
    try {
      const id = loadAudioPrefs().mic;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: id ? { deviceId: { ideal: id } } : true,
      });
      await ctx.resume();
      const a = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(a);
      const buf = new Uint8Array(a.fftSize);
      let best = 0;
      for (let i = 0; i < 50; i++) {
        await new Promise((r) => window.setTimeout(r, 100));
        a.getByteTimeDomainData(buf);
        const now = buf.reduce((m, x) => Math.max(m, Math.abs(x - 128)), 0) / 128;
        best = Math.max(best, now);
        setLevel(now);
      }
      setText(best > 0.08 ? 'Микрофон работает.' : 'Тишина: выберите другой микрофон или проверьте его в системе.');
    } catch {
      setText('Нет доступа к микрофону. Разрешите его в настройках системы.');
    } finally {
      stream?.getTracks().forEach((t) => t.stop());
      void ctx.close();
      setLevel(0);
      setBusy(false);
    }
  };

  return (
    <>
      <button className={className} disabled={busy} onClick={() => void testMic()}>
        Проверить микрофон
      </button>
      <meter max={0.5} value={level} style={{ width: '100%' }} />
      <button className={className} onClick={() => void V.check().then(setText)}>
        Проверить звук в звонке
      </button>
      <small style={{ whiteSpace: 'pre-line' }}>{text}</small>
    </>
  );
}
