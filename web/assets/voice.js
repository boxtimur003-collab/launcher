// Голосовой канал зала (общий для сайта, exe и apk): WebRTC каждый с каждым, сигналы через RTDB.
export async function joinVoice({ D, db, room, me, name, ice }) {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const sid = Math.random().toString(36).slice(2);
  const base = `watch/${room}`;
  const self = D.ref(db, `${base}/voice/${me}`);
  const inbox = D.ref(db, `${base}/sig/${me}`);
  const peers = new Map();
  const drop = (u) => { const p = peers.get(u); if (p) { p.pc.close(); p.audio.srcObject = null; peers.delete(u); } };
  const send = (u, t, d) => D.push(D.ref(db, `${base}/sig/${u}`), { from: me, s: sid, t, d: JSON.stringify(d) }).catch(() => {});
  const peer = (u, their) => {
    let p = peers.get(u);
    if (p && p.sid === their) return p;
    drop(u);
    const pc = new RTCPeerConnection({ iceServers: ice });
    const audio = new Audio();
    audio.autoplay = true;
    p = { pc, audio, sid: their, wait: [], chain: Promise.resolve() };
    peers.set(u, p);
    mic.getTracks().forEach((t) => pc.addTrack(t, mic));
    pc.ontrack = (e) => { audio.srcObject = e.streams[0]; audio.play().catch(() => {}); };
    pc.onicecandidate = (e) => e.candidate && send(u, their, { ice: e.candidate.toJSON() });
    return p;
  };
  const handle = async (u, p, d) => {
    if (d.ice) {
      if (p.pc.remoteDescription) await p.pc.addIceCandidate(d.ice);
      else p.wait.push(d.ice);
      return;
    }
    await p.pc.setRemoteDescription(d.sdp);
    for (const c of p.wait.splice(0)) await p.pc.addIceCandidate(c);
    if (d.sdp.type === 'offer') {
      await p.pc.setLocalDescription();
      send(u, p.sid, { sdp: p.pc.localDescription.toJSON() });
    }
  };
  await D.remove(inbox);
  await D.onDisconnect(self).remove();
  await D.set(self, { name, sid });
  const offSig = D.onChildAdded(inbox, (s) => {
    const m = s.val();
    D.remove(s.ref).catch(() => {});
    if (m.t !== sid) return;
    const p = peer(m.from, m.s);
    p.chain = p.chain.then(() => handle(m.from, p, JSON.parse(m.d))).catch(() => {});
  });
  // звонит тот, у кого uid меньше: так не будет двух встречных предложений
  const offList = D.onValue(D.ref(db, `${base}/voice`), (s) => {
    const all = s.val() || {};
    for (const [u, p] of peers) if (all[u]?.sid !== p.sid) drop(u);
    for (const [u, v] of Object.entries(all)) {
      if (u === me || me > u || peers.get(u)?.sid === v.sid) continue;
      const p = peer(u, v.sid);
      p.chain = p.chain
        .then(async () => { await p.pc.setLocalDescription(); send(u, v.sid, { sdp: p.pc.localDescription.toJSON() }); })
        .catch(() => {});
    }
  });
  return {
    mute(on) { mic.getAudioTracks().forEach((t) => (t.enabled = !on)); },
    leave() {
      offSig();
      offList();
      for (const u of [...peers.keys()]) drop(u);
      mic.getTracks().forEach((t) => t.stop());
      D.remove(self).catch(() => {});
    },
  };
}
