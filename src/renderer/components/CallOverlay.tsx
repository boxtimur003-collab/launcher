/** Панель звонка в игре: передаёт состояние моду и даёт настроить вид и место. */
import { useEffect, useRef, useState } from 'react';
import { useGroups } from '../social/GroupsProvider';
import { useSocial } from '../social/SocialProvider';
import { useVoice } from '../social/VoiceProvider';
import { useWorldInvites } from '../social/TunnelProvider';
import { avatarViewSrc } from '../social/avatars';
import { profileNow } from '../social/profiles';
import { pixelsOf } from './callPixels';
import { setGameRingtoneActive } from '../social/ringtone';
import { modCameraRequest, modRemotePreview, sameModRemotePreview, sameModCameraSession, modCallOpenRequest, MOD_CALL_OPEN_EVENT, safeOverlayLook, DEFAULT_OVERLAY_LOOK, type OverlayLook, type ModCallSnapshot, type ModRemoteSource } from './modCameraAction';

const FW = 80;
const FH = 45;

function avatarPixels(uid: string | null | undefined, name: string): string {
  const p = uid ? profileNow(uid) : { avatar: '' };
  return pixelsOf(avatarViewSrc(p.avatar, uid ?? name));
}

function saved():OverlayLook {
  try { return safeOverlayLook(JSON.parse(localStorage.getItem('callOverlay') ?? '{}')); }
  catch { return {...DEFAULT_OVERLAY_LOOK}; }
}

