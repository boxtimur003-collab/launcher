import { normalizeDevices, type DeviceInfo } from './model';

/** Выбор микрофона и динамиков для звонков. Хранится в localStorage окна, '' = устройство по умолчанию. */
export interface AudioPrefs {
  mic: string;
  speaker: string;
}

const KEY = 'timor.audio';
const bus = new EventTarget();

export function loadAudioPrefs(): AudioPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AudioPrefs>;
    return {
      mic: typeof v.mic === 'string' ? v.mic : '',
      speaker: typeof v.speaker === 'string' ? v.speaker : '',
    };
  } catch {
    return { mic: '', speaker: '' };
  }
}

export function saveAudioPrefs(p: AudioPrefs): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* без сохранения устройство действует до закрытия лаунчера */
  }
  bus.dispatchEvent(new CustomEvent('change', { detail: p }));
}

export function onAudioPrefs(cb: (p: AudioPrefs) => void): () => void {
  const h = (e: Event): void => cb((e as CustomEvent<AudioPrefs>).detail);
  bus.addEventListener('change', h);
  return () => bus.removeEventListener('change', h);
}

export async function listAudioDevices(
  ask = false,
): Promise<{ mics: DeviceInfo[]; speakers: DeviceInfo[] }> {
  if (ask) {
    // без доступа к микрофону система не отдаёт названия устройств
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch {
      /* покажем безымянные */
    }
  }
  const all = await navigator.mediaDevices.enumerateDevices();
  return {
    mics: normalizeDevices(all, 'audioinput'),
    speakers: normalizeDevices(all, 'audiooutput'),
  };
}

type Sinkable = HTMLAudioElement & { setSinkId?(id: string): Promise<void> };

export async function setSink(audio: HTMLAudioElement, id: string): Promise<void> {
  const a = audio as Sinkable;
  if (a.setSinkId) await a.setSinkId(id).catch(() => undefined);
}

/** Отражение камеры при просмотре: включено, пока не выключат. */
export function flipOn(): boolean {
  try {
    return localStorage.getItem('timor.flip') !== '0';
  } catch {
    return true;
  }
}

export function setFlipOn(on: boolean): void {
  try {
    localStorage.setItem('timor.flip', on ? '1' : '0');
  } catch {
    /* действует значение по умолчанию */
  }
}
