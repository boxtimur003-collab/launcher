/// <reference lib="dom" />
import {
  LOCAL_TRANSFER_CHUNK,
  LOCAL_TRANSFER_MAX_OFFER_JSON,
  LOCAL_TRANSFER_MAX_FILES,
  LOCAL_TRANSFER_MAX_FILE_BYTES,
  parseLocalBuildOffer,
  type LocalBuildOffer,
  type LocalDataChannel,
} from '../../shared/localBuildTransfer';
import { PEER_RELAY_IPV4, configuredPeerTurn, relaySdp } from '../../shared/peerBuildSignal';
export type PeerControl =
  | { type: 'request-offer' | 'ready' | 'end' | 'received' | 'receipt-ok' }
  | { type: 'offer'; offer: LocalBuildOffer }
  | { type: 'ack'; index: number; nextOffset: number };
type Incoming = PeerControl | Uint8Array;
function decode(input: unknown): Incoming | null {
  if (input instanceof ArrayBuffer)
    return input.byteLength > 7 && input.byteLength <= LOCAL_TRANSFER_CHUNK + 7
      ? new Uint8Array(input)
      : null;
  if (typeof input !== 'string' || input.length > LOCAL_TRANSFER_MAX_OFFER_JSON) return null;
  try {
    const x = JSON.parse(input);
    if (!x || typeof x !== 'object') return null;
    const n = Object.keys(x).length;
    if (['request-offer', 'ready', 'end', 'received', 'receipt-ok'].includes(x.type) && n === 1)
      return x;
    if (x.type === 'offer' && n === 2) {
      const offer = parseLocalBuildOffer(x.offer);
      return offer ? { type: 'offer', offer } : null;
    }
    if (
      x.type === 'ack' &&
      n === 3 &&
      Number.isInteger(x.index) &&
      x.index >= 0 &&
      x.index < LOCAL_TRANSFER_MAX_FILES &&
      Number.isInteger(x.nextOffset) &&
      x.nextOffset > 0 &&
      x.nextOffset <= LOCAL_TRANSFER_MAX_FILE_BYTES
    )
      return x;
  } catch {
    /* malformed control */
  }
  return null;
}
export class PeerBuildChannel {
  private pc: RTCPeerConnection;
  private channel?: RTCDataChannel;
  private closed = false;
  private waiter?: {
    test: (x: Incoming) => boolean;
    resolve: (x: Incoming) => void;
    reject: (e: Error) => void;
  };
  private label: string;
  constructor(
    id: string,
    servers: RTCIceServer[],
    private signal: AbortSignal,
  ) {
    const valid = configuredPeerTurn(servers);
    if (!valid.length) throw new Error('HostVDS TURN недоступен');
    this.label = 'timor-peer-build-v1:' + id;
    this.pc = new RTCPeerConnection({ iceServers: valid, iceTransportPolicy: 'relay' });
    this.pc.ondatachannel = (e) => this.bind(e.channel);
    this.pc.onconnectionstatechange = () => {
      if (['failed', 'disconnected', 'closed'].includes(this.pc.connectionState)) this.close();
    };
    signal.addEventListener('abort', this.close, { once: true });
    if (signal.aborted) this.close();
  }
  private bind(channel: RTCDataChannel) {
    if (
      this.channel ||
      channel.label !== this.label ||
      !channel.ordered ||
      channel.maxRetransmits !== null ||
      channel.maxPacketLifeTime !== null
    ) {
      channel.close();
      this.close();
      return;
    }
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.onclose = this.close;
    channel.onerror = this.close;
    channel.onmessage = (e) => {
      const message = decode(e.data),
        w = this.waiter;
      if (!message || !w || !w.test(message)) {
        this.close();
        return;
      }
      this.waiter = undefined;
      w.resolve(message);
    };
  }
  close = () => {
    if (this.closed) return;
    this.closed = true;
    this.signal.removeEventListener('abort', this.close);
    const w = this.waiter;
    this.waiter = undefined;
    w?.reject(new Error('Обмен прерван'));
    this.channel?.close();
    this.pc.close();
  };
  private async until(test: () => boolean, ms: number) {
    const end = Date.now() + ms;
    while (!test()) {
      if (this.closed || Date.now() > end) throw new Error('Истекло время соединения');
      await new Promise((r) => setTimeout(r, 50));
    }
    if (this.closed) throw new Error('Обмен прерван');
  }
  private async local(desc: RTCSessionDescriptionInit) {
    await this.pc.setLocalDescription(desc);
    await this.until(() => this.pc.iceGatheringState === 'complete', 12000);
    const s = relaySdp(this.pc.localDescription?.sdp);
    if (!s) throw new Error('Не удалось получить безопасный TURN-маршрут');
    return s;
  }
  async offer() {
    this.bind(this.pc.createDataChannel(this.label, { ordered: true }));
    return this.local(await this.pc.createOffer());
  }
  async answer(remote: string) {
    const s = relaySdp(remote);
    if (!s) throw new Error('Некорректный TURN-маршрут');
    await this.pc.setRemoteDescription({ type: 'offer', sdp: s });
    return this.local(await this.pc.createAnswer());
  }
  async applyAnswer(remote: string) {
    const s = relaySdp(remote);
    if (!s) throw new Error('Некорректный TURN-маршрут');
    await this.pc.setRemoteDescription({ type: 'answer', sdp: s });
  }
  async waitOpen() {
    await this.until(() => this.channel?.readyState === 'open', 30000);
    const stats = await this.pc.getStats(),
      m = new Map<string, RTCStats & Record<string, unknown>>();
    stats.forEach((v, k) => m.set(k, v));
    const all = [...m.values()];
    const transport = all.find((v) => v.type === 'transport' && v.selectedCandidatePairId);
    const pair = transport
      ? m.get(String(transport.selectedCandidatePairId))
      : all.find(
          (v) => v.type === 'candidate-pair' && v.state === 'succeeded' && v.nominated === true,
        );
    const route = pair && [
      m.get(String(pair.localCandidateId)),
      m.get(String(pair.remoteCandidateId)),
    ];
    if (
      !route ||
      !route.every((v) => v?.candidateType === 'relay' && (v.address ?? v.ip) === PEER_RELAY_IPV4)
    ) {
      this.close();
      throw new Error('Прямое соединение запрещено; нужен HostVDS TURN');
    }
  }
  wait<T extends Incoming>(test: (x: Incoming) => x is T, ms = 30000): Promise<T> {
    if (this.closed || this.waiter) return Promise.reject(new Error('Обмен недоступен'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (this.waiter === w) this.waiter = undefined;
        reject(new Error('Истекло время ожидания данных'));
        this.close();
      }, ms);
      const w = {
        test,
        resolve: (x: Incoming) => {
          clearTimeout(timer);
          resolve(x as T);
        },
        reject: (e: Error) => {
          clearTimeout(timer);
          reject(e);
        },
      };
      this.waiter = w;
    });
  }
  waitControl<T extends PeerControl['type']>(type: T, ms = 30000) {
    return this.wait(
      (x): x is Extract<PeerControl, { type: T }> => !(x instanceof Uint8Array) && x.type === type,
      ms,
    );
  }
  sendControl(x: PeerControl) {
    const text = JSON.stringify(x);
    if (
      this.closed ||
      this.channel?.readyState !== 'open' ||
      new TextEncoder().encode(text).byteLength >
        Math.min(LOCAL_TRANSFER_MAX_OFFER_JSON, this.pc.sctp?.maxMessageSize || 0)
    )
      throw new Error('Канал недоступен или сообщение слишком большое');
    this.channel.send(text);
  }
  data(): LocalDataChannel {
    const c = this.channel;
    if (!c || (this.pc.sctp?.maxMessageSize || 0) < LOCAL_TRANSFER_CHUNK + 7)
      throw new Error('Канал не поддерживает размер блока');
    return {
      get readyState() {
        return c.readyState;
      },
      get bufferedAmount() {
        return c.bufferedAmount;
      },
      send(bytes) {
        c.send(new Uint8Array(bytes).buffer);
      },
    };
  }
  waitAck() {
    return this.waitControl('ack');
  }
}
