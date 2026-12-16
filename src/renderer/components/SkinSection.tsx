/** Свой скин: загрузить PNG или нарисовать по пикселям на развёртке 64×64. */
import { useEffect, useRef, useState } from 'react';
import { get, ref, set } from 'firebase/database';
import { rtdb } from '../social/firebase';
import { useSocial } from '../social/SocialProvider';
import { useLauncher } from '../store';

export function SkinSection(): JSX.Element {
  const { uid } = useSocial();
  const L = useLauncher();
  const nick = L.settings?.nickname.toLowerCase() ?? '';
  const canvas = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState('#c68642');
  const [erase, setErase] = useState(false);

  const show = (src: string): void => {
    const img = new Image();
    img.onload = () => {
      if (img.width !== 64 || (img.height !== 64 && img.height !== 32))
        return L.toast('error', 'Нужен PNG 64×64 или 64×32.');
      const c = canvas.current;
      if (!c) return;
      c.height = img.height;
      c.getContext('2d')?.drawImage(img, 0, 0);
    };
    img.src = src;
  };

  useEffect(() => {
    if (!uid || !nick) return;
    void get(ref(rtdb, `skins/${nick}/png`))
      .then((s) => s.exists() && show(`data:image/png;base64,${String(s.val())}`))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, nick]);

  const paint = (e: React.PointerEvent<HTMLCanvasElement>): void => {
    const c = e.currentTarget;
    const g = c.getContext('2d');
    if (!g || !e.buttons) return;
    const box = c.getBoundingClientRect();
    const x = Math.floor(((e.clientX - box.left) / box.width) * c.width);
    const y = Math.floor(((e.clientY - box.top) / box.height) * c.height);
    g.fillStyle = color;
    if (erase) g.clearRect(x, y, 1, 1);
    else g.fillRect(x, y, 1, 1);
  };

  const save = (): void => {
    const png = canvas.current?.toDataURL('image/png').split(',')[1];
    if (!uid) return L.toast('error', 'Сначала войдите в аккаунт.');
    void set(ref(rtdb, `skins/${nick}`), { uid, png }).then(
      () => L.toast('success', 'Скин сохранён'),
      () => L.toast('error', 'Не сохранено: ник занят другим игроком или не обновлены правила базы.'),
    );
  };

  return (
    <section className="card">
      <h2>Скин</h2>
      <input
        type="file"
        accept="image/png"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const r = new FileReader();
          r.onload = () => show(String(r.result));
          r.readAsDataURL(f);
        }}
      />
      <canvas
        ref={canvas}
        width={64}
        height={64}
        onPointerDown={paint}
        onPointerMove={paint}
        style={{ width: 384, maxWidth: '100%', imageRendering: 'pixelated', background: '#8884' }}
      />
      <div className="row">
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        <button className="btn" onClick={() => setErase(!erase)}>
          {erase ? 'Ластик' : 'Кисть'}
        </button>
        <button className="btn primary" onClick={save}>
          Сохранить скин
        </button>
      </div>
      <small className="muted">
        Виден в сборках с Fabric, Forge, Quilt и NeoForge у тех, кто играет через TimorLauncher.
      </small>
    </section>
  );
}