export function CallPublisher(): null {
  const S = useSocial();
  const V = useVoice();
  const G = useGroups();
  const W = useWorldInvites();
  const now = useRef({ S, V, G, W });
  now.current = { S, V, G, W };
  const videoOn = useRef(false);
  const videoGeneration = useRef('');
  const previewRoom = useRef<typeof V.room>(null);
  const cameraBusy = useRef(false);
  const modSnapshots = useRef<ModCallSnapshot<NonNullable<typeof V.room>>[]>([]);
  const previewSource = useRef<ModRemoteSource<MediaStream>|null>(null);
  const previewAccount = useRef<string|null>(null);
  // Только видео собеседника (не локальная камера/экран) отдаём моду пять раз в секунду.
  useEffect(() => {
    // First owned renderer publish removes prior exact transient bridge files.
    void window.timor.overlay.frame(new Uint8Array(0)).catch(()=>undefined);
    const el = document.createElement('video');
    el.muted = true;
    el.playsInline = true;
    const canvas = document.createElement('canvas');
    canvas.width = FW;
    canvas.height = FH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if(!ctx)return;
    let current: MediaStream | null = null;
    let sent = false;
    let inFlight = false;

    const t = window.setInterval(() => {
      const { V, S } = now.current;
      const uid=S.status==='ready'?S.uid:null;
      const source = modRemotePreview(V.room,uid,V.state?.peers ?? []);
      const stream=source?.stream??null;
      if (stream !== current || previewRoom.current !== V.room || previewAccount.current!==uid || !sameModRemotePreview(previewSource.current,source)) {
        previewAccount.current=uid;
        previewRoom.current = V.room;
        current = stream;
        previewSource.current = source;
        videoOn.current = false;
        videoGeneration.current = stream ? crypto.randomUUID() : '';
        void window.timor.overlay.frame(new Uint8Array(0)).catch(()=>undefined);
        sent = false;
        // Detach first, even when the same remote track changes from camera to screen.
        // This drops decoded pixels of the previous generation before attaching the new one.
        el.pause();el.srcObject=null;el.load();
        el.srcObject = stream;
        if (stream) void el.play().catch(() => undefined);
        return; // never draw old decoded pixels during source replacement
      }
      if (!stream || el.readyState < 2 || !el.videoWidth || !el.videoHeight) {
        videoOn.current = false;
        if (sent || inFlight) void window.timor.overlay.frame(new Uint8Array(0)).catch(()=>undefined);
        videoGeneration.current = '';
        sent = false;
        return;
      }
      if (inFlight) return;
      if (!videoGeneration.current) videoGeneration.current = crypto.randomUUID();
      const generation = videoGeneration.current;
      const k = Math.min(FW / el.videoWidth, FH / el.videoHeight);
      const w = el.videoWidth * k;
      const h = el.videoHeight * k;
      let px:Uint8ClampedArray;
      try {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, FW, FH);
      ctx.drawImage(el, (FW - w) / 2, (FH - h) / 2, w, h);
      px = ctx.getImageData(0, 0, FW, FH).data;
      } catch {
        videoOn.current=false;videoGeneration.current='';sent=false;
        void window.timor.overlay.frame(new Uint8Array(0)).catch(()=>undefined);return;
      }
      const out = new Uint8Array(38 + FW * FH * 3);
      out.set(new TextEncoder().encode(generation),0);
      out[36] = FW;
      out[37] = FH;
      for (let i = 0; i < FW * FH; i++) {
        out[38 + i * 3] = px[i * 4]!;
        out[39 + i * 3] = px[i * 4 + 1]!;
        out[40 + i * 3] = px[i * 4 + 2]!;
      }
      inFlight = true;
      void window.timor.overlay.frame(out).then((ok)=>{
        const latest=now.current,uid=latest.S.status==='ready'?latest.S.uid:null;
        const matching=modRemotePreview(latest.V.room,uid,latest.V.state?.peers??[]);
        if (videoGeneration.current === generation && previewRoom.current === latest.V.room && previewAccount.current===uid && matching!==null && sameModRemotePreview(previewSource.current,matching)) {
          videoOn.current = ok; sent = ok;
        }
      },()=>{ videoOn.current = false; }).finally(()=>{inFlight=false;});
    }, 200);
    return () => {
      window.clearInterval(t);
      videoGeneration.current = ''; videoOn.current = false; previewSource.current = null;previewRoom.current=null;previewAccount.current=null;el.pause();el.srcObject=null;
      void window.timor.overlay.frame(new Uint8Array(0)).catch(()=>undefined);
    };
  }, []);
  useEffect(() => {
    let publishing=false,publication=0,live=true;
    const t = window.setInterval(() => {
      if(publishing)return; // A slow older IPC write must never overwrite a newer call snapshot.
      const { S, V, G, W } = now.current;
      const uid=S.status==='ready'?S.uid:null;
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
      const source = modRemotePreview(V.room,uid,V.state?.peers ?? []);
      const previewReady = uid!==null&&videoOn.current && previewRoom.current === V.room && previewAccount.current===uid&&source!==null&&sameModRemotePreview(previewSource.current,source);
      const data = {
        at: Date.now(),
        worldRequest: W.worldRequest ? { ...W.worldRequest, at: Date.now() } : null,
        worldHost: W.worldHost,
        worldHostFeedback: W.worldHostFeedback,
        muted: V.state?.muted ?? false,
        deafened: V.state?.deafened ?? false,
        camera: V.state?.video==='camera',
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
        video: previewReady,
        videoRemote: previewReady,
        videoGeneration: previewReady ? videoGeneration.current : '',
        videoKind: previewReady && source ? source.kind : '',
        rooms,
        label: V.calling ? `Звоним: ${V.calling.name}…` : V.room?.label,
        ...saved(),
      };
      modSnapshots.current = modSnapshots.current.filter(entry=>data.at-entry.at<=2000&&entry.room===V.room&&entry.uid===uid);
      if(V.room && V.state && uid) modSnapshots.current.push({room:V.room,uid,at:data.at,video:V.state.video});
      publishing=true;const seq=++publication;
      void window.timor.overlay
        .publish(JSON.stringify(data))
        .then(async (text) => {
          if(seq===publication)publishing=false;
          if(!live||!text)return;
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
              JSON.stringify(safeOverlayLook({ size, x: Number(x), y: Number(y) })),
            );
          }
          if (action === 'accept' && ring) await currentVoice.accept(ring);
          if (action === 'decline' && ring) await currentVoice.decline(ring);
          if (action === 'open-call') {
            const account=now.current.S;
            const requestedRoom=currentVoice.room;
            const uid=account.status==='ready'?account.uid:null;
            const at=modCallOpenRequest(arg,modSnapshots.current,requestedRoom,uid,Date.now());
            if(at!==null&&requestedRoom&&uid&&currentVoice.state) {
              // Consume the displayed token before awaiting native window activation.
              modSnapshots.current=modSnapshots.current.filter(entry=>entry.at!==at);
              await window.timor.window.show();
              const latest=now.current;
              if(live&&latest.S.status==='ready'&&latest.S.uid===uid&&latest.V.room===requestedRoom&&latest.V.state)
                window.dispatchEvent(new CustomEvent(MOD_CALL_OPEN_EVENT,{detail:requestedRoom}));
            }
            return;
          }
          if (action === 'mute') V.toggleMute();
          if (action === 'deafen') V.toggleDeafen();
          if (action === 'camera' && currentVoice.room && currentVoice.state && !cameraBusy.current) {
            const account=now.current.S,uid=account.status==='ready'?account.uid:null,video=currentVoice.state.video;
            const next=modCameraRequest(arg,modSnapshots.current,currentVoice.room,uid,video,Date.now());
            if(next&&uid){
              const before={uid,room:currentVoice.room,video,started:Date.now()};
              cameraBusy.current=true;
              if(arg!=='')modSnapshots.current=modSnapshots.current.filter(entry=>!arg.startsWith(`${entry.at}:`));
              try{
                if(next==='on'){
                  await window.timor.window.show();
                  for(let i=0;i<10&&!document.hasFocus();i++)await new Promise(resolve=>setTimeout(resolve,100));
                  if(!live||document.visibilityState!=='visible'||!document.hasFocus()||!window.confirm('Запрос из Minecraft: включить вашу камеру в текущем звонке?'))return;
                }
                const eligible=()=>{
                  const latest=now.current;
                  return live&&(next!=='on'||(document.visibilityState==='visible'&&document.hasFocus()))&&latest.S.status==='ready'
                    &&sameModCameraSession(before,{uid:latest.S.uid,room:latest.V.room,video:latest.V.state?.video},Date.now());
                };
                if(!eligible())return;
                await now.current.V.setVideo(next==='on'?'camera':null,undefined,eligible);
              }finally{cameraBusy.current=false;}
            }
          }
          if (action === 'leave') await V.leave();
        })
        .catch(() => {if(seq===publication)publishing=false;if(live)setGameRingtoneActive(false);});
    }, 500);
    return () => { live=false;window.clearInterval(t); modSnapshots.current=[];setGameRingtoneActive(false); };
  }, []);
  return null;
}

export function OverlaySection(): JSX.Element {
  const [look, setLook] = useState(saved);
  const change = (part: Partial<OverlayLook>): void => {
    const next = safeOverlayLook({...look,...part});
    setLook(next);
    localStorage.setItem('callOverlay', JSON.stringify(next));
  };
  return (
    <section className="card">
      <h2>Панель звонка в игре</h2>
      <label>
        Вид{' '}
        <select value={look.size} onChange={(e) => change(safeOverlayLook({...look,size:e.target.value}))}>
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
