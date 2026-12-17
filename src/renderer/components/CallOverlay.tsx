/** Панель звонка в игре: передаёт состояние моду и даёт настроить вид и место. */
import { useEffect, useRef, useState } from 'react';
import { useGroups } from '../social/GroupsProvider';
import { useSocial } from '../social/SocialProvider';
import { useVoice } from '../social/VoiceProvider';

const START = { size: 'medium', x: 0.5, y: 0.02 };
function saved(): typeof START {
  try {
    return { ...START, ...(JSON.parse(localStorage.getItem('callOverlay') ?? '{}') as object) };
  } catch {
    return START;
  }
}

export function CallPublisher(): null {
  const S = useSocial();
  const V = useVoice();
  const G = useGroups();
  const now = useRef({ S, V, G });
  now.current = { S, V, G };
  useEffect(() => {
    const t = window.setInterval(() => {
      const { S, V, G } = now.current;
      // «конфы» — голосовые каналы всех групп
      const rooms = G.groups.flatMap((g) =>
        g.channels
          .filter((c) => c.type === 'voice')
          .map((c) => ({
            id: `${g.id}/${c.id}`,
            gid: g.id,
            cid: c.id,
            name: `${g.name} · ${c.name}`,
            count: g.voice[c.id]?.length ?? 0,
          })),
      );
      const people = V.room
        ? [
            { name: S.name, speaking: V.state?.selfSpeaking ?? false },
            ...(V.state?.peers ?? []).map((p) => ({ name: p.name, speaking: p.speaking })),
          ]
        : null;
      const data = {
        at: Date.now(),
        muted: V.state?.muted ?? false,
        deafened: V.state?.deafened ?? false,
        camera: V.state?.video === 'camera',
        incoming: V.incoming[0]?.name,
        friends: S.friends
          .filter((f) => f.state === 'friend')
          .map((f) => ({ id: f.id, name: f.name, online: Boolean(S.presence[f.otherUid]) })),
        people,
        rooms,
        label: V.calling ? `Звоним: ${V.calling.name}…` : V.room?.label,
        ...saved(),
      };
      void window.timor.overlay
        .publish(JSON.stringify(data))
        .then(async (text) => {
          if (!text) return;
          const { action, arg } = JSON.parse(text) as { action: string; arg: string };
          const friend = S.friends.find((f) => f.id === arg);
          const ring = V.incoming[0];
          if (action === 'call' && friend) await V.call(friend);
          const room = rooms.find((r) => r.id === arg);
          if (action === 'join' && room) {
            await V.join({ gid: room.gid, cid: room.cid, label: room.name });
          }
          if (action === 'look') {
            const [size, x, y] = arg.split(';');
            localStorage.setItem('callOverlay', JSON.stringify({ size, x: Number(x), y: Number(y) }));
          }
          if (action === 'accept' && ring) await V.accept(ring);
          if (action === 'decline' && ring) await V.decline(ring);
          if (action === 'mute') V.toggleMute();
          if (action === 'deafen') V.toggleDeafen();
          if (action === 'camera' && V.room)
            await V.setVideo(V.state?.video === 'camera' ? null : 'camera');
          if (action === 'leave') await V.leave();
        })
        .catch(() => undefined);
    }, 500);
    return () => window.clearInterval(t);
  }, []);
  return null;
}

export function OverlaySection(): JSX.Element {
  const [look, setLook] = useState(saved);
  const change = (part: Partial<typeof START>): void => {
    const next = { ...look, ...part };
    setLook(next);
    localStorage.setItem('callOverlay', JSON.stringify(next));
  };
  return (
    <section className="card">
      <h2>Панель звонка в игре</h2>
      <label>
        Вид{' '}
        <select value={look.size} onChange={(e) => change({ size: e.target.value })}>
          <option value="medium">Средний</option>
          <option value="small">Маленький</option>
          <option value="faces">Только участники</option>
          <option value="mini">Только говорящие</option>
        </select>
      </label>
      {(['x', 'y'] as const).map((k) => (
        <label key={k}>
          {k === 'x' ? 'Слева направо' : 'Сверху вниз'}{' '}
          <input type="range" min={0} max={1} step={0.01} value={look[k]} onChange={(e) => change({ [k]: Number(e.target.value) })} />
        </label>
      ))}
    </section>
  );
}
