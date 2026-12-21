/**
 * Демонстрация экрана в приложении для Android: системный getDisplayMedia в WebView недоступен,
 * поэтому кадры присылает Java (ScreenService), а здесь они рисуются на canvas и становятся видеодорожкой.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface ScreenPlugin {
  startScreen(): Promise<void>;
  stopScreen(): Promise<void>;
  addListener(
    name: 'screenFrame',
    cb: (e: { data: string; w: number; h: number }) => void,
  ): Promise<PluginListenerHandle>;
  addListener(name: 'screenStopped', cb: () => void): Promise<PluginListenerHandle>;
}

const native = registerPlugin<ScreenPlugin>('Timor');

/** Нужен ли обход: только в приложении, где у WebView нет getDisplayMedia. */
export const needsNativeScreen = (): boolean =>
  Capacitor.isNativePlatform() && !navigator.mediaDevices?.getDisplayMedia;

export async function nativeScreenTrack(): Promise<MediaStreamTrack> {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Не удалось начать демонстрацию экрана.');
  const track = canvas.captureStream(10).getVideoTracks()[0];
  if (!track) throw new Error('Не удалось начать демонстрацию экрана.');

  let busy = false;
  const frames = await native.addListener('screenFrame', (e) => {
    if (busy) return;
    busy = true;
    const img = new Image();
    img.onload = () => {
      if (canvas.width !== e.w || canvas.height !== e.h) {
        canvas.width = e.w;
        canvas.height = e.h;
      }
      ctx.drawImage(img, 0, 0);
      busy = false;
    };
    img.onerror = () => (busy = false);
    img.src = `data:image/jpeg;base64,${e.data}`;
  });
  let ended = false;
  const finish = (): void => {
    if (ended) return;
    ended = true;
    void frames.remove();
    void stopped.then((h) => h.remove());
    void native.stopScreen().catch(() => undefined);
  };
  // система остановила захват (кнопка «Остановить» в шторке): сообщаем звонку, что дорожка закончилась
  const stopped = native.addListener('screenStopped', () => {
    track.stop();
    finish();
    track.dispatchEvent(new Event('ended'));
  });
  const stop = track.stop.bind(track);
  track.stop = () => {
    stop();
    finish();
  };
  try {
    await native.startScreen();
  } catch (e) {
    finish();
    throw e;
  }
  return track;
}
