/**
 * Голосовая комната: звонок один на один или канал группы.
 * Каждый участник соединён напрямую с каждым (mesh, WebRTC), сигналы идут через Realtime Database.
 * Если прямое соединение невозможно, помогает TURN-сервер (настройка создателя в Firestore: config/turn,
 * запасной вариант: src/shared/turn.ts). Причину неудачи показываем в note.
 */
import { needsNativeScreen, nativeScreenTrack } from './screenNative';
import { VideoRequestOrder } from '../../shared/videoRequestOrder';
import {
  get,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect,
  push,
  ref,
  remove,
  serverTimestamp,
  set,
  type DatabaseReference,
} from 'firebase/database';
import { rtdb } from './firebase';
import { isInitiator } from './model';
import { loadAudioPrefs, setSink } from './audioDevices';

import { explainFailure, type CandidateCounts, type IceServer } from './ice';

/** Сеть звонка: серверы берутся в момент входа в комнату, поэтому новая настройка TURN действует со следующего звонка. */
export interface VoiceNet {
  iceServers: IceServer[];
  /** Есть ли среди них TURN: нужно, чтобы объяснить причину неудачи. */
  turn: boolean;
}

const CONNECT_TIMEOUT_MS = 25_000;
const MAX_PEERS = 8;

export interface VoicePeer {
  uid: string;
  name: string;
  state: 'connecting' | 'connected' | 'failed';
  speaking: boolean;
  video: VideoKind | null;
  stream: MediaStream | null;
  /** Почему не удалось соединиться (только при state = 'failed'). */
  note: string;
}

export interface VoiceState {
  peers: VoicePeer[];
  selfSpeaking: boolean;
  muted: boolean;
  deafened: boolean;
  /** Не удалось включить микрофон: слушать можно, говорить нельзя. */
  micError: string;
  /** Что показываю сам: камеру, экран или ничего. */
  video: VideoKind | null;
  stream: MediaStream | null;
}

export type VideoKind = 'camera' | 'screen';

/** Какой камерой снимать: передней (к себе) или задней. На компьютере не используется. */
export type CameraFacing = 'user' | 'environment';

interface Signal {
  from: string;
  kind: 'offer' | 'answer' | 'ice';
  data: string;
}

interface Peer {
  uid: string;
  name: string;
  pc: RTCPeerConnection;
  audio: HTMLAudioElement | null;
  pending: RTCIceCandidateInit[];
  remoteSet: boolean;
  state: VoicePeer['state'];
  speaking: boolean;
  stopLevel: (() => void) | null;
  timer: number;
  cand: CandidateCounts;
  video: VideoKind | null;
  stream: MediaStream | null;
}

function pcState(pc: RTCPeerConnection): string {
  return `${pc.connectionState}/${pc.iceConnectionState}`;
}

function watchLevel(
  ctx: AudioContext,
  stream: MediaStream,
  cb: (speaking: boolean) => void,
): () => void {
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 512;
  src.connect(analyser);
  const buf = new Uint8Array(analyser.fftSize);
  let on = false;
  let until = 0;
  const timer = window.setInterval(() => {
    analyser.getByteTimeDomainData(buf);
    let max = 0;
    for (const v of buf) max = Math.max(max, Math.abs(v - 128));
    if (max > 10) until = Date.now() + 300;
    const now = Date.now() < until;
    if (now !== on) {
      on = now;
      cb(on);
    }
  }, 100);
  return () => {
    window.clearInterval(timer);
    src.disconnect();
  };
}

const everUp = new WeakSet<Peer>();

export class VoiceSession {
  private local: MediaStream | null = null;
  private peers = new Map<string, Peer>();
  private early = new Map<string, RTCIceCandidateInit[]>();
  private offs: (() => void)[] = [];
  private ctx: AudioContext | null = null;
  private stopSelfLevel: (() => void) | null = null;
  private chain: Promise<void> = Promise.resolve();
  private roomPath: string;
  private sigBase: string;
  private mine: DatabaseReference;
  private signals: DatabaseReference;
  private members: DatabaseReference;
  private myAt = 0;
  private closed = false;
  private prefs = loadAudioPrefs();
  private state: VoiceState = {
    peers: [],
    selfSpeaking: false,
    muted: false,
    deafened: false,
    micError: '',
    video: null,
    stream: null,
  };
  private videoTrack: MediaStreamTrack | null = null;
  private readonly videoRequests=new VideoRequestOrder();
  private screenOpening=false;
  private pendingVideo:MediaStreamTrack|null=null;
  private readonly pendingMics=new Set<MediaStream>();
  private micRevision=0;
  private micTail:Promise<void>=Promise.resolve();
  private cancelMicCommit:(()=>void)|null=null;

