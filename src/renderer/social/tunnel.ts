/**
 * Туннель в мир друга: по одному каналу WebRTC на каждое TCP-соединение Minecraft.
 * Напрямую, а если не выходит — через TURN. Обмен offer/answer: Realtime Database, tunnel/{хозяин}/{гость}.
 */
import { onDisconnect, onValue, ref, remove, set, update } from 'firebase/database';
import { rtdb } from './firebase';
import type { IceServer } from './ice';
import type { TunnelEvent } from '../../shared/types';

const HIGH = 1_000_000;
const CHUNK = 16_384;
const channels = new Map<string, RTCDataChannel>();
const listeners = new Set<(id: string) => void>();
let subscribed = false;

/** Одна подписка на события TCP: данные из игры уходят в канал с тем же id. */
function subscribe(): void {
  if (subscribed) return;
  subscribed = true;
  window.timor.on.tunnel((e: TunnelEvent) => {
    if (e.type === 'open') return listeners.forEach((l) => l(e.id));
    const ch = channels.get(e.id);
    if (e.type === 'close') return ch?.close();
    if (ch?.readyState !== 'open') return;
    for (let i = 0; i < e.data.length; i += CHUNK) ch.send(e.data.slice(i, i + CHUNK));
    if (ch.bufferedAmount > HIGH) void window.timor.tunnel.flow(e.id, false);
  });
}

function wire(id: string, ch: RTCDataChannel, onReady: () => void): void {
  channels.set(id, ch);
  ch.binaryType = 'arraybuffer';
  ch.bufferedAmountLowThreshold = HIGH / 4;
  ch.onbufferedamountlow = () => void window.timor.tunnel.flow(id, true);
  ch.onmessage = (m) => void window.timor.tunnel.write(id, new Uint8Array(m.data as ArrayBuffer));
  ch.onclose = () => {
    channels.delete(id);
    void window.timor.tunnel.close(id);
  };
  if (ch.readyState === 'open') onReady();
  else ch.onopen = onReady;
}

/** Ждём все ICE-кандидаты, чтобы обойтись одним offer и одним answer. */
function gathered(pc: RTCPeerConnection): Promise<string> {
  return new Promise((resolve) => {
    const done = (): void => resolve(pc.localDescription!.sdp);
    if (pc.iceGatheringState === 'complete') return done();
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') done();
    });
    setTimeout(done, 5000);
  });
}

export interface Link {
  close(): void;
}

/** Гость: соединяется с хозяином и открывает локальный порт для игры. */
export async function joinWorld(
  host: string,
  me: string,
  iceServers: IceServer[],
): Promise<Link & { port: number }> {
  subscribe();
  const pc = new RTCPeerConnection({ iceServers });
  const node = ref(rtdb, `tunnel/${host}/${me}`);
  let off: () => void = () => undefined;
  let onTcp: ((id: string) => void) | null = null;
  const close = (): void => {
    off();
    if (onTcp) {
      listeners.delete(onTcp);
      void window.timor.tunnel.unlisten();
    }
    pc.close();
    void remove(node).catch(() => undefined);
  };
  try {
    const control = pc.createDataChannel('control');
    await pc.setLocalDescription(await pc.createOffer());
    const offer = await gathered(pc);
    await onDisconnect(node).remove();
    await set(node, { offer });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () =>
          reject(
            new Error('Нет связи с миром друга. Пусть он обновит лаунчер и не закрывает его.'),
          ),
        25_000,
      );
      control.onopen = () => {
        clearTimeout(timer);
        resolve();
      };
      off = onValue(node, (snap) => {
        const answer = (snap.val() as { answer?: string } | null)?.answer;
        if (answer && pc.signalingState === 'have-local-offer') {
          void pc.setRemoteDescription({ type: 'answer', sdp: answer }).catch(reject);
        }
      });
    });
    off();
    void remove(node);
    const port = await window.timor.tunnel.listen();
    onTcp = (id) =>
      wire(id, pc.createDataChannel(`tcp:${id}`), () => void window.timor.tunnel.flow(id, true));
    listeners.add(onTcp);
    return { port, close };
  } catch (e) {
    close();
    throw e;
  }
}

/** Хозяин: отвечает друзьям, пока мир открыт для сети. */
export function hostWorld(
  me: string,
  lanPort: number,
  friends: string[],
  iceServers: IceServer[],
): Link {
  subscribe();
  const guests = new Map<string, { offer: string; pc: RTCPeerConnection }>();

  const accept = async (guest: string, offer: string): Promise<void> => {
    guests.get(guest)?.pc.close();
    const pc = new RTCPeerConnection({ iceServers });
    guests.set(guest, { offer, pc });
    pc.ondatachannel = ({ channel }) => {
      if (!channel.label.startsWith('tcp:')) return;
      const id = `${guest}:${channel.label.slice(4)}`;
      // порядок IPC сохраняется: connect дойдёт раньше первого write
      void window.timor.tunnel.connect(id, lanPort);
      wire(id, channel, () => undefined);
    };
    await pc.setRemoteDescription({ type: 'offer', sdp: offer });
    await pc.setLocalDescription(await pc.createAnswer());
    await update(ref(rtdb, `tunnel/${me}/${guest}`), { answer: await gathered(pc) });
  };

  const off = onValue(ref(rtdb, `tunnel/${me}`), (snap) => {
    const all = (snap.val() ?? {}) as Record<string, { offer?: string; answer?: string }>;
    for (const [guest, v] of Object.entries(all)) {
      if (!v.offer || v.answer || !friends.includes(guest)) continue;
      if (guests.get(guest)?.offer === v.offer) continue;
      void accept(guest, v.offer).catch((e) => console.warn('tunnel', e));
    }
  });

  return {
    close() {
      off();
      guests.forEach((g) => g.pc.close());
      guests.clear();
    },
  };
}
