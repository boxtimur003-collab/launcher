/**
 * Экран «Включить трансляцию» как в Telegram: на фоне то, что увидят собеседники,
 * внизу большая кнопка и три вкладки: экран телефона, передняя и задняя камера.
 */
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Smartphone } from 'lucide-react';
import { flipOn } from '../renderer/social/audioDevices';
import { useVoice } from '../renderer/social/VoiceProvider';

type Source = 'screen' | 'user' | 'environment';

const TABS: { id: Source; label: string }[] = [
  { id: 'screen', label: 'Экран телефона' },
  { id: 'user', label: 'Передняя камера' },
  { id: 'environment', label: 'Задняя камера' },
];

export function VideoSetup({ onClose }: { onClose(): void }): JSX.Element {
  const V = useVoice();
  const [source, setSource] = useState<Source>('user');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const tabs = useRef<HTMLDivElement>(null);

  const stop = (): void => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  // предпросмотр: открываем выбранную камеру и закрываем при смене вкладки или выходе
  useEffect(() => {
    setNote('');
    if (source === 'screen') return;
    let dead = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: source }, width: { ideal: 1280 } } })
      .then((s) => {
        if (dead) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) video.current.srcObject = s;
      })
      .catch(() => !dead && setNote('Нет доступа к камере. Разрешите её в настройках телефона.'));
    return () => {
      dead = true;
      stop();
    };
  }, [source, tries]);

  useEffect(() => {
    tabs.current?.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [source]);

  // кнопка «назад» на телефоне закрывает этот экран, а не сворачивает звонок
  useEffect(() => {
    const onBack = (e: Event): void => {
      e.preventDefault();
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('timor-back', onBack, { capture: true });
    return () => window.removeEventListener('timor-back', onBack, { capture: true });
  }, [onClose]);

  const start = async (): Promise<void> => {
    setBusy(true);
    setNote('');
    // камера у телефона одна на всех: предпросмотр отпускаем до включения трансляции
    stop();
    try {
      if (source === 'screen') await V.setVideo('screen');
      else await V.setVideo('camera', source);
      onClose();
    } catch {
      setNote(
        source === 'screen'
          ? 'Этот телефон не даёт показать экран. Выберите камеру.'
          : 'Не удалось включить камеру.',
      );
      setBusy(false);
      setTries((n) => n + 1); // вернуть предпросмотр
    }
  };

  const mirror = source === 'user' && flipOn();

  return (
    <div className="video-setup" role="dialog" aria-label="Включить трансляцию">
      {source === 'screen' ? (
        <div className="vs-screen">
          <Smartphone size={72} strokeWidth={1.4} />
          <p>Собеседники увидят всё, что происходит на экране вашего телефона</p>
        </div>
      ) : (
        <video ref={video} className={mirror ? 'mirror' : ''} autoPlay playsInline muted />
      )}
      <button className="vs-back" aria-label="Назад" onClick={onClose}>
        <ArrowLeft />
      </button>
      <div className="vs-bottom">
        {note && <p className="vs-note">{note}</p>}
        <button className="vs-start" disabled={busy} onClick={() => void start()}>
          Включить трансляцию
        </button>
        <div className="vs-tabs" role="tablist" ref={tabs}>
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={source === t.id}
              className={source === t.id ? 'on' : ''}
              onClick={() => setSource(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