  constructor(
    gid: string,
    cid: string,
    private uid: string,
    private name: string,
    private onChange: (s: VoiceState) => void,
    private net: VoiceNet,
  ) {
    this.roomPath = `voice/${gid}/${cid}`;
    this.members = ref(rtdb, this.roomPath);
    this.mine = ref(rtdb, `${this.roomPath}/${uid}`);
    this.signals = ref(rtdb, `signals/${gid}/${cid}/${uid}`);
    this.sigBase = `signals/${gid}/${cid}`;
  }
  async start(): Promise<void> {
    try {
      this.local = await this.openMic(this.prefs.mic);
    } catch {
      this.state.micError = 'Микрофон недоступен. Вы слышите других, но вас не слышно.';
    }
    // вышли из комнаты, пока открывался микрофон: stop() уже прошёл и его не видел
    if (this.closed) return this.local?.getTracks().forEach((t) => t.stop());
    this.ctx = new AudioContext();
    if (this.local) {
      this.stopSelfLevel = watchLevel(this.ctx, this.local, (on) => {
        this.state.selfSpeaking = on;
        this.emit();
      });
    }

    // чужие старые сигналы стираем до входа, чтобы не поймать устаревшее предложение
    const stale = await get(this.signals);
    const wipes: Promise<void>[] = [];
    stale.forEach((c) => {
      wipes.push(remove(c.ref));
    });
    await Promise.all(wipes);
    if (this.closed) return;

    // сервер сам уберёт нас из комнаты, если лаунчер закроется или пропадёт сеть
    await onDisconnect(this.mine).remove();
    if (this.closed) return;
    await set(this.mine, { name: this.name, at: serverTimestamp() });
    this.myAt = Number((await get(this.mine)).child('at').val() ?? Date.now());
    // вышли, пока шла запись: убираем себя, иначе в комнате останется «призрак»
    if (this.closed) return void (await remove(this.mine).catch(() => undefined));

    this.offs.push(
      onChildAdded(this.signals, (snap) => {
        const m = snap.val() as Signal | null;
        void remove(snap.ref).catch(() => undefined);
        if (m) this.chain = this.chain.then(() => this.onSignal(m)).catch(() => undefined);
      }),
      onChildAdded(this.members, (snap) => {
        const other = snap.key;
        const v = snap.val() as { name?: string; at?: number } | null;
        if (!other || other === this.uid || !v || this.peers.has(other)) return;
        if (this.peers.size >= MAX_PEERS) return;
        const peer = this.makePeer(other, String(v.name ?? '?'));
        peer.video = (v as { video?: VideoKind }).video ?? null;
        if (isInitiator(this.myAt, this.uid, Number(v.at ?? 0), other)) {
          void this.offer(peer).catch(() => this.fail(peer));
        }
      }),
      onChildChanged(this.members, (snap) => {
        const p = snap.key ? this.peers.get(snap.key) : undefined;
        if (!p) return;
        p.video = (snap.val() as { video?: VideoKind }).video ?? null;
        this.emit();
      }),
      onChildRemoved(this.members, (snap) => {
        if (snap.key) this.dropPeer(snap.key);
      }),
    );
    this.emit();
  }

