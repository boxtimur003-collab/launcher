import { normalizeDevices, type DeviceInfo } from './model';

/** Выбор микрофона, динамиков и камеры для звонков. Хранится в localStorage окна, '' = устройство по умолчанию. */
export interface AudioPrefs {
  mic: string;
  speaker: string;
  camera: string;
}

const KEY = 'timor.audio';
const bus = new EventTarget();

export function loadAudioPrefs(): AudioPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AudioPrefs>;
    return {
      mic: typeof v.mic === 'string' ? v.mic : '',
      speaker: typeof v.speaker === 'string' ? v.speaker : '',
      camera: typeof v.camera === 'string' ? v.camera : '',
    };
  } catch {
    return { mic: '', speaker: '', camera: '' };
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
  /** Просить ли доступ к камере ради названий (на телефоне это лишний запрос). */
  askCamera = false,
): Promise<{ mics: DeviceInfo[]; speakers: DeviceInfo[]; cameras: DeviceInfo[] }> {
  if (ask) {
    // без доступа к микрофону система не отдаёт названия устройств
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
    } catch {
      /* покажем безымянные */
    }
  }
  let all = await navigator.mediaDevices.enumerateDevices();
  // у камер то же самое: пока доступа не было, подписей нет. Просим его только если без него не обойтись,
  // чтобы индикатор камеры не мигал при каждом открытии настроек
  if (ask && askCamera && all.some((d) => d.kind === 'videoinput' && !d.label)) {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: true });
      s.getTracks().forEach((t) => t.stop());
      all = await navigator.mediaDevices.enumerateDevices();
    } catch {
      /* камеры нет или доступ запрещён: покажем безымянные */
    }
  }
  return {
    mics: normalizeDevices(all, 'audioinput'),
    speakers: normalizeDevices(all, 'audiooutput'),
    cameras: normalizeDevices(all, 'videoinput'),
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
