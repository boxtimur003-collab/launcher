/** Демонстрация экрана: окно выбирает источник, а getDisplayMedia получает именно его. */
import { desktopCapturer, session } from 'electron';
import type { ScreenSource } from '../shared/types';

let selected = '';

const getSources = (size: number): Promise<Electron.DesktopCapturerSource[]> =>
  desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: size, height: Math.round(size * 0.5625) },
  });

export async function screenSources(): Promise<ScreenSource[]> {
  return (await getSources(320)).map((s) => ({
    id: s.id,
    name: s.name,
    thumb: s.thumbnail.toDataURL(),
  }));
}

export function screenSelect(id: string): void {
  selected = id;
}

export function initScreenCapture(): void {
  session.defaultSession.setDisplayMediaRequestHandler((_req, callback) => {
    const id = selected;
    selected = '';
    void getSources(0).then((list) => {
      const source = list.find((s) => s.id === id);
      // пустой ответ = отказ: без явного выбора экран не отдаём
      callback(source ? { video: source } : {});
    });
  });
}