  private openMic(id: string): Promise<MediaStream> {
    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        // ideal: если выбранный микрофон отключили, возьмётся устройство по умолчанию
        ...(id ? { deviceId: { ideal: id } } : {}),
      },
    });
  }

  /** Меняет микрофон прямо во время звонка. Возвращает false, если применить сейчас нельзя. */
  async setMicDevice(id: string): Promise<boolean> {
    this.prefs = { ...this.prefs, mic: id };
    // если микрофона не было при входе, соединения созданы только на приём: нужен перезаход
    if (!this.local || this.closed) return false;
    const revision=++this.micRevision;
    const next=await this.openMic(id);
    const track=next.getAudioTracks()[0];
    const closeNext=()=>next.getTracks().forEach(t=>{t.enabled=false;if(t.readyState!=='ended')t.stop();});
    if(!track||this.closed||revision!==this.micRevision){closeNext();return false;}
    this.pendingMics.add(next);this.applyMic();
    // Do not keep an extra capture live indefinitely behind a blocked sender.
    const queuedTimer=setTimeout(()=>{if(this.pendingMics.delete(next))closeNext();},5000);
    // Serialize sender commits, with one bounded deadline for the entire swap
    // (including rollback). A late ACK cannot resurrect expired capture.
    const commit=this.micTail.then(async()=>{
      clearTimeout(queuedTimer);
      if(this.closed||revision!==this.micRevision||!this.local||track.readyState!=='live')return false;
      const old=this.local,oldTrack=old.getAudioTracks()[0];
      if(!oldTrack||oldTrack.readyState!=='live')return false;
      const attempted:{peer:Peer;sender:RTCRtpSender}[]=[];
      type Result='ok'|'failed'|'aborted';
      let abort!:()=>void,abortedNow=false;
      const aborted=new Promise<Result>(resolve=>{abort=()=>{abortedNow=true;resolve('aborted');};});
      this.cancelMicCommit=abort;
      const deadline=setTimeout(abort,5000);
      const replace=async(sender:RTCRtpSender,value:MediaStreamTrack):Promise<Result>=>{
        if(this.closed||abortedNow)return 'aborted';
        try{return await Promise.race([sender.replaceTrack(value).then(()=>'ok' as const,()=>'failed' as const),aborted]);}
        catch{return 'failed';}
      };
      const failClosed=()=>{
        if(this.closed)return;
        // Cannot establish which track a timed-out sender owns: both captures
        // must stop, including queued selections. Rejoining is required.
        this.micRevision++;
        this.local?.getTracks().forEach(t=>{t.enabled=false;t.stop();});this.local=null;
        for(const stream of this.pendingMics)stream.getTracks().forEach(t=>{t.enabled=false;t.stop();});
        this.pendingMics.clear();
        this.stopSelfLevel?.();this.stopSelfLevel=null;this.state.selfSpeaking=false;
        this.state.micError='Не удалось подтвердить смену микрофона. Он отключён. Войдите в канал заново.';
        this.emit();
      };
      try{
        let failed=false;
        for(const peer of this.peers.values()){
          if(this.closed)return false;
          if(revision!==this.micRevision){failed=true;break;}
          const sender=peer.pc.getSenders().find(x=>x.track?.kind==='audio');
          if(!sender)continue;
          attempted.push({peer,sender});const result=await replace(sender,track);
          if(result==='aborted'){failClosed();return false;}
          if(result!=='ok'){failed=true;break;}
        }
        if(this.closed)return false;
        if(failed||revision!==this.micRevision){
          // A superseded or failed swap may never publish the obsolete mic.
          closeNext();
          for(const {peer,sender} of attempted){
            if(this.closed)return false;
            if(this.peers.get(peer.uid)!==peer)continue;
            if(await replace(sender,oldTrack)!=='ok'){failClosed();return false;}
          }
          return false;
        }
        this.stopSelfLevel?.();old.getTracks().forEach(t=>t.stop());this.local=next;
        this.pendingMics.delete(next);this.applyMic();
        if(this.ctx)this.stopSelfLevel=watchLevel(this.ctx,next,on=>{this.state.selfSpeaking=on;this.emit();});
        return true;
      }finally{clearTimeout(deadline);if(this.cancelMicCommit===abort)this.cancelMicCommit=null;}
    });
    this.micTail=commit.then(()=>undefined,()=>undefined);
    try{return await commit;}
    finally{clearTimeout(queuedTimer);this.pendingMics.delete(next);if(this.local!==next)closeNext();}
  }

  /** Включает одну камеру ИЛИ демонстрацию. Новая команда/выход отменяют ожидающий старый выбор. */
  async setVideo(kind: VideoKind | null, facing?: CameraFacing,stillEligible?:()=>boolean): Promise<void> {
    if(this.closed||(kind==='screen'&&this.screenOpening))return;
    if(stillEligible&&!stillEligible())return;
    const latest=this.videoRequests.begin();
    if(this.pendingVideo){this.pendingVideo.stop();this.pendingVideo=null;}
    const eligible=()=>!this.closed&&latest()&&(!stillEligible||stillEligible());
    // STOP remains immediate even if a previous WebRTC/RTDB update is waiting.
    // Once accepted, closing our capture never depends on a server acknowledgement.
    if(kind===null){
      this.setLocalVideo(null,null);
      await this.videoRequests.serialize(async()=>{if(!this.closed&&latest()&&this.videoTrack===null)await this.publishVideo(null,null);});
      return;
    }
    let track:MediaStreamTrack|null=null;
    if(kind==='screen')this.screenOpening=true;
    try{
      if(kind==='screen'&&needsNativeScreen()){
        track=await nativeScreenTrack();
      }else if(kind){
        const media=kind==='camera'
          ? await navigator.mediaDevices.getUserMedia({
              video:{width:{ideal:640},height:{ideal:480},...(facing?{facingMode:{ideal:facing}}:this.prefs.camera?{deviceId:{ideal:this.prefs.camera}}:{})},
              audio:false,
            })
          : await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{max:30}},audio:false});
        track=media.getVideoTracks()[0]??null;
        for(const extra of media.getTracks())if(extra!==track)extra.stop();
      }
    }catch(error){if(!eligible())return;throw error;}
    finally{if(kind==='screen')this.screenOpening=false;}
    if(!eligible()){track?.stop();return;}
    if(kind&&(!track||track.readyState!=='live')){track?.stop();throw new Error('Видеодорожка недоступна.');}
    const selected=track!;
    // A verified capture may briefly wait for previous transport updates, but must
    // not keep a camera/screen running indefinitely while waiting for the queue.
    this.pendingVideo=selected;
    const timer=setTimeout(()=>{if(this.pendingVideo===selected){this.pendingVideo=null;selected.stop();}},5000);
    try{
      await this.videoRequests.serialize(async()=>{
        if(this.pendingVideo!==selected||!eligible()||selected.readyState!=='live'){selected.stop();return;}
        this.pendingVideo=null;clearTimeout(timer);
        this.setLocalVideo(kind,selected);
        await this.publishVideo(kind,selected);
      });
    }finally{clearTimeout(timer);if(this.pendingVideo===selected){this.pendingVideo=null;selected.stop();}}
  }

  private setLocalVideo(kind:VideoKind|null,track:MediaStreamTrack|null):void{
    const old=this.videoTrack;
    if(old&&old!==track){old.onended=null;old.stop();}
    this.videoTrack=track;
    if(track)track.onended=()=>{
      // A late 'ended' from the old camera cannot turn off the new screen.
      // Clear only the owned current track; don't cancel a newer pending chooser.
      if(this.closed||this.videoTrack!==track)return;
      this.setLocalVideo(null,null);
      void this.videoRequests.serialize(async()=>{if(!this.closed&&this.videoTrack===null)await this.publishVideo(null,null);}).catch(()=>undefined);
    };
    this.state.video=track?kind:null;
    this.state.stream=track?new MediaStream([track]):null;
    this.emit();
  }

  private async publishVideo(kind:VideoKind|null,track:MediaStreamTrack|null):Promise<void>{
    for(const p of this.peers.values()){
      if(this.closed||this.videoTrack!==track)return;
      await this.sendVideo(p.pc);
    }
    if(this.closed||this.videoTrack!==track)return;
    const flag=ref(rtdb,`${this.roomPath}/${this.uid}/video`);
    await (track?set(flag,kind):remove(flag));
  }

  private async sendVideo(pc: RTCPeerConnection): Promise<void> {
    const t = pc.getTransceivers().find((x) => x.receiver.track.kind === 'video');
    await t?.sender.replaceTrack(this.videoTrack).catch(() => undefined);
  }

  /** Меняет камеру. Если камера сейчас включена, переключает её на лету. */
  async setCameraDevice(id: string): Promise<void> {
    this.prefs = { ...this.prefs, camera: id };
    if (this.state.video === 'camera' && !this.closed) await this.setVideo('camera');
  }

  setSpeakerDevice(id: string): void {
    this.prefs = { ...this.prefs, speaker: id };
    this.peers.forEach((p) => {
      if (p.audio) void setSink(p.audio, id);
    });
  }

  setMuted(muted: boolean): void {
    this.state.muted = muted;
    this.applyMic();
    this.emit();
  }

  setDeafened(deafened: boolean): void {
    this.state.deafened = deafened;
    this.peers.forEach((p) => {
      if (p.audio) p.audio.muted = deafened;
    });
    this.applyMic();
    this.emit();
  }

  async stop(): Promise<void> {
    if (this.closed) return;
    this.closed = true;this.videoRequests.invalidate();this.micRevision++;
    this.cancelMicCommit?.();this.cancelMicCommit=null;
    for(const stream of this.pendingMics)stream.getTracks().forEach(t=>{t.enabled=false;t.stop();});this.pendingMics.clear();
    this.local?.getTracks().forEach(t=>{t.enabled=false;t.stop();});this.local=null;
    if(this.pendingVideo){this.pendingVideo.stop();this.pendingVideo=null;}
    this.offs.forEach((off) => off());
    this.offs = [];
    [...this.peers.keys()].forEach((id) => this.dropPeer(id, false));
    this.stopSelfLevel?.();
    if(this.videoTrack){this.videoTrack.onended=null;this.videoTrack.stop();this.videoTrack=null;}
    void this.ctx?.close().catch(() => undefined);
    await onDisconnect(this.mine)
      .cancel()
      .catch(() => undefined);
    await remove(this.mine).catch(() => undefined);
  }

  /** Считает звуковые байты за 2 секунды: видно, на каком участке пропадает голос. */
  async check(): Promise<string> {
    const bytes = async (p: Peer): Promise<[number, number]> => {
      let out = 0;
      let inc = 0;
      (await p.pc.getStats()).forEach(
        (r: { type: string; kind?: string; bytesSent?: number; bytesReceived?: number }) => {
          if (r.kind !== 'audio') return;
          if (r.type === 'outbound-rtp') out += r.bytesSent ?? 0;
          if (r.type === 'inbound-rtp') inc += r.bytesReceived ?? 0;
        },
      );
      return [out, inc];
    };
    const list = [...this.peers.values()];
    const before = await Promise.all(list.map(bytes));
    await new Promise((r) => window.setTimeout(r, 2000));
    const after = await Promise.all(list.map(bytes));
    const mic = this.local?.getAudioTracks()[0];
    const head = !mic
      ? 'Микрофон не открыт.'
      : mic.muted
        ? 'Система заглушила микрофон.'
        : mic.enabled
          ? `Микрофон: ${mic.label}.`
          : 'Микрофон выключен кнопкой.';
    return [
      head,
      ...list.map(
        (p, i) =>
          `${p.name}: отправка ${after[i]![0] > before[i]![0] ? 'идёт' : 'НЕТ'}, приём ${after[i]![1] > before[i]![1] ? 'идёт' : 'НЕТ'}`,
      ),
    ].join('\n');
  }

  // ---------- внутреннее ----------

  private applyMic(): void {
    const on = !this.state.muted && !this.state.deafened;
    this.local?.getAudioTracks().forEach((t) => (t.enabled = on));
    for(const stream of this.pendingMics)stream.getAudioTracks().forEach(t=>{t.enabled=on;});
  }

  private emit(): void {
    if (this.closed) return;
    this.state = {
      ...this.state,
      peers: [...this.peers.values()].map((p) => ({
        uid: p.uid,
        name: p.name,
        state: p.state,
        speaking: p.speaking,
        video: p.video,
        stream: p.stream,
        note: p.state === 'failed' ? explainFailure(p.cand, this.net.turn) : '',
      })),
    };
    this.onChange(this.state);
  }

  private send(to: string, kind: Signal['kind'], data: string): void {
    void push(ref(rtdb, `${this.sigBase}/${to}`), { from: this.uid, kind, data }).catch(
      () => undefined,
    );
  }

  private makePeer(uid: string, name: string): Peer {
    const pc = new RTCPeerConnection({ iceServers: this.net.iceServers });
    const peer: Peer = {
      uid,
      name,
      pc,
      audio: null,
      pending: this.early.get(uid) ?? [],
      remoteSet: false,
      state: 'connecting',
      speaking: false,
      stopLevel: null,
      timer: 0,
      cand: { host: 0, srflx: 0, relay: 0 },
      video: null,
      stream: null,
    };
    this.early.delete(uid);
    this.peers.set(uid, peer);

    if (this.local) this.local.getTracks().forEach((t) => pc.addTrack(t, this.local!));
    else pc.addTransceiver('audio', { direction: 'recvonly' });

    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      const t = e.candidate.type;
      if (t === 'host' || t === 'srflx' || t === 'relay') peer.cand[t]++;
      this.send(uid, 'ice', JSON.stringify(e.candidate.toJSON()));
    };
    pc.ontrack = (e) => {
      if (e.track.kind === 'video') {
        peer.stream = new MediaStream([e.track]);
        return this.emit();
      }
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      peer.audio?.remove();
      // элемент в странице и повтор по касанию: WebView на телефоне может не запустить звук сам
      const audio = document.body.appendChild(new Audio());
      audio.autoplay = true;
      audio.setAttribute('playsinline', '');
      audio.srcObject = stream;
      audio.muted = this.state.deafened;
      if (this.prefs.speaker) void setSink(audio, this.prefs.speaker);
      void audio.play().catch(() => {
        document.addEventListener('pointerdown', () => void audio.play(), { once: true });
      });
      void this.ctx?.resume();
      peer.audio = audio;
      peer.stopLevel?.();
      if (this.ctx) {
        peer.stopLevel = watchLevel(this.ctx, stream, (on) => {
          peer.speaking = on;
          this.emit();
        });
      }
    };
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState;
      if (s === 'connected') {
        peer.state = 'connected';
        everUp.add(peer);
        window.clearTimeout(peer.timer);
      } else if (s === 'failed') this.fail(peer);
      else if (s === 'connecting' || s === 'disconnected') peer.state = 'connecting';
      this.emit();
    };
    peer.timer = window.setTimeout(() => {
      if (peer.state !== 'connected') this.fail(peer);
    }, CONNECT_TIMEOUT_MS);
    this.emit();
    return peer;
  }

  private fail(peer: Peer): void {
    // разговор уже шёл: это конец звонка, а не ошибка соединения
    if (everUp.has(peer)) return this.dropPeer(peer.uid);
    peer.state = 'failed';
    console.warn('[voice] нет связи', peer.name, peer.cand, pcState(peer.pc));
    this.emit();
  }

  private dropPeer(uid: string, emit = true): void {
    const p = this.peers.get(uid);
    this.early.delete(uid);
    if (!p) return;
    window.clearTimeout(p.timer);
    p.stopLevel?.();
    p.pc.onconnectionstatechange = null;
    p.pc.close();
    if (p.audio) {
      p.audio.pause();
      p.audio.srcObject = null;
      p.audio.remove();
    }
    this.peers.delete(uid);
    if (emit) this.emit();
  }

  private async offer(peer: Peer): Promise<void> {
    // место под видео занимаем сразу, потом дорожка подставляется без новых переговоров
    peer.pc.addTransceiver('video', { direction: 'sendrecv' });
    await this.sendVideo(peer.pc);
    const offer = await peer.pc.createOffer();
    await peer.pc.setLocalDescription(offer);
    this.send(peer.uid, 'offer', JSON.stringify(peer.pc.localDescription));
  }

  private async flush(peer: Peer): Promise<void> {
    peer.remoteSet = true;
    const list = peer.pending.splice(0);
    for (const c of list) await peer.pc.addIceCandidate(c).catch(() => undefined);
  }

  private async onSignal(m: Signal): Promise<void> {
    if (this.closed) return;
    let peer = this.peers.get(m.from);
    if (m.kind === 'ice') {
      const cand = JSON.parse(m.data) as RTCIceCandidateInit;
      if (peer?.remoteSet) await peer.pc.addIceCandidate(cand).catch(() => undefined);
      else if (peer) peer.pending.push(cand);
      else this.early.set(m.from, [...(this.early.get(m.from) ?? []), cand]);
      return;
    }
    if (m.kind === 'offer') {
      if (!peer) {
        // предложение пришло раньше, чем мы заметили человека в комнате
        const info = await get(ref(rtdb, `${this.roomPath}/${m.from}`)).catch(() => null);
        const name = (info?.val() as { name?: string } | null)?.name ?? '?';
        peer = this.peers.get(m.from) ?? this.makePeer(m.from, name);
      }
      await peer.pc.setRemoteDescription(JSON.parse(m.data) as RTCSessionDescriptionInit);
      await this.flush(peer);
      for (const t of peer.pc.getTransceivers()) {
        if (t.receiver.track.kind === 'video') t.direction = 'sendrecv';
      }
      await this.sendVideo(peer.pc);
      const answer = await peer.pc.createAnswer();
      await peer.pc.setLocalDescription(answer);
      this.send(m.from, 'answer', JSON.stringify(peer.pc.localDescription));
      return;
    }
    if (peer && m.kind === 'answer') {
      await peer.pc.setRemoteDescription(JSON.parse(m.data) as RTCSessionDescriptionInit);
      await this.flush(peer);
    }
  }
}
