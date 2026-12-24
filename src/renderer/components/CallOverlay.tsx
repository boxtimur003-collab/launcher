/** Панель звонка в игре: передаёт состояние моду и даёт настроить вид и место. */
import { useEffect, useRef, useState } from 'react';
import { useGroups } from '../social/GroupsProvider';
import { useSocial } from '../social/SocialProvider';
import { useVoice } from '../social/VoiceProvider';
import { useWorldInvites } from '../social/TunnelProvider';
import { avatarSrc, defaultAvatar } from '../social/avatars';
import { profileNow } from '../social/profiles';
import { pixelsOf } from './callPixels';
import { setGameRingtoneActive } from '../social/ringtone';

const FW = 80;
const FH = 45;

function avatarPixels(uid: string | null | undefined, name: string): string {
  const p = uid ? profileNow(uid) : { avatar: '' };
  return pixelsOf(avatarSrc(p.avatar) || avatarSrc(defaultAvatar(uid ?? name)));
}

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
  const W = useWorldInvites();
  const now = useRef({ S, V, G, W });
  now.current = { S, V, G, W };
  const videoOn = useRef(false);
  // видео собеседника (или своя камера) уменьшаем до 80×45 и отдаём моду пять раз в секунду
  useEffect(() => {
    const el = document.createElement('video');
    el.muted = true;
    el.playsInline = true;
    const canvas = document.createElement('canvas');
    canvas.width = FW;
    canvas.height = FH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    let current: MediaStream | null = null;
    let sent = false;
    const t = window.setInterval(() => {
      const { V } = now.current;
      const remote = V.state?.peers.find((p) => p.video && p.stream);
      const stream = V.room ? (remote?.stream ?? (V.state?.video ? V.state.stream : null)) : null;
      if (stream !== current) {
        current = stream;
        el.srcObject = stream;
        if (stream) void el.play().catch(() => undefined);
      }
      if (!stream || el.readyState < 2 || !el.videoWidth) {
        videoOn.current = false;
        if (sent) void window.timor.overlay.frame(new Uint8Array(0));
        sent = false;
        return;
      }
      const k = Math.min(FW / el.videoWidth, FH / el.videoHeight);
      const w = el.videoWidth * k;
      const h = el.videoHeight * k;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, FW, FH);
      ctx.drawImage(el, (FW - w) / 2, (FH - h) / 2, w, h);
      const px = ctx.getImageData(0, 0, FW, FH).data;
      const out = new Uint8Array(2 + FW * FH * 3);
      out[0] = FW;
      out[1] = FH;
      for (let i = 0; i < FW * FH; i++) {
        out[2 + i * 3] = px[i * 4]!;
        out[3 + i * 3] = px[i * 4 + 1]!;
        out[4 + i * 3] = px[i * 4 + 2]!;
      }
      videoOn.current = true;
      sent = true;
      void window.timor.overlay.frame(out);
    }, 200);
    return () => {
      window.clearInterval(t);
      void window.timor.overlay.frame(new Uint8Array(0));
    };
  }, []);
  useEffect(() => {
    const t = window.setInterval(() => {
      const { S, V, G, W } = now.current;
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
            {
              name: S.name,
              speaking: V.state?.selfSpeaking ?? false,
              av: avatarPixels(S.status === 'ready' ? S.uid : null, S.name),
            },
            ...(V.state?.peers ?? []).map((p) => ({
              name: p.name,
              speaking: p.speaking,
              av: avatarPixels(p.uid, p.name),
            })),
          ]
        : null;
      const data = {
        at: Date.now(),
        worldRequest: W.worldRequest ? { ...W.worldRequest, at: Date.now() } : null,
        worldHost: W.worldHost,
        worldHostFeedback: W.worldHostFeedback,
        muted: V.state?.muted ?? false,
        deafened: V.state?.deafened ?? false,
        camera: V.state?.video === 'camera',
        incoming: V.incoming[0]?.name,
        incomingKey: V.incoming[0] ? V.incoming[0].from + "/" + V.incoming[0].room : undefined,
        ringing: V.incoming.length > 0 && !V.room,
        outgoing: V.calling?.name,
        connected: Boolean(V.state?.peers.length),
        friends: S.friends
          .filter((f) => f.state === 'friend')
          .map((f) => ({
            id: f.id,
            name: f.name,
            online: Boolean(S.presence[f.otherUid]),
            desktop: W.desktopEligible.has(f.otherUid),
            av: avatarPixels(f.otherUid, f.name),
          })),
        people,
        video: videoOn.current,
        rooms,
        label: V.calling ? `Звоним: ${V.calling.name}…` : V.room?.label,
        ...saved(),
      };
      void window.timor.overlay
        .publish(JSON.stringify(data))
        .then(async (text) => {
          if (!text) return;
          const { action, arg, modSound } = JSON.parse(text) as { action?: string; arg?: string; modSound?: boolean };
          setGameRingtoneActive(modSound === true);
          if (!action || typeof arg !== 'string') return;
          const friend = S.friends.find((f) => f.id === arg);
          // New mods bind the response to the exact caller/room. Old mods send an empty arg.
          // Re-read current incoming calls after asynchronous IPC, not the snapshot at publish time.
          const currentVoice = now.current.V;
          const ring = arg ? currentVoice.incoming.find(c => c.from + "/" + c.room === arg) : currentVoice.incoming[0];
          if (action.startsWith('world-')) now.current.W.worldAction(action, arg);
          if (action === 'call' && friend) await V.call(friend);
          const room = rooms.find((r) => r.id === arg);
          if (action === 'join' && room) {
            await V.join({ gid: room.gid, cid: room.cid, label: room.name });
          }
          if (action === 'look') {
            const [size, x, y] = arg.split(';');
            localStorage.setItem(
              'callOverlay',
              JSON.stringify({ size, x: Number(x), y: Number(y) }),
            );
          }
          if (action === 'accept' && ring) await currentVoice.accept(ring);
          if (action === 'decline' && ring) await currentVoice.decline(ring);
          if (action === 'mute') V.toggleMute();
          if (action === 'deafen') V.toggleDeafen();
          if (action === 'camera' && V.room)
            await V.setVideo(V.state?.video === 'camera' ? null : 'camera');
          if (action === 'leave') await V.leave();
        })
        .catch(() => setGameRingtoneActive(false));
    }, 500);
    return () => { window.clearInterval(t); setGameRingtoneActive(false); };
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
          <option value="medium">Иконки + кнопки</option>
          <option value="small">Только кнопки</option>
          <option value="faces">Только иконки</option>
          <option value="mini">Только говорящие</option>
        </select>
      </label>
      <small className="muted">
        Положение бара и панели меняется прямо в игре: откройте чат и перетащите их мышкой.
      </small>
    </section>
  );
}
