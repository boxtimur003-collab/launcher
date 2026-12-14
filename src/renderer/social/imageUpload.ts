import { MAX_CUSTOM_AVATAR } from './avatars';

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Не удалось прочитать файл.'));
    r.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Это не картинка или формат не поддерживается.'));
    img.src = src;
  });
}

/** Своё фото: обрезаем по центру до квадрата и ужимаем, чтобы оно целиком помещалось в профиль. */
export async function makeCustomAvatar(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Выберите файл-картинку.');
  if (file.size > 15 * 1024 * 1024) throw new Error('Файл слишком большой.');
  const img = await loadImage(await readDataUrl(file));
  const side = Math.min(img.naturalWidth, img.naturalHeight);
  if (!side) throw new Error('Пустая картинка.');
  const sx = (img.naturalWidth - side) / 2;
  const sy = (img.naturalHeight - side) / 2;
  for (const [px, q] of [
    [96, 0.85],
    [96, 0.7],
    [80, 0.7],
    [64, 0.7],
    [48, 0.6],
  ] as const) {
    const canvas = document.createElement('canvas');
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, side, side, 0, 0, px, px);
    for (const type of ['image/webp', 'image/jpeg']) {
      const url = canvas.toDataURL(type, q);
      if (url.startsWith(`data:${type}`) && url.length <= MAX_CUSTOM_AVATAR) return url;
    }
  }
  throw new Error('Не удалось сжать картинку. Выберите другую.');
}
